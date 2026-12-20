"""Package a normalized Unspoiled clip and the story agent for a private Kaggle run."""
import argparse
import base64
import hashlib
import inspect
import json
import math
import os
from pathlib import Path
import zlib


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ENTRY = 'evaluation/accelerator/job.mjs'
SOURCES = (
    ENTRY, 'package.json', 'package-lock.json',
    'agent.mjs', 'inference-queue.mjs', 'policy.mjs', 'visual.mjs',
    'data/windows.json', 'data/voice-detection.json', 'data/takes.json',
    'story.mjs', 'story-analysis.mjs', 'story-actions.mjs', 'story-agent.mjs', 'story-contact.mjs',
    'story-continuity.mjs', 'story-facts.mjs', 'story-final.mjs', 'story-link.mjs',
    'story-memory.mjs', 'story-movement.mjs', 'story-objects.mjs', 'story-possession.mjs',
    'story-review.mjs', 'story-speaker.mjs', 'story-tools.mjs',
    'focus_posture.py', 'measure_height.py', 'sample_motion.py', 'scan_story.py',
    'trace_prop.py', 'track_action.py',
)
FIELDS = ('duration', 'speech', 'cuts', 'name', 'reveal')
MAX_PACKAGE = 16_000_000


def read_films(digest, size, root='/kaggle/input'):
    """Find one pinned dataset across Kaggle's flat and nested mount layouts."""
    matches = list(Path(root).rglob('unspoiled-' + digest + '.json'))
    if len(matches) != 1:
        raise ValueError('Expected exactly one matching private clip dataset')
    path = matches[0]
    if path.is_symlink() or not path.is_file() or path.stat().st_size != size:
        raise ValueError('Unexpected private dataset file or size')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError('Private dataset checksum mismatch')
    return json.loads(raw)


def read_input(folder):
    # Never walk the directory. It may also hold original uploads, private
    # annotations, observation caches, access keys or other users' clips.
    film, source = folder / 'film.mp4', folder / 'source.json'
    if any(p.is_symlink() or not p.is_file() for p in (film, source)):
        raise ValueError('Choose a normalized story folder with film.mp4 and source.json')
    if not 0 < film.stat().st_size <= 40 * 1024**2 or source.stat().st_size > 100_000:
        raise ValueError('Unexpected input size')
    # Node hashes the actual UTF-8 bytes. Preserve JSON.stringify's spelling
    # of names, timestamps and key ordering when the policy is already clean.
    raw = source.read_bytes().decode('utf8')

    def unique_fields(pairs):
        obj = dict(pairs)
        if len(obj) != len(pairs):
            raise ValueError('Duplicate policy key')
        return obj

    data = json.loads(raw, object_pairs_hook=unique_fields)
    if not isinstance(data, dict) or not all(key in data for key in FIELDS):
        raise ValueError('Incomplete story metadata')

    def timestamp(value):
        return type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 61

    if not timestamp(data['duration']) or not 1.5 <= data['duration'] <= 60:
        raise ValueError('Expected a clip between 1.5 and 60 seconds')
    if (not isinstance(data['cuts'], list) or not all(map(timestamp, data['cuts']))
            or not isinstance(data['speech'], list)
            or not all(isinstance(span, list) and len(span) == 2 and all(map(timestamp, span))
                       and span[0] < span[1] for span in data['speech'])
            or not timestamp(data['reveal']) or not isinstance(data['name'], str)
            or len(data['name']) > 60
            or any(not (c.isalpha() or c in " .’'-") for c in data['name'])):
        raise ValueError('Invalid story metadata')
    if set(data) != set(FIELDS):
        raw = json.dumps({key: data[key] for key in FIELDS}, separators=(',', ':'),
                         ensure_ascii=False, allow_nan=False)
    return film.read_bytes(), raw


def build(*folders, detached=False):
    if not 1 <= len(folders) <= 8:
        raise ValueError('Select between one and eight clips')
    files = {name: (ROOT / name).read_text(encoding='utf8') for name in SOURCES}
    films = []
    for index, folder in enumerate(folders):
        film, source = read_input(Path(folder))
        files[f'input/{index}/source.json'] = source
        films.append((hashlib.sha256(film).hexdigest(), base64.b64encode(film).decode()))
    # Keep the upload small. The MP4 is already compressed.
    packed = zlib.compress(json.dumps(files, separators=(',', ':')).encode(), 9)
    inputs = 'APP = ' + repr(base64.b64encode(packed).decode())
    # Share the existing verified downloads and GPU probes. Story jobs use
    # their own ports and report format, independent of the 16-case scorer.
    shared, separator, _ = (HERE.parent / 'gpu/runner.py').read_text().partition(
        '\n@contextmanager\ndef serve_model(')
    if not separator:
        raise ValueError('Review changes to the shared GPU runner before packaging')
    runtime = (HERE / 'runtime.py').read_text(encoding='utf8')
    launch = 'run_story(APP, FILMS)'
    if detached:
        # The private dispatcher removes this metadata and uploads only
        # its data bytes to a separate private dataset before kernel push.
        data = json.dumps(films, separators=(',', ':'))
        digest = hashlib.sha256(data.encode()).hexdigest()
        runtime += '\n\n' + inspect.getsource(read_films)
        launch = f'run_story(APP, read_films({digest!r}, {len(data)}))'
    else:
        inputs += '\nFILMS = ' + repr(films)
    cells = []

    def cell(kind, content, hidden=False):
        item = dict(cell_type=kind, id=f'cell-{len(cells)+1}', metadata={},
                    source=content.strip().splitlines(keepends=True))
        if kind == 'code':
            compile(content, '<cell>', 'exec')
            item.update(execution_count=None, outputs=[])
        if hidden:
            item['metadata']['jupyter'] = {'source_hidden': True}
        cells.append(item)

    cell('markdown', """# Unspoiled · Story analysis
This private notebook contains a normalized clip. Keep it private. It needs a T4 GPU,
Internet access, 14 GiB of temporary space and free GPU quota. Both Qwen models
run on GPU 0 using verified downloads. The output is **unspoiled-results.json**.
It can contain descriptions and spoilers. Voice generation and mixing run locally.""")
    cell('code', inputs, hidden=True)
    cell('code', shared + '\n' + runtime)
    cell('code', launch)
    book = dict(nbformat=4, nbformat_minor=5, cells=cells, metadata=dict(
        kaggle=dict(accelerator='nvidiaTeslaT4', isGpuEnabled=True, isInternetEnabled=True,
                    dataSources=[], language='python', sourceType='notebook'),
        kernelspec=dict(display_name='Python 3', language='python', name='python3')))
    if detached:
        book['metadata']['unspoiled'] = dict(filename=f'unspoiled-{digest}.json',
                                              sha256=digest, data=data)
    return book


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folders', type=Path, nargs='+')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--detached', action='store_true',
                        help='Use a private dispatcher to split the clips into a private dataset')
    args = parser.parse_args()
    content = json.dumps(build(*args.folders, detached=args.detached),
                         ensure_ascii=False, separators=(',', ':')).encode()
    if len(content) > MAX_PACKAGE:
        parser.error('Transport package exceeds 16 MB. Select fewer or shorter clips.')
    with args.output.open('xb') as book:
        os.fchmod(book.fileno(), 0o600)
        book.write(content)
    print('Private notebook SHA-256', hashlib.sha256(content).hexdigest())
