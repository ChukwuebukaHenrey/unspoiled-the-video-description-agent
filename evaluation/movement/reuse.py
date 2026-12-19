"""Warm identical image requests only after a fresh, complete visual survey."""
import json
import re
import shutil
import sys
from pathlib import Path


def read(path):
    return json.loads(path.read_text())


def warm(key):
    assert key in ('a', 'b')
    root = Path('.local/continuity')
    folders = [root / trial / key for trial in ['actions', 'movement']]
    old, new = [read(d/'input.json') for d in folders]
    assert old['digest'] == new['digest'] and old['id'] != new['id']
    assert all(re.fullmatch('[a-f0-9]{32}', meta['id']) for meta in (old, new))
    src, dest = [Path('.local') / meta['id'] for meta in (old, new)]
    surveys = [read(d/'observed.json') for d in folders]
    assert surveys[0]['trace'] != surveys[1]['trace']
    frames = [[f for s in survey['shots'] for f in s['frames']] for survey in surveys]
    assert frames[0] == frames[1] and frames[0]
    for f in frames[0]:
        for kind in ['frame', 'detail']:
            file = f'{kind}-{f}.jpg'
            if (src/file).read_bytes() != (dest/file).read_bytes():
                print(key, 'normalized frames differ, running without previous cache')
                return
    count = 0
    for p in src.glob('observation-*.json'):
        if re.fullmatch(r'observation-[0-9a-f]{64}\.json', p.name) and not (dest/p.name).exists():
            shutil.copyfile(p, dest/p.name)
            count += 1
    print(key, len(frames[0]), 'matching views,', count, 'available visual cache entries')


if __name__ == '__main__':
    warm(sys.argv[1])
