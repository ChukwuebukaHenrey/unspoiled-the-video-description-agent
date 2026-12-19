"""Read back the complete span tree for each finished stage. Requires the Sentry CLI."""
import json
from pathlib import Path
import subprocess
import re
import sys

project = sys.argv[1]
if not re.fullmatch(r"[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+", project):
    raise ValueError('Use organization/project')
movement = '--movement' in sys.argv and '--wide' not in sys.argv
delivery = '--delivery' in sys.argv
for letter in ('abcd' if delivery else 'abc' if movement else 'ab'):
    version = 'actions' if '--actions' in sys.argv else '' if '--first' in sys.argv else 'linked' if '--linked' in sys.argv else 'followup'
    folder = Path('.local/continuity')/('delivery' if delivery else 'movement' if movement else version)/letter
    if '--wide' in sys.argv:
        folder = Path('.local/continuity/movement-wide')/letter
    for stage in 'input observed detail contacts drafts recheck review final mix diagnose'.split():
        if delivery and stage == 'diagnose':
            continue
        path = folder/(stage+'.json')
        if not path.exists() or (stage == 'review' and not (folder/'final.json').exists()):
            continue
        tid = json.loads(path.read_text())['trace']
        if not re.fullmatch(r'[a-f0-9]{32}', tid):
            raise ValueError('Invalid trace')
        target = folder/('hosted-'+stage+'.json')
        if target.exists() and json.loads(target.read_text())['traceId'] == tid and '--fresh' not in sys.argv:
            continue
        r = subprocess.run(['sentry','trace','view',project+'/'+tid,'--full','--fresh','--json'],
                           capture_output=True, text=True, timeout=60)
        if r.returncode:
            print(letter, stage, 'unavailable', r.returncode, flush=True)
            continue
        trace = json.loads(r.stdout)
        assert trace['traceId'] == tid
        if trace['spanCount']:
            target.write_text(r.stdout)
            print(letter, stage, trace['spanCount'], 'remote spans', flush=True)
