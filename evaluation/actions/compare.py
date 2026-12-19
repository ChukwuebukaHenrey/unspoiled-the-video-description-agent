"""Compare only exported cues. This report is never passed to inference or rendering."""
import json
from hashlib import sha256
from pathlib import Path


def read(file):
    return json.loads(file.read_text())


def listen(trial):
    spoken = []
    for c in trial['rendered']['cues']:
        d = trial['decisions'][c['index']]
        event = d['final']
        assert event['decision'] == 'PROPOSE' and event['line'] == c['line']
        assert c['seen'] == event['seen'] and c['seen'] <= c['at']/24 + 1e-6
        assert d['start'] <= c['seen'] < d['end']
        contact = event.get('contact', {})
        spoken.append(dict(index=d['shot'], line=c['line'], evidence=c['seen'],
                           source=round(c['at']/24, 3), player=round(c['start'], 3),
                           afterCut=c['at']/24 >= d['end'], contact=contact))
    return spoken


stage = Path('.local/continuity')
here = Path('evaluation/actions')
before = read(Path('evaluation/continuity/linked.json'))
after = read(here/'results.json')
comparison = {}
for letter, scene in [('a', 'bowl'), ('b', 'telephone')]:
    old, new = before[scene], after[scene]
    assert old['hashes']['source'] == new['hashes']['source']
    assert old['sourceSeconds'] == new['sourceSeconds']
    scans = [read(directory/'observed.json') for directory in [stage/letter,stage/'actions'/letter]]
    assert [s['frames'] for s in scans[0]['shots']] == [s['frames'] for s in scans[1]['shots']]
    roots = [Path('.local')/read(d/'input.json')['id'] for d in [stage/letter,stage/'actions'/letter]]
    assert roots[0] != roots[1]
    frames = [f for shot in scans[0]['shots'] for f in shot['frames']]
    for f in frames:
        for kind in ['frame','detail']:
            files = [root/f'{kind}-{f}.jpg' for root in roots]
            assert files[0].read_bytes() == files[1].read_bytes()
    for suffix, digest in new['hashes']['hashes'].items():
        path = stage/'actions'/letter/('agent'+suffix)
        assert digest == sha256(path.read_bytes()).hexdigest()
    assert new['correctionsByHuman'] == 0
    current = listen(new)
    prev = listen(old)
    for t in current:
        if t['contact'].get('state') == 'USE':
            assert not t['afterCut']
        link = t['contact'].get('previousIndex')
        if link is not None:
            prior = new['decisions'][link]['final']
            assert prior['contact']['item'] == t['contact']['item']
            assert prior['seen'] < t['evidence']
    trace = list(new['traces'].values())
    comparison[scene] = dict(sampledFrames=len(frames), before=prev, after=current,
        tracks=dict(duration=round(new['rendered']['duration'],3),holds=new['audioCheck']['holds'],
                    added=round(new['rendered']['extra']/24,3),overlaps=new['audioCheck']['detectedOverlaps']),
        telemetry=dict(hosted=sum(r['remoteMatched'] for r in trace),
                       models=sum(sum(r['models'].values()) for r in trace),
                       tools=sum(r['tools'] for r in trace), cacheHits=sum(r['cacheHits'] for r in trace),
                       spans=sum(r['spans'] for r in trace),
                       inputTokens=sum(r['tokens']['input'] for r in trace),
                       outputTokens=sum(r['tokens']['output'] for r in trace)))
    print(scene,comparison[scene]['tracks'],comparison[scene]['telemetry'])
    for t in current:
        print(t['source'], t['player'], t['line'])
(here/'comparison.json').write_text(json.dumps(comparison, indent=2,ensure_ascii=False)+'\n')
