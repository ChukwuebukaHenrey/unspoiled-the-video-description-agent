"""Assemble the private review kit from explicitly selected delivery materials."""
from hashlib import sha256
from pathlib import Path
import base64
import json
import re
import zipfile

NEXT = Path(__file__).resolve().parent
DELIVERY = NEXT.parent/'delivery'
OUT = NEXT.parents[2]
VIDEO = 'Unspoiled-GPU-walkthrough.mp4'
LISTEN = 'Unspoiled-agent-check'
intro = """Unspoiled · Private review

1. Watch Unspoiled-GPU-walkthrough.mp4. Hear the first GPU miss at 2m10s and the recovered lift at 2m38s. Open captions are in the picture and an optional English track is included.
2. Open Listen.html or unzip the mobile audio pack. The video compares passes one and three. The listening files contain the latest pass and two local sound replays. Give a volunteer only the audio pack. Use evaluation/next/LISTENER-GUIDE.md privately. Ask for a retelling before showing any titles, notes or frames. Do not coach the listener. Silence and uncertainty are valid findings.
3. Read the comparison in evaluation/next/REPORT.md. The recordings are unedited. Review the test results and the limits of the current agent before choosing which material to show.
4. Review the unpublished article in evaluation/delivery/SUBMISSION.md. Follow CHALLENGE.md for personal eligibility, official timing, screenshots and publication. The private demo needs a judge-accessible video URL and the article's images need DEV upload URLs. Check the finished page signed out.

No project access links or credentials are required to play these local files. The Sentry trace links require access to the private Sentry project. Never publish a project access URL from the editor. Share the licensed video with its credits. This review bundle is for the organizer only. The separate source archive contains the application and additional development references.
"""


def main():
    files = {VIDEO: OUT/VIDEO, VIDEO.replace('.mp4', '.vtt'): NEXT/'demo/walkthrough.vtt',
             'Listen.html': OUT/(LISTEN+'.html'), 'Mobile-listening.zip': OUT/(LISTEN+'.zip')}
    for folder, names in [
        (DELIVERY, ['SUBMISSION.md','CHALLENGE.md','REPORT.md','RESERVE.md','QA.md','PROTOCOL.md','LISTENING.md',
                    'rechecks.json','results.json','sync.json','recheck-sync.json',
                    'evidence/after.png','evidence/before.png','evidence/diagnostic.png',
                    'evidence/fields.png','evidence/traces.json','evidence/summary.jq','evidence/gpu-review.png',
                    'demo/traces.json','demo/README.md','BRIEF.md','WARM.md']),
        (NEXT, ['REPORT.md','HOLDOUT.md','SOUND.md','LISTENER-GUIDE.md','hosted.json','repeat.json','structured.json','independent.json','targeted.json',
                'demo/README.md','demo/walkthrough.vtt','trace-picture.cjs']),
        (NEXT.parent/'accelerator', ['README.md']),
        (NEXT.parent/'movement', ['writer-checks.json','REPORT.md','check_sync.py']),
        (NEXT.parent/'continuity', ['check_audio.py']),
        (NEXT.parents[1], ['pipeline.mjs','story-tools.mjs']),
        (NEXT.parents[1]/'data/sample/gpu', ['README.md','recordings.json'])]:
        for name in names:
            f = folder/name
            files[str(f.relative_to(NEXT.parents[1]))] = f
    assert sha256(files[VIDEO].read_bytes()).hexdigest() in (NEXT/'demo/README.md').read_text()
    seen=set()
    for name in ['hosted','repeat','structured','independent','targeted']:
        record=json.loads((NEXT/(name+'.json')).read_text())
        stages=[s for c in record['clips'].values() for s in c['traces'].values()]
        assert len(stages)==24 and all(s['remoteMatched'] for s in stages)
        seen.update(s['trace'] for s in stages)
    assert len(seen)==120
    recordings=json.loads(files['data/sample/gpu/recordings.json'].read_text())
    page=files['Listen.html'].read_text()
    with zipfile.ZipFile(files['Mobile-listening.zip']) as mobile:
        assert mobile.testzip() is None
        for i,r in enumerate(recordings,1):
            key=f'GPU-{i}.m4a'
            assert r['trace'] in seen and r['trial']=='targeted'
            assert bool(r['lines'])==(key in mobile.namelist())
            if r['lines']:
                data=mobile.read(key)
                assert sha256(data).hexdigest()==r['sha256']
                assert base64.b64encode(data).decode() in page
    dest=OUT/'Unspoiled-final-review.zip'
    with zipfile.ZipFile(dest,'w',compression=zipfile.ZIP_DEFLATED) as out:
        out.writestr('START.txt',intro)
        for name, path in files.items():
            if path.suffix in ('.md','.json','.html','.txt','.vtt','.mjs','.cjs','.py'):
                text=path.read_text()
                assert not re.search(r'KGAT_|sntryh_|sntrys_|github_pat_|ghp_|/stories/[0-9a-f]{32}|/story#[0-9a-f]{32}',text),name
            out.write(path,name)
    with zipfile.ZipFile(dest) as z:
        assert z.testzip() is None
        print(dest.name,len(z.infolist()),'items verified')


if __name__ == '__main__':
    main()
