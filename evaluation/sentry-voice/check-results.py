"""Recompute the published totals without running a model or signing into Sentry."""
import csv
import hashlib
import json
import statistics
from collections import defaultdict
from pathlib import Path

base = Path(__file__).resolve().parent
results = base / 'results'
summary = json.loads((results / 'summary.json').read_text())
with (results / 'turns.csv').open(encoding='utf-8') as stream:
    turns = list(csv.DictReader(stream))
by_trace = {row['trace_url'].rstrip('/').split('/')[-1]: row for row in turns}
assert len(turns) == len(by_trace) == 168
assert set(summary) == {row['run'] for row in turns}
for run, expected in summary.items():
    files = ['fresh.json', 'fresh-run.mjs'] if run in ('fresh', 'retest') else ['cases.json', 'holdout.json', 'run.mjs']
    manifest = hashlib.sha256(b''.join((base / f).read_bytes() for f in files)).hexdigest()
    assert manifest == expected['metadata']['manifest']
    steps = defaultdict(list)
    rows = [row for row in turns if row['run'] == run]
    for row in rows:
        assert int(row['hosted_spans']) > 0
        steps[row['id']].append(row['passed'] == 'True')
    failures = [key for key, checks in steps.items() if not all(checks)]
    assert failures == expected['failed']
    assert len(steps) == expected['cases'] and len(steps)-len(failures) == expected['passed']
    assert len(rows) == expected['traces']
    assert sum(int(row['real_calls']) for row in rows) == expected['live_calls']
    assert sum(int(row[key] or 0) for row in rows for key in ('input_tokens','output_tokens')) == expected['tokens']
    assert statistics.median(float(row['wall_ms']) for row in rows if not row['injection']) == expected['median_ms']
    print(run, expected['passed'], '/', len(steps), 'across', len(rows), 'traces')
traces = {t['traceId']: t['spans'] for t in json.loads((results / 'traces.json').read_text())}
assert len(traces) == 8
for trace, spans in traces.items():
    row = by_trace[trace]
    assert int(row['hosted_spans']) == len(spans)
    assert spans[0]['status'] == row['agent_status'] and spans[0]['outcome'] == row['agent_outcome']
    model = [s for s in spans if s['op'] == 'gen_ai.chat']
    assert bool(model) == bool(row['model_status'])
    if model:
        assert model[0]['status'] == row['model_status']
        for name in ('input_tokens','output_tokens'):
            assert str(model[0].get(name,'')) == row[name]
for group in json.loads((results / 'hosted-status.json').read_text()):
    assert sum(s['op'] == group['span.op'] and s['status'] == group['span.status']
               for s in traces[group['trace']]) == group['count()']
print('Matched manifests, scores, tokens, timings and selected Sentry fields.')
