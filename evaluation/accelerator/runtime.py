"""Kaggle story runtime. build.py prepends verified GPU downloads and device probes."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import sys
import time
import urllib.request
import zlib


NODE = 'node-v24.22.3-linux-x64'
NODE_SHA = '4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb'
PORTS = {'4B': 18821, '9B': 18742}
REPORT = 'unspoiled-results.json'


def unpack(work, app, films):
    files = json.loads(zlib.decompress(base64.b64decode(app, validate=True)))
    for name, source in files.items():
        target = work / name
        if not target.resolve().is_relative_to(work):
            raise ValueError('Invalid module path')
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(source, encoding='utf8')
    for index, (digest, encoded) in enumerate(films):
        film = base64.b64decode(encoded, validate=True)
        if hashlib.sha256(film).hexdigest() != digest:
            raise ValueError('Damaged clip in notebook')
        (work / f'input/{index}/film.mp4').write_bytes(film)


def extract(archive, work):
    subprocess.run(['tar', '--no-same-owner', '-xf', str(archive), '-C', str(work)], check=True)
    archive.unlink()


def setup_node(work):
    extract(fetch(f'https://nodejs.org/dist/v24.22.3/{NODE}.tar.xz',
                  work / 'node.tar.xz', NODE_SHA), work)
    tools = work / NODE / 'bin'
    # The app's subprocesses call “python”. Use the notebook interpreter
    # (including its OpenCV and NumPy) without packaging a local .deps tree.
    (tools / 'python').symlink_to(sys.executable)
    env = {'PATH': str(tools) + os.pathsep + os.environ['PATH'],
           'HOME': str(work), 'TMPDIR': str(work), 'LANG': 'C.UTF-8'}
    subprocess.run(['npm', 'ci', '--ignore-scripts', '--no-fund', '--no-audit',
                    '--registry=https://registry.npmjs.org/'],
                   cwd=work, env=env, timeout=300, check=True)
    return env


def check_dependencies(work, env):
    # Exercise the actual JS and Python import paths before downloading weights.
    test = """
