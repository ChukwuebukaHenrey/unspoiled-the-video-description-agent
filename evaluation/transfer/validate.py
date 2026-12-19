"""Check a local trial against a fresh Sentry trace-list response, without exporting media or credentials."""
import json
import csv
from pathlib import Path
import sys

folder, hosted = map(Path, sys.argv[1:3])
indexed = {row['trace'] for row in json.loads(hosted.read_text())['data']}
expected = {}
results = []
for path in sorted(folder.glob('*.jsonl')):
    for line in path.read_text().splitlines():
        row = json.loads(line)
        # Keep only evaluation data for the licensed test film. Never include
        # upload capabilities, raw prompts or screenshots from a browser.
        draft = row.get('first') or {}
        results.append(dict(batch=path.stem, cue=row.get('id'), case=row.get('label'),
                            stage=row['step'], gap=row.get('gap'), first_try_seconds=draft.get('seconds'),
                            line=row.get('text'), seconds=row.get('seconds'),
                            failed_checks=' '.join(k for k,v in row.get('checks',{}).items() if not v),
                            status=row.get('status'), action=row.get('action'), reason=row.get('reason'),
                            tools=' '.join(row.get('steps', [])),
                            direction=next((i['direction'] for i in row.get('inspections',[]) if i.get('direction')), ''),
                            suggestion=row.get('suggestion'), error=row.get('error'),
                            wall_seconds=row.get('wall'), trace=row.get('trace')))
        if row.get('trace'):
            expected[row['trace']] = (path.stem, row)
for name in ['upload', 'cut']:
    file = folder / (name + '.json')
    if file.exists():
        expected[json.loads(file.read_text())['trace']] = (name, {'step': 'import'})
if (folder / 'export.log').exists():
    words = (folder / 'export.log').read_text().split()
    if words:
        expected[words[1]] = ('export', {'step': 'export'})

spans = {key: [] for key in expected}
for line in Path('.local/traces.jsonl').open():
    for _, data in json.loads(line)[1]:
        for span in data['items']:
            if span['trace_id'] in spans:
                spans[span['trace_id']].append(span)
assert expected
records = []
for key, (batch, row) in expected.items():
    items = spans[key]
    root, = [item for item in items if item.get('is_segment')]
    ids = {item['span_id'] for item in items}
    assert len(ids) == len(items)
    for item in items:
        assert item is root or item['parent_span_id'] in ids
    if row['step'] == 'agent':
        assert root['attributes']['review.action']['value'] == row['action']
        assert root['attributes']['review.steps']['value'] == ','.join(row['steps'])
    # Never copy span payloads into the report. Screen for known content.
    raw = json.dumps(items).lower()
    for marker in ('input_messages', 'output_messages', 'sintel', 'data:image', '.mp4', '.wav', 'she takes the bowl'):
        assert marker not in raw, marker
    calls = [s for s in items if 'gen_ai.usage.input_tokens' in s['attributes']]
    for call in calls:
        assert call['attributes']['gen_ai.usage.input_tokens']['value'] > 0
        assert call['attributes']['gen_ai.usage.output_tokens']['value'] > 0
    if row.get('proposed') == 'NOT_RUN':
        assert not calls
    records.append(dict(batch=batch, cue=row.get('id'), stage=row['step'], trace=key,
                        indexed=key in indexed, spans=len(items), model_calls=len(calls),
                        tokens=sum(c['attributes']['gen_ai.usage.'+kind+'_tokens']['value']
                                   for c in calls for kind in ['input','output'])))
print(len(records), 'complete traces,', sum(x['indexed'] for x in records), 'indexed,',
      sum(x['spans'] for x in records), 'spans,', sum(x['model_calls'] for x in records), 'inference calls')
if set(expected) - indexed:
    print('Check individual trace lookups for', sorted(set(expected) - indexed))
(folder / 'audit.json').write_text(json.dumps(records, indent=2)+'\n')
if results:
    with (folder / 'results.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=results[0], lineterminator='\n')
        writer.writeheader()
        writer.writerows(results)
