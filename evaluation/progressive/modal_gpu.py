"""Stream only the two pinned Unspoiled fixtures through a temporary private L4."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / '.local/progressive-modal'
REPORT = 'unspoiled-results.json'
INPUTS = {
    'full': (111, 'b0dc28f00d7f982c4c01307d0c80a492582e24a134d082eb3484e71bc7913d37'),
    'feature': (662, 'a48ab00f3f59e1ac22c03f6214834b16a9907f746ffe35b6851d1082670e83d5'),
}


def check_input(job, data):
    count, digest = INPUTS[job]
    if hashlib.sha256(data).hexdigest() != digest or len(json.loads(data)) != count:
        raise ValueError('Benchmark input mismatch')
    return data


def fixture(job):
    # Never execute notebook cells or send the notebook to the provider.
    book = ROOT / '.local/progressive-gpu' / job / 'run.ipynb'
    return check_input(job, json.loads(book.read_bytes())['metadata']['unspoiled']['data'].encode())


def runtime():
    src, marker, _ = (HERE.parent / 'gpu/runner.py').read_text().partition(
        '\n@contextmanager\ndef serve_model(')
    if not marker:
        raise ValueError('Review the shared CUDA runtime')
    source = src + '\n' + (HERE.parent / 'accelerator/runtime.py').read_text()
    compile(source, 'gpu_runtime.py', 'exec')
    return source


def application(path):
    import modal
    app = modal.App('unspoiled-progressive', include_source=False)
    image = (modal.Image.from_registry('ubuntu:24.04', add_python='3.12')
             .apt_install('curl', 'ca-certificates', 'libgomp1', 'libcurl4t64', 'tar', 'gzip')
             .add_local_file(path, '/opt/gpu_runtime.py'))

    @app.cls(image=image, serialized=True, gpu='L4', cpu=2, memory=16384, max_containers=1,
             scaledown_window=30, startup_timeout=1200, timeout=180, retries=0)
    class Vision:
        @modal.enter()
        def load(self):
            import runpy
            import uuid
            from contextlib import ExitStack
            r = runpy.run_path('/opt/gpu_runtime.py')
            gpu = r['device']('name,memory.total,driver_version')
            if 'L4' not in gpu.split(',')[0].split():
                raise RuntimeError('Expected a verified L4')
            self.session = uuid.uuid4().hex
            self.stats = dict(gpu=gpu, provider='modal', models={}, image_token_limit=224,
                              runtime='llama.cpp b13435, CUDA 12.8')
            with ExitStack() as stack:
                work = Path(stack.enter_context(tempfile.TemporaryDirectory()))
                server, env = r['setup_cuda'](work)
                stack.enter_context(r['story_models'](work, server, env, self.stats))
                self.resources = stack.pop_all()

        @modal.method()
        def ready(self):
            return self.session, self.stats

        @modal.method()
        def chat(self, session, model, body):
            import urllib.request
            if self.session != session:
                raise RuntimeError('GPU container changed during the run')
            port = {'4B': 18821, '9B': 18742}[model]
            request = urllib.request.Request(f'http://127.0.0.1:{port}/v1/chat/completions',
                                             data=body.encode(), headers={'Content-Type': 'application/json'})
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(request, timeout=170) as res:
                data = json.loads(res.read(65536))
            return {key: data[key] for key in ('choices', 'usage')}

        @modal.exit()
        def close(self):
            self.resources.close()

    return app, Vision


def run_stream(data, infer, deadline):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder)
        (path / 'windows.json').write_bytes(data)
        with subprocess.Popen(['node', str(HERE / 'modal-stream.mjs')], cwd=path, text=True,
                              env={'PATH': os.environ['PATH']}, stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE) as proc:
            try:
                for index, line in enumerate(proc.stdout, 1):
                    if time.monotonic() >= deadline:
                        raise TimeoutError('Operator time limit reached')
                    request = json.loads(line)
                    model, body = request['model'], request['body']
                    if model not in ('4B', '9B') or not 0 < len(body) < 1024**2:
                        raise ValueError('Invalid request')
                    result = infer(model, body)
                    proc.stdin.write(json.dumps(dict(ok=True, value=result)) + '\n')
                    proc.stdin.flush()
                    if index % 25 == 0:
                        print('Completed model calls', index, flush=True)
                if proc.wait(timeout=10):
                    raise RuntimeError('Stream failed')
            finally:
                if proc.poll() is None:
                    proc.kill()
        return json.loads((path / 'result.json').read_bytes())


def run(jobs, paid_disabled):
    if not paid_disabled:
        raise ValueError('Confirm free credits and a zero out-of-pocket workspace limit before running')
    data = {job: fixture(job) for job in jobs}
    OUT.mkdir(exist_ok=True, mode=0o700)
    with (OUT / 'run.lock').open('a') as lock, tempfile.TemporaryDirectory() as tmp:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        for job in jobs:
            if (OUT / job / REPORT).exists():
                raise FileExistsError('Existing GPU report. Select only the unfinished job.')
        source = Path(tmp) / 'gpu_runtime.py'
        source.write_text(runtime())
        app, vision = application(source)
        start = time.monotonic()
        with app.run():
            worker = vision()
            session, stats = worker.ready.remote()
            if any(stats['models'][key]['load_delta_MiB'] < 1024 for key in ('4B', '9B')):
                raise RuntimeError('GPU offload unconfirmed')
            print('Both models loaded on', stats['gpu'], flush=True)
            for job in jobs:
                began = time.monotonic()
                report = run_stream(data[job], lambda m, b: worker.chat.remote(session, m, b), start + 5400)
                elapsed = time.monotonic() - began
                count, digest = INPUTS[job]
                result = report['jobs'][0]
                if result['digest'] != digest or len(result['windows']) != count:
                    raise ValueError('Invalid stream report')
                report['accelerator'] = dict(stats, setup_seconds=began-start if job == jobs[0] else 0,
                                             warm_start=job != jobs[0], job_seconds=elapsed)
                folder = OUT / job
                folder.mkdir(exist_ok=True, mode=0o700)
                with (folder / REPORT).open('x') as handle:
                    json.dump(report, handle, allow_nan=False, separators=(',', ':'))
                print('Completed', job, count, 'windows in', round(elapsed, 2), 'seconds', flush=True)


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('operation', choices=('check', 'run'))
    parser.add_argument('--job', choices=(*INPUTS, 'both'), default='both')
    parser.add_argument('--confirmed-zero-spend-limit', action='store_true')
    args = parser.parse_args()
    selected = list(INPUTS) if args.job == 'both' else [args.job]
    if args.operation == 'check':
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'gpu_runtime.py'
            path.write_text(runtime())
            application(path)
        for name in selected:
            print(name, 'verified', len(json.loads(fixture(name))), 'windows')
    else:
        run(selected, args.confirmed_zero_spend_limit)
