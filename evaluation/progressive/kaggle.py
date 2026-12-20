"""Build a private progressive benchmark from a pinned, publicly licensed fixture.

Run from the repository root. Place the 2048x872, 24fps original under
.local/transfer/sintel.mp4, then run python -B evaluation/progressive/kaggle.py.
This builder does not contact GitHub or Kaggle. For an approved run use the
private accelerator/bridge.py with the printed directory. Keep that directory.
"""
import argparse
import base64
import hashlib
import inspect
import json
import os
from pathlib import Path
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BASE = ROOT / '.local/progressive-gpu'
SOURCE = ROOT / '.local/transfer/sintel.mp4'
SOURCE_HASH = '24820089e5882c604eec07d6a2382ab28d28a951909aea29b0ab63fb63d80299'
FRAMES_HASH = '57a8dfbbfcb314daaae19f28953b897629304a7b10769e479766311d4f6af235'
FILES = ('progressive-agent.mjs', 'evaluation/progressive/kaggle.mjs')


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def sample():
    with SOURCE.open('rb') as handle:
        if hashlib.file_digest(handle, 'sha256').hexdigest() != SOURCE_HASH:
            raise ValueError('Expected the licensed 24 fps Sintel source')
    folder = BASE / 'frames'
    if not folder.exists():
        folder.mkdir(mode=0o700)
        subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '4',
                        '-i', str(SOURCE), '-an', '-vf',
                        "select='not(mod(n,48))*lt(mod(n,192),144)',scale=448:-2", '-vsync', '0',
                        '-q:v', '3', '-threads', '2', '-start_number', '0', str(folder / '%03d.jpg')],
                       check=True)
    frames = [(folder / f'{i:03}.jpg').read_bytes() for i in range(333)]
    fingerprint = digest(b''.join(hashlib.sha256(b).digest() for b in frames))
    if fingerprint != FRAMES_HASH:
        raise ValueError('Samples differ from the verified FFmpeg 7.1.5 source run')
    windows = []
    for i in range(111):
        samples = [dict(at=i*8+j*2, image=base64.b64encode(frames[3*i+j]).decode()) for j in range(3)]
        windows.append(dict(start=i*8, end=i*8+8, frames=samples))
    return json.dumps(windows, separators=(',', ':'))


def run_progressive(app, windows):
    # Runs inside the Kaggle notebook, alongside the verified GPU runtime.
    start = time.monotonic()
    gpu = device('name,memory.total,driver_version')
    print('Selected device:', gpu, flush=True)
    if shutil.disk_usage('/tmp').free < 14 * 1024**3:
        raise RuntimeError('Need 14 GiB free temporary disk space')
    stats = dict(gpu=gpu, runtime='llama.cpp b13435, CUDA 12.8', models={}, image_token_limit=224)
    with tempfile.TemporaryDirectory(prefix='unspoiled-', dir='/tmp') as tmp:
        work = Path(tmp)
        for name, text in app.items():
            dst = work / name
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_text(text, encoding='utf8')
        (work / 'windows.json').write_text(json.dumps(windows, separators=(',', ':')), encoding='utf8')
        extract(fetch(f'https://nodejs.org/dist/v24.22.3/{NODE}.tar.xz',
                      work / 'node.tar.xz', NODE_SHA), work)
        node = str(work / NODE / 'bin/node')
        node_env = {'PATH': os.environ['PATH'], 'HOME': tmp, 'TMPDIR': tmp, 'LANG': 'C.UTF-8'}
        entry = 'evaluation/progressive/kaggle.mjs'
        subprocess.run([node, '-e', "import('./evaluation/progressive/kaggle.mjs')"],
                       env=node_env, cwd=work, check=True, timeout=30)
        server, env = setup_cuda(work)
        with story_models(work, server, env, stats):
            beginning = time.monotonic()
            stats['setup_seconds'] = beginning - start
            subprocess.run([node, entry], env=node_env, cwd=work, check=True, timeout=3000)
            stats['job_seconds'] = time.monotonic() - beginning
            report = read_report(work / 'result.json')
            for span in report['jobs'][0]['spans']:
                if span['op'] == 'gen_ai.chat':
                    model = '4B' if span['attributes']['story.role'] == 'primary' else '9B'
                    first = span['end_timestamp'] - span['start_timestamp']
                    stats['models'][model].setdefault('first_call_seconds', first)
    stats['total_seconds'] = time.monotonic() - start
    report['accelerator'] = stats
    data = json.dumps(report, separators=(',', ':'), allow_nan=False).encode()
    if len(data) > 2_000_000:
        raise ValueError('Report exceeds the collector limit')
    with (Path.cwd() / REPORT).open('xb') as out:
        out.write(data)
    print('Story report ready.', stats['job_seconds'], 'seconds for analysis.', flush=True)


