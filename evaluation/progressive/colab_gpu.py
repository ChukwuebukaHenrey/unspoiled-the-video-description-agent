"""Create a private, self-contained paired Colab benchmark. No authorization or upload here."""
import argparse
import base64
import hashlib
import inspect
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import zlib

from kaggle import FILES, ROOT
from modal_gpu import INPUTS, fixture, runtime

OUT = ROOT / '.local/progressive-colab'
NAME = 'Unspoiled - paired GPU benchmark.ipynb'


def check_report(report, name, inputs):
    count, digest = inputs[name]
    if report.get('benchmark') != 'progressive-v1' or report['protocol'] != 'unspoiled-story-1':
        raise ValueError('Unexpected benchmark format')
    job, = report['jobs']
    if (job['digest'] != digest or len(job['windows']) != count or len(set(job['traces'])) != 6
            or not any(s['op'] == 'gen_ai.chat' and s['attributes'].get('gen_ai.usage.input_tokens', 0) > 0
                       for s in job['spans'])):
        raise ValueError('Missing samples or inference evidence')
    stats = report['accelerator']
    if (stats.get('provider') != 'colab' or not re.search(r'\bT4\b', stats['gpu'])
            or any(stats['models'][model]['load_delta_MiB'] < 1024 for model in ('4B', '9B'))):
        raise ValueError('Unconfirmed GPU offload')
    raw = json.dumps(report, separators=(',', ':'), allow_nan=False).encode()
    if len(raw) > 4_000_000 or re.search(rb'data:(?:image|audio|video)/|[A-Za-z0-9+/]{2048}', raw, re.I):
        raise ValueError('Invalid report size or media in report')
    return raw


def paired(app, inputs, samples, save):
    # Executed on Colab. Never run a notebook-provided cell on the collector.
    start = time.monotonic()
    gpu = device('name,memory.total,driver_version')
    if not re.search(r'\bT4\b', gpu):
        raise RuntimeError('Select a free T4 GPU runtime. No CPU or premium fallback.')
    if shutil.disk_usage('/tmp').free < 14 * 1024**3:
        raise RuntimeError('Insufficient temporary disk')
    for name, (count, digest) in inputs.items():
        if hashlib.sha256(samples[name]).hexdigest() != digest or len(json.loads(samples[name])) != count:
            raise ValueError('Input mismatch')
    stats = dict(provider='colab', gpu=gpu, runtime='llama.cpp b13435, CUDA 12.8',
                 image_token_limit=224, models={})
    with tempfile.TemporaryDirectory(dir='/tmp') as tmp:
        work = Path(tmp)
        extract(fetch(f'https://nodejs.org/dist/v24.22.3/{NODE}.tar.xz',
                      work / 'node.tar.xz', NODE_SHA), work)
        node = str(work / NODE / 'bin/node')
        node_env = dict(PATH=os.environ['PATH'], HOME=tmp, TMPDIR=tmp, LANG='C.UTF-8')
        server, env = setup_cuda(work)
        with story_models(work, server, env, stats):
            for i, name in enumerate(inputs):
                folder = work / name
                for path, code in app.items():
                    target = folder / path
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(code)
                (folder / 'windows.json').write_bytes(samples[name])
                began = time.monotonic()
                print('Analyzing', name, 'on', gpu, flush=True)
                subprocess.run([node, 'evaluation/progressive/kaggle.mjs'], cwd=folder,
                               env=node_env, check=True, timeout=5400)
                elapsed = time.monotonic() - began
                result = json.loads((folder / 'result.json').read_bytes())
                result['accelerator'] = dict(stats, warm_start=bool(i), job_seconds=elapsed,
                                             setup_seconds=0 if i else began-start)
                raw = check_report(result, name, inputs)
                windows = result['jobs'][0]['windows']
                print(name, len(windows), 'windows,', round(elapsed, 2), 'seconds,',
                      sum(w['lateBy'] > 0 for w in windows), 'late,',
                      sum(w['reason'] == 'unavailable' for w in windows), 'unavailable', flush=True)
                save(name, raw)


def save_output(name, raw):
    # Store each private report as inert data in notebook output as soon as
    # its film finishes. No Drive mount, callback server or application tokens.
    from IPython.display import HTML, display
    payload = base64.b64encode(zlib.compress(raw, 6)).decode()
    digest = hashlib.sha256(raw).hexdigest()
    for n in range(0, len(payload), 48000):
        line = f'UNSPOILED1:{name}:{digest}:{n}:{payload[n:n+48000]}'
        display(HTML(f'<details><summary>{name} private report, part {n//48000+1}</summary><code>{line}</code></details>'))


