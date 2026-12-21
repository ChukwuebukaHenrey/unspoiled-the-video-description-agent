"""Prepare the DEV draft and the local Sentry screenshot kit. No publication."""
import argparse
from pathlib import Path
import re
from urllib.parse import urlparse
import zipfile

parser=argparse.ArgumentParser()
parser.add_argument('site')
args=parser.parse_args()
url=args.site.rstrip('/')
parts=urlparse(url)
if (parts.scheme!='https' or not parts.hostname or parts.username or parts.password
    or parts.query or parts.fragment or parts.path or '--preview.' in parts.hostname):
    raise ValueError('Pass a deployed HTTPS site origin')
base=Path(__file__).resolve().parent
evidence=Path('/workspace/Unspoiled-Sentry')
draft=(base/'DEV.md').read_text().replace('REPLACE_DEMO_URL',url+'/')
draft=draft.replace('The images below show hosted Sentry traces retrieved through the Sentry CLI. Each reproduces the span tree with selected JSON fields below it. The CLI rounds its displayed times.',
    'These terminal screenshots show the hosted traces I retrieved with Sentry’s CLI. Below each tree are selected fields from the trace JSON. The CLI rounds the times in the tree. [Read the traces as text]('+url+'/#traces).')
shots=sorted(evidence.glob('*.png'))
assert len(shots)==6
with zipfile.ZipFile(evidence.with_suffix('.zip'),'w',zipfile.ZIP_DEFLATED) as z:
    for image in shots:
        draft=draft.replace('REPLACE_'+image.name[:2]+'_URL',url+'/traces/'+image.name)
        for path in (image,image.with_suffix('.txt')):
            assert path.stat().st_size>300
            z.write(path,path.name)
assert not re.search(r'REPLACE_|localhost|/workspace/|\.local/',draft)
assert draft.count('![')==5 and 'published: false' in draft
target=evidence.parent/'Unspoiled-DEV-draft.md'
target.write_text(draft)
with zipfile.ZipFile(evidence.with_suffix('.zip')) as z:
    assert z.testzip() is None and len(z.namelist())==12
print('Draft only. Confirm all links work without login before posting.')
