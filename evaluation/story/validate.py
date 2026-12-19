"""Summarize only the two public excerpts. Never publish upload IDs, prompts, frames or private logs."""
from pathlib import Path
from collections import Counter
import json

stage = Path('.local/story')
output = Path('evaluation/story/results.json')


def read(path):
    return json.loads(path.read_text())


def verify_payload(spans):
    raw = json.dumps(spans).lower()
    for marker in ('input_messages', 'output_messages', 'data:image', '.mp4', 'sintel',
                   'he offers', 'young person', 'the hammer', 'receiver toward', 'phone receiver',
                   '.wav', 'elephants dream', 'image_url'):
        assert marker not in raw, marker


def walk(tree):
    for item in tree:
        yield item
        yield from walk(item.get('children', []))


indexed = {i['trace'] for p in stage.glob('hosted*.json') for i in read(p)['data']}
media = read(stage/'media.json')
result = {}
trace_data = {}
for film in ['fire', 'phone']:
    folder = stage/film
    trials = {p.stem: read(p) for p in folder.glob('*.json')}
    assert len(trials['final']['events']) == len(trials['survey-v2']['shots'])
    assert trials['survey-v1']['shots'] == trials['survey-v2']['shots']
    shots = []
    for s in trials['survey-v2']['shots']:
        ix = s['index']
        entry = dict(shot=ix, start=round(s['start']/24, 3), end=round(s['end']/24, 3),
                     duringSpeech=s['dialogue'], firstObservation=s.get('observation', {}).get('action', s.get('issue')))
        for version in ['plan-v1', 'plan-v2', 'checked', 'final']:
            e = trials[version]['events'][ix]
            entry[version] = {k: e[k] for k in ['decision', 'line', 'reason', 'seen', 'steps'] if k in e}
        shots.append(entry)
    trace_summary = {}
    for name, row in trials.items():
        if 'trace' in row:
            summary = dict(id=row['trace'])
            trace_summary[name] = summary
            trace_data[row['trace']] = summary
    result[film] = dict(frames=trials['survey-v2']['frames'], shots=shots, traces=trace_summary,
                        hypothetical={k: dict(indices=[c['index'] for c in v['cues']], added=round(v['extra']/24, 3),
                                             skipped=v['skipped']) for k, v in trials.items() if k.startswith('dry-')},
                        edited={k: v for k, v in media.items() if k.startswith(film)})
by_trace = {tid: [] for tid in trace_data}
for line in Path('.local/traces.jsonl').open():
    for _, envelope in json.loads(line)[1]:
        for span in envelope['items']:
            if span['trace_id'] in by_trace:
                by_trace[span['trace_id']].append(span)
for tid, meta in trace_data.items():
    spans = by_trace[tid]
    verify_payload(spans)
    root, = [s for s in spans if s.get('is_segment')]
    ids = {s['span_id'] for s in spans}
    assert len(ids) == len(spans)
    assert all(s is root or s.get('parent_span_id') in ids for s in spans)
    calls = [s['attributes'] for s in spans if s['name'].startswith('chat ')]
    usage = {k: [c['gen_ai.usage.' + k + '_tokens']['value'] for c in calls] for k in ['input', 'output']}
    assert all(int(n) > 0 for ns in usage.values() for n in ns)
    meta.update(indexed=tid in indexed, spans=len(spans), seconds=round(root['end_timestamp']-root['start_timestamp'], 2),
                tools=sum(s['name'].startswith('execute_tool ') for s in spans),
                models=dict(Counter(c['gen_ai.request.model']['value'] for c in calls)),
                tokens={k: sum(int(n) for n in v) for k, v in usage.items()})
for path in stage.glob('trace-*.json'):
    remote = read(path)
    meta = trace_data[remote['traceId']]
    spans = list(walk(remote['spans']))
    assert len(spans) == remote['spanCount'] == meta['spans']
    verify_payload(spans)
    for kind, total in meta['tokens'].items():
        assert sum(int(s['data'].get('gen_ai.usage.'+kind+'_tokens', 0)) for s in spans) == total
    meta['remoteSpansAndTokensMatched'] = True
    meta['indexed'] = True
print('Hosted', sum(t['indexed'] for t in trace_data.values()), 'of', len(trace_data))
print('Calls', sum(sum(t['models'].values()) for t in trace_data.values()))
print('Missing', [k for k, t in trace_data.items() if not t['indexed']])
for film, trial in result.items():
    print(film, [s['final'].get('line', s['final']['reason']) for s in trial['shots']])
output.write_text(json.dumps(result, indent=2)+'\n')