def build(*, feature=False):
    # Reuse the verified private dispatcher and CUDA code without importing
    # the application, account settings, or any code supplied by the film.
    sys.path.insert(0, str(HERE.parent / 'accelerator'))
    from build import read_films
    runtime = (HERE.parent / 'accelerator/runtime.py').read_text()
    shared, sep, _ = (HERE.parent / 'gpu/runner.py').read_text().partition(
        '\n@contextmanager\ndef serve_model(')
    if not sep:
        raise ValueError('Review changes to the shared GPU runner before packaging')
    if feature:
        from feature import sample_feature
        data = sample_feature()
    else:
        data = sample()
    fingerprint = digest(data.encode())
    app = {name: (ROOT / name).read_text() for name in FILES}
    cells = []
    def cell(kind, text):
        obj = dict(cell_type=kind, id='cell-' + str(len(cells)+1), metadata={},
                   source=text.strip().splitlines(keepends=True))
        if kind == 'code':
            compile(text, '<cell>', 'exec')
            obj.update(outputs=[], execution_count=None)
        cells.append(obj)
    if feature:
        cell('markdown', '''# Unspoiled progressive feature test
Private T4 test on 662 consecutive sections of [His Girl Friday](https://archive.org/details/HisGirlFriday)
(1940, Columbia Pictures, directed by Howard Hawks, US public domain).
Resized JPEG observations at +0, +2 and +4 seconds until the final partial
section. No soundtrack, reference labels or user media. Keep this test private.''')
    else:
        cell('markdown', '''# Unspoiled progressive description benchmark
Private T4 benchmark. 111 consecutive windows with three ordered samples each.
[Sintel](https://archive.org/details/Sintel) © Blender Foundation 2010,
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The film was sampled,
resized and converted to JPEG for this test. No soundtrack or reference labels.
Model downloads and CUDA checks are included. Keep the notebook and results private.''')
    cell('code', 'APP = ' + repr(app))
    cell('code', '\n'.join([shared, runtime, inspect.getsource(read_films),
                            inspect.getsource(run_progressive)]))
    cell('code', f'run_progressive(APP, read_films({fingerprint!r}, {len(data)}))')
    book = dict(nbformat=4, nbformat_minor=5, cells=cells, metadata=dict(
        kaggle=dict(accelerator='nvidiaTeslaT4', isGpuEnabled=True, isInternetEnabled=True,
                    dataSources=[], language='python', sourceType='notebook'),
        kernelspec=dict(display_name='Python 3', language='python', name='python3'),
        unspoiled=dict(filename=f'unspoiled-{fingerprint}.json', sha256=fingerprint, data=data)))
    package = json.dumps(book, ensure_ascii=False, separators=(',', ':')).encode()
    if len(package) > 16_000_000:
        raise ValueError('Transport limit exceeded')
    return package, fingerprint


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--job', default='full', choices=('full', 'repeat', 'revision', 'feature'))
    args = parser.parse_args()
    os.umask(0o077)
    BASE.mkdir(exist_ok=True, mode=0o700)
    package, fingerprint = build(feature=args.job == 'feature')
    folder = BASE / args.job
    folder.mkdir(mode=0o700, exist_ok=True)
    if (folder / 'dispatch.json').exists():
        raise ValueError('A submitted benchmark already exists. Collect that job instead.')
    with (folder / 'run.ipynb').open('xb') as handle:
        handle.write(package)
    print('Private job', folder, len(package), 'bytes')
    print('Notebook SHA-256', digest(package))
    print('Sample SHA-256', fingerprint)
