"""Verify walkthrough trace IDs against local spans and Sentry CLI output.

Use the project slug, never the clip access key, as the CLI argument. Keep full
responses in the ignored recording directory. Only aggregate fields leave it.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import subprocess
import time

args = argparse.ArgumentParser()
args.add_argument('project', help='organization/project')
args.add_argument('--fresh', action='store_true')
args.add_argument('--partial', action='store_true', help='Check completed stages without writing the public summary')
options = args.parse_args()
assert re.fullmatch(r'[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+', options.project)
work = Path('.local/walkthrough')
private = (work/'project.private').read_text()
assert re.fullmatch('[0-9a-f]{32}', private)
status = json.loads((Path('.local')/private/'story.json').read_text())
traces = status['traces']
assert len(traces) == len(set(traces))
if not options.partial:
    assert status['stage'] == 'ready' and len(traces) in [7, 8]
local = defaultdict(list)
for line in Path('.local/traces.jsonl').open():
    if not any(tid in line for tid in traces):
        continue
    for _, envelope in json.loads(line)[1]:
        for item in envelope['items']:
            if item['trace_id'] in traces:
                local[item['trace_id']].append(item)


def walk(nodes):
    for node in nodes:
        yield node
        yield from walk(node.get('children', []))


def download(index, tid):
    dest = work/f'hosted-{index}.json'
    if dest.is_file() and not options.fresh:
        saved = json.loads(dest.read_text())
        if saved['traceId'] == tid:
            return saved
    assert re.fullmatch('[0-9a-f]{32}', tid) and tid != private
    for i in range(4):
        if i:
            time.sleep(5*i)
        result = subprocess.run(['sentry', 'trace', 'view', options.project+'/'+tid,
                                 '--fresh', '--spans', 'all', '--full', '--json'],
                                text=True, capture_output=True, timeout=75)
        if result.returncode:
            continue
        data = json.loads(result.stdout)
        if data['traceId'] == tid and data['spanCount'] == len(local[tid]):
            dest.write_text(result.stdout)
            return data
    raise RuntimeError('Hosted span tree unavailable for stage '+str(index))


def verify(index, tid):
    spans = local[tid]
    if not spans:
        raise RuntimeError('Local spans still pending for stage '+str(index))
    remote = download(index, tid)
    flat = list(walk(remote['spans']))
    by_id = {s['span_id']: s for s in flat}
    assert remote['traceId'] == tid and remote['spanCount'] == len(flat) == len(spans)
    assert len(by_id) == len(flat) and set(by_id) == {s['span_id'] for s in spans}
    roots = [s for s in spans if s.get('is_segment')]
    assert len(roots) == 1
    root = roots[0]
    models, tokens, hits, tools, decisions = Counter(), Counter(), 0, [], []
    for local_span in spans:
        other = by_id[local_span['span_id']]
        assert local_span.get('parent_span_id') == other.get('parent_span_id')
        assert local_span is root or local_span.get('parent_span_id') in by_id
        assert local_span['name'] == other['description']
        attrs = {k: v.get('value') for k, v in local_span['attributes'].items()}
        data = other['data']
        assert (attrs.get('cache.hit') is True) == (data.get('cache.hit') is True) == (other['op'] == 'cache.get')
        if other['op'] == 'cache.get':
            hits += 1
        elif other['op'] == 'gen_ai.chat':
            model = attrs['gen_ai.request.model']
            assert data['gen_ai.request.model'] == model
            models[model] += 1
            for kind in ['input', 'output']:
                k = 'gen_ai.usage.'+kind+'_tokens'
                assert int(data[k]) == int(attrs[k]) > 0
                tokens[kind] += int(data[k])
        elif other['op'] == 'gen_ai.execute_tool':
            assert attrs['gen_ai.tool.name'] == data['gen_ai.tool.name']
            tools.append(attrs['gen_ai.tool.name'])
            selected = {}
            for k in ['story.decision', 'story.reason', 'story.contact', 'story.inspection', 'story.dispute']:
                if k not in attrs:
                    continue
                assert attrs[k] == data[k] and re.fullmatch('[A-Za-z_]+', attrs[k])
                selected[k] = data[k]
            if selected:
                decisions.append(dict(tool=tools[-1], **selected))
    payload = json.dumps([spans, flat]).lower()
    forbidden = [private, status.get('output', {}).get('key'), '.mp4', '.m4a', 'elephants dream',
                 'input_messages', 'output_messages', 'image_url', 'data:image', 'telephone receiver']
    assert not any(m and m in payload for m in forbidden), 'Unexpected content in trace payload'
    print(index, root['name'], len(spans), 'spans verified', flush=True)
    return dict(stage=root['name'], trace=tid, remoteMatched=True, spans=len(spans),
                seconds=round(root['end_timestamp']-root['start_timestamp'], 3),
                models=dict(models), tokens=dict(tokens), cacheHits=hits, tools=tools, decisions=decisions)


report = [verify(i, tid) for i, tid in enumerate(traces)]
print('Totals', len(report), 'traces', sum(r['spans'] for r in report), 'spans',
      sum(sum(r['models'].values()) for r in report), 'model calls',
      sum(len(r['tools']) for r in report), 'tool calls', sum(r['cacheHits'] for r in report), 'cache hits')
if not options.partial:
    assert sum(sum(r['models'].values()) for r in report) > 0
    Path(__file__).with_name('traces.json').write_text(json.dumps(report, indent=2)+'\n')