def book():
    intro = """# Unspoiled · two-film benchmark

Choose a free T4 runtime. Stop if Colab offers only paid compute. Run all cells once.
This loads Qwen3-VL 4B and Qwen3.5 9B, then starts a fresh agent for each film.
The second film reuses the warm models. Both tests allow 16 seconds of prebuffer.
The timing covers visual inference inside Colab. Speech fitting and browser playback are separate checks.

* [Sintel](https://archive.org/details/Sintel), © Blender Foundation 2010, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). 333 resized JPEG samples, 111 windows.
* [His Girl Friday](https://archive.org/details/HisGirlFriday), Columbia Pictures, 1940, US public domain. 1,985 resized JPEG samples, 662 windows.

Keep this notebook private. Save with outputs after completion. Each film's report appears below.
No viewer uploads, audio, reference answers, account keys or Sentry credentials are included.
"""
    cells = [dict(cell_type='markdown', id='intro', metadata={}, source=intro.splitlines(True))]

    def code(text, title):
        text = '#@title ' + title + '\n' + text
        compile(text, '<colab>', 'exec')
        cells.append(dict(cell_type='code', id='cell-'+str(len(cells)), metadata=dict(cellView='form'),
                          execution_count=None, outputs=[], source=text.splitlines(True)))

    app = {name: (ROOT / name).read_text() for name in FILES}
    code('\n'.join([runtime(), inspect.getsource(check_report), inspect.getsource(paired),
                    inspect.getsource(save_output), 'APP = '+repr(app), 'INPUTS = '+repr(INPUTS),
                    'samples = {}']), 'Load the verified runner and model checks')
    for name, label in [('full', 'Sintel'), ('feature', 'His Girl Friday')]:
        data = fixture(name).decode('ascii')
        chunks = [data[i:i+4096] for i in range(0, len(data), 4096)]
        code(f'samples[{name!r}] = (\n' + '\n'.join(map(repr, chunks)) + '\n).encode("ascii")',
             label + ' · load embedded samples')
    code('paired(APP, INPUTS, samples, save_output)', 'Run both films in order')
    return dict(nbformat=4, nbformat_minor=5, cells=cells, metadata=dict(
        kernelspec=dict(name='python3', display_name='Python 3', language='python'),
        accelerator='GPU', colab=dict(name=NAME, gpuType='T4', provenance=[])))


def unpack(notebook):
    # Parse only the inert, bounded reports. Never run downloaded Python or HTML.
    rows = {}
    for cell in notebook['cells']:
        for out in cell.get('outputs', []):
            html = ''.join(out.get('data', {}).get('text/html', []))
            for name, digest, pos, data in re.findall(
                    r'<code>UNSPOILED1:(full|feature):([a-f0-9]{64}):(\d{1,7}):([a-zA-Z0-9+/=]{1,48000})</code>', html):
                parts = rows.setdefault((name, digest), {})
                if int(pos) in parts or int(pos) > 5_400_000:
                    raise ValueError('Repeated or oversized output')
                parts[int(pos)] = data
    reports = {}
    for (name, digest), parts in rows.items():
        if name in reports or sorted(parts) != [48000*i for i in range(len(parts))]:
            raise ValueError('Ambiguous or missing report parts')
        packed = base64.b64decode(''.join(parts[p] for p in sorted(parts)), validate=True)
        decoder = zlib.decompressobj()
        raw = decoder.decompress(packed, 4_000_001)
        if not decoder.eof or decoder.unused_data or hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError('Incomplete report')
        reports[name] = check_report(json.loads(raw), name, INPUTS)
    if not reports:
        raise ValueError('No completed reports saved in this notebook')
    return reports


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('--collect', type=Path)
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, mode=0o700)
    if args.collect:
        if args.collect.stat().st_size > 40_000_000:
            raise ValueError('Unexpected notebook size')
        for name, result in unpack(json.loads(args.collect.read_bytes())).items():
            folder = OUT / name
            folder.mkdir(exist_ok=True, mode=0o700)
            report = folder / 'unspoiled-results.json'
            if report.exists() and report.read_bytes() == result:
                continue
            with report.open('xb') as file:
                file.write(result)
            print('Collected', name)
    else:
        with (OUT / NAME).open('x') as file:
            json.dump(book(), file, separators=(',', ':'))
        print(OUT / NAME)
