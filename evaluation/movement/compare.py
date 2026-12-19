"""Read only completed study exports. The result never goes into the agent."""
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path

base = Path('evaluation/movement')
work = Path('.local/continuity/movement')


def load(path):
    return json.loads(path.read_text())


def summarize(clip):
    cues = []
    events = clip['decisions']
    for cue in clip['rendered']['cues']:
        shot = events[cue['index']]
        phase = cue.get('phase', 'main')
        event = shot['final']['lead'] if phase == 'lead' else shot['final']
        assert event['line'] == cue['line'] and event['decision'] == 'PROPOSE'
        assert event['seen'] == cue['seen'] and 24 * cue['seen'] <= cue['at'] + 1e-6
        assert shot['start'] <= cue['seen'] < shot['end']
        cues.append(dict(shot=shot['shot'], phase=phase, text=cue['line'], evidence=cue['seen'],
                         reason=event['reason'], source=round(cue['at']/24, 3),
                         player=round(cue['start'], 3), afterCut=cue['at']>=round(shot['end']*24)))
    return cues


current = load(base/'results.json')
previous = load(Path('evaluation/actions/results.json'))
comparison = {}
traces = {}
for key, label in [('a', 'bowl'), ('b', 'telephone'), ('c', 'meadow')]:
    record = current[label]
    assert record['correctionsByHuman'] == 0
    clip = work/key
    samples = load(clip/'observed.json')['shots']
    new = summarize(record)
    old = None
    if label in previous:
        before = previous[label]
        old = summarize(before)
        assert record['hashes']['source'] == before['hashes']['source']
        assert record['sourceSeconds'] == before['sourceSeconds']
        assert [s['frames'] for s in samples] == [s['frames'] for s in load(work.parent/'actions'/key/'observed.json')['shots']]
    else:
        assert record['hashes']['source'] not in [v['hashes']['source'] for v in previous.values()]
    for extension, digest in record['hashes']['hashes'].items():
        assert sha256((clip/('agent'+extension)).read_bytes()).hexdigest() == digest
    for name, ref in record['traces'].items():
        assert ref['trace'] not in traces and ref['remoteMatched']
        traces[ref['trace']] = ref
    mix = record['rendered']
    comparison[label] = dict(before=old, after=new, shots=len(samples),
        observedFrames=sum(len(s['frames']) for s in samples),
        extraSamples=sum(len(set(d['final'].get('motion',{}).get('frames', []))-set(s['frames']))
                         for d,s in zip(record['decisions'],samples,strict=True)),
        sourceSeconds=record['sourceSeconds'], playerSeconds=round(mix['duration'],3),
        addedSeconds=round(mix['extra']/24,3), skipped=mix['skipped'], audio=record['audioCheck'])
    print(label, len(new), 'lines,',len(mix['skipped']),'omitted,',round(mix['extra']/24,3),'s added')
    for cue in new:
        print(cue['source'],cue['player'],cue['text'],'(after cut)' if cue['afterCut'] else '')
assert len(traces)==27
summary = dict(traces=len(traces), **{k:sum(r[k] for r in traces.values()) for k in ['spans','tools','cacheHits']})
summary['models'] = dict(sum((Counter(r['models']) for r in traces.values()),Counter()))
summary['tokens'] = dict(sum((Counter(r['tokens']) for r in traces.values()),Counter()))
print(summary)
(base/'comparison.json').write_text(json.dumps(dict(telemetry=summary, clips=comparison),indent=2)+'\n')
