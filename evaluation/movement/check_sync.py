"""Verify the encoded image visible when each automatic line starts."""
import json
from pathlib import Path
import sys

import cv2 as cv
import numpy as np

cv.setNumThreads(1)
study = 'delivery' if '--delivery' in sys.argv else 'movement'


def read(path):
    return json.loads(path.read_text())


def pictures(file, wanted):
    cap = cv.VideoCapture(str(file))
    output = {}
    try:
        assert abs(cap.get(cv.CAP_PROP_FPS)-24) < .01
        for i in range(max(wanted)+1):
            assert cap.grab()
            if i in wanted:
                valid, img = cap.retrieve()
                assert valid
                output[i] = cv.resize(img, (320,180), interpolation=cv.INTER_AREA)
    finally:
        cap.release()
    return output


def verify(letter, path=None):
    path = path or Path('.local/continuity')/study/letter
    project = Path('.local')/read(path/'input.json')['id']
    cues = read(path/'mix.json')['cues']
    shots = read(project/'survey.json')['shots']
    if (path/'observed.json').exists():
        assert shots == read(path/'observed.json')['shots']
    decisions = read(path/'final.json')['events']
    # FFmpeg clones the last displayed frame before a pause. A cue in a
    # natural gap or before a terminal hold starts on its selected frame.
    src = [cue['at']-int(cue['pause']>0 and cue.get('holdAt', cue['at']) == cue['at']) for cue in cues]
    dst = [round(24*cue['start']) for cue in cues]
    source = pictures(project/'film.mp4',set(src))
    rendered = pictures(path/'agent.mp4',set(dst))
    checks = []
    for cue, before, after in zip(cues,src,dst,strict=True):
        e = decisions[cue['index']]
        shot = shots[e['index']]
        delta = cv.absdiff(source[before],rendered[after])
        error = float(np.mean(delta))
        assert error < 5, (letter, before, after, error)
        assert before >= round(cue['seen']*24), (letter,before,cue['seen'])
        if cue.get('phase')=='lead':
            assert before/24 < e['seen']
        in_shot = shot['start'] <= before < shot['end']
        if e.get('bounded') or 'lead' in e or e.get('contact',{}).get('state')=='USE':
            assert in_shot
        checks.append(dict(index=cue['index'],phase=cue.get('phase','main'),sourceFrame=before,
                           renderedFrame=after,insideShot=in_shot,meanAbsoluteError=round(error,3)))
    print(letter,len(checks),'matched frames,',sum(v['insideShot'] for v in checks),'inside shot')
    return checks


if '--rechecks' in sys.argv:
    trials = {'short': Path('.local/walkthrough/direction'), 'grip': Path('.local/continuity/follow-proof')}
    reports = {k:verify(k, path) for k,path in trials.items() if read(path/'mix.json')['cues']}
    Path('evaluation/delivery/recheck-sync.json').write_text(json.dumps(reports,indent=2)+'\n')
    sys.exit(0)

all_letters = 'abcd' if study == 'delivery' else 'abc'
letters = [arg for arg in sys.argv[1:] if arg != '--delivery'] or list(all_letters)
assert set(letters)<=set(all_letters)
reports = {key:verify(key) for key in letters}
if set(letters)==set(all_letters):
    (Path('evaluation')/study/'sync.json').write_text(json.dumps(reports,indent=2)+'\n')