import './story-analysis.mjs'
import {python} from './story-tools.mjs'
const probe = `
import cv2, numpy, json
from pathlib import Path
for video in Path('input').glob('*/film.mp4'):
    cap = cv2.VideoCapture(str(video))
    if abs(cap.get(cv2.CAP_PROP_FPS) - 24) > .01 or not cap.read()[0]:
        raise ValueError('Expected a decodable normalized clip at 24 fps')
    cap.release()
print(json.dumps(dict(opencv=cv2.__version__, numpy=numpy.__version__)))`
console.log(JSON.stringify({node:process.versions.node, ...JSON.parse(await python('-c', probe))}))
"""
    info = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', test],
                                              cwd=work, env=env, timeout=80))
    if not info['node'].startswith('24.'):
        raise RuntimeError('Expected Node 24')
    return info


def setup_cuda(work):
    for name, digest in ARCHIVES:
        extract(fetch(RUNTIME + name, work / name, digest), work)
    server = next(work.rglob('llama-server'))
    libs = sorted({str(f.parent) for f in work.rglob('*.so*')})
    env = dict(os.environ, CUDA_VISIBLE_DEVICES='0',
               LD_LIBRARY_PATH=':'.join(libs + [os.getenv('LD_LIBRARY_PATH', '')]))
    check = subprocess.run([str(server), '--list-devices'], cwd=work, env=env,
                           text=True, capture_output=True, timeout=60)
    if check.returncode or 'CUDA0' not in check.stdout + check.stderr:
        raise RuntimeError('CUDA 0 unavailable in llama.cpp. No CPU fallback.')
    return server, env


def wait_ready(proc, port):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    until = time.monotonic() + 240
    while time.monotonic() < until:
        if proc.poll() is not None:
            raise RuntimeError('llama-server exited while loading')
        try:
            with opener.open(f'http://127.0.0.1:{port}/health', timeout=2) as response:
                if json.load(response).get('status') == 'ok':
                    return
        except OSError:
            pass
        time.sleep(.5)
    raise TimeoutError('GPU model load exceeded four minutes')


def offload(before, loaded, log):
    # The second model's baseline includes the first. Reject a CPU fallback
    # even when the device is already heavily used by another process.
    delta = loaded - before
    layers = re.search(r'offloaded\s+(\d+)/(\d+)\s+layers to GPU', log, re.I)
    if delta < 1024 or (layers and int(layers[1]) == 0):
        raise RuntimeError('GPU offload unconfirmed')
    result = dict(initial_gpu_MiB=before, loaded_gpu_MiB=loaded, load_delta_MiB=delta)
    if layers:
        result.update(offloaded_layers=int(layers[1]), total_layers=int(layers[2]))
    return result


def download_model(key, work):
    """Download and verify a model and its matching vision encoder, without touching CUDA."""
    repo, rev, *files = MODELS[key]
    path = work / key
    path.mkdir()
    start = time.monotonic()
    weights = [fetch(f'https://huggingface.co/{repo}/resolve/{rev}/{name}', path / name, digest)
               for name, digest in files]
    return weights, dict(repo=repo, revision=rev,
                         download_and_check_seconds=round(time.monotonic() - start, 3))


@contextmanager
def story_model(key, work, server, env, metadata, verified):
    weights, stats = verified
    metadata[key] = stats
    path = work / key
    port = PORTS[key]
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', port))
    command = [str(server), '-m', str(weights[0]), '--mmproj', str(weights[1]),
               '--host', '127.0.0.1', '--port', str(port), '-ngl', '99', '-c', '4096',
               '-np', '1', '-t', '4', '--reasoning', 'off', '--no-cache-prompt',
               '--image-min-tokens', '48', '--image-max-tokens', '224']
    before = int(device('memory.used'))
    samples = [before]
    done = threading.Event()

    def monitor():
        while not done.wait(.4):
            try:
                samples.append(int(device('memory.used')))
            except Exception:
                return

    worker = threading.Thread(target=monitor, daemon=True)
    start = time.monotonic()
    log = path / 'server.log'
    with log.open('w') as out:
        proc = subprocess.Popen(command, env=env, cwd=path, stdout=out, stderr=out)
        worker.start()
        try:
            wait_ready(proc, port)
            stats['startup_seconds'] = round(time.monotonic() - start, 3)
            loaded = int(device('memory.used'))
            samples.append(loaded)
            stats.update(offload(before, loaded, log.read_text(errors='replace')))
            print('Ready', key, loaded, 'MiB on device', flush=True)
            yield
            if proc.poll() is not None:
                raise RuntimeError('llama-server exited during story analysis')
        finally:
            done.set()
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            worker.join(timeout=12)
            stats.update(peak_device_MiB=max(samples), gpu_samples=len(samples))


@contextmanager
def story_models(work, server, env, stats):
    # Only file transfers and their checksums run concurrently. Start 9B
    # after 4B passes its health and memory checks so each baseline is real.
    models = stats['models']
    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=1) as loader:
        reviewer = loader.submit(download_model, '9B', work)
        primary = download_model('4B', work)
        if reviewer.done():
            reviewer.result()  # Fail before starting CUDA if verification already failed.
        with story_model('4B', work, server, env, models, primary):
            waiting = time.monotonic()
            secondary = reviewer.result()
            stats['secondary_wait_seconds'] = round(time.monotonic() - waiting, 3)
            with story_model('9B', work, server, env, models, secondary):
                stats['model_setup_seconds'] = round(time.monotonic() - start, 3)
                yield


def record_first_calls(jobs, models):
    # The first real request can be much slower than later ones. Show it
    # separately without excluding it from the clip or overall duration.
    first = {}
    for job in jobs:
        for span in job['spans']:
            attrs = span['attributes']
            if attrs['sentry.op']['value'] != 'gen_ai.chat':
                continue
            key = {'primary': '4B', 'review': '9B'}[attrs['story.role']['value']]
            if key not in first or span['start_timestamp'] < first[key]['start_timestamp']:
                first[key] = span
    for key, span in first.items():
        models[key]['first_call_seconds'] = round(span['end_timestamp'] - span['start_timestamp'], 3)


def read_report(path):
    if path.is_symlink() or path.stat().st_size > 2_000_000:
        raise ValueError('Unexpected report size or path')
    report = json.loads(path.read_text(encoding='utf8'))
    if not isinstance(report, dict) or 'accelerator' in report:
        raise ValueError('Unexpected job report')
    if re.search(r'data:(?:image|audio|video)/|[A-Za-z0-9+/]{2048}', json.dumps(report), re.I):
        raise ValueError('Unexpected media in report')
    return report


def run_story(app, films):
    start = time.monotonic()
    gpu = device('name,memory.total,driver_version')
    print('Selected device:', gpu, flush=True)
    if shutil.disk_usage('/tmp').free < 14 * 1024**3:
        raise RuntimeError('Need 14 GiB free temporary disk space')
    models = {}
    stats = dict(gpu=gpu, runtime='llama.cpp b13435, CUDA 12.8', models=models,
                 image_token_limit=224)
    with tempfile.TemporaryDirectory(prefix='unspoiled-', dir='/tmp') as tmp:
        work = Path(tmp)
        unpack(work, app, films)
        node_env = setup_node(work)
        stats['dependencies'] = check_dependencies(work, node_env)
        cuda_start = time.monotonic()
        stats['preflight_seconds'] = round(cuda_start - start, 3)
        server, env = setup_cuda(work)
        stats['cuda_setup_seconds'] = round(time.monotonic() - cuda_start, 3)
        with story_models(work, server, env, stats):
            job_start = time.monotonic()
            stats['setup_seconds'] = round(job_start - start, 3)
            subprocess.run(['node', 'evaluation/accelerator/job.mjs', 'input', 'result.json'],
                           cwd=work, env=node_env, check=True, timeout=3000)
            finished = time.monotonic()
            stats['job_seconds'] = round(finished - job_start, 3)
            report = read_report(work / 'result.json')
            record_first_calls(report['jobs'], models)
    end = time.monotonic()
    stats['cleanup_seconds'] = round(end - finished, 3)
    stats['total_seconds'] = round(end - start, 3)
    report['accelerator'] = stats
    body = json.dumps(report, separators=(',', ':'), allow_nan=False).encode()
    if len(body) > 2_000_000:
        raise ValueError('Report exceeds the collector limit')
    with (Path.cwd() / REPORT).open('xb') as out:
        out.write(body)
    print('Story report ready.', stats['job_seconds'], 'seconds for analysis.', flush=True)
