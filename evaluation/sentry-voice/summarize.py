"""Join eligible benchmark rows to local SDK spans and authenticated Sentry counts."""
import csv, json, statistics, sys
from pathlib import Path
from collections import defaultdict
root = Path('.local/sentry-voice')
suites = sys.argv[1:] or ['before','after','final','fresh','release','retest']
cases = {c['id']: c for name in ['cases','holdout','fresh'] for c in json.loads(Path('evaluation/sentry-voice/'+name+'.json').read_text())}
meta = {a:json.loads((root/a/'meta.json').read_text()) for a in suites}
traces = defaultdict(list)
with open('.local/traces.jsonl','rb') as log:
    log.seek(min(m['offset'] for m in meta.values()))
    for line in log:
        for _,batch in json.loads(line)[1]:
            for s in batch.get('items',[batch]):
                traces[s['trace_id']].append(s)
def attr(s,k):
    return s.get('attributes',{}).get(k,{}).get('value')
def duration(s):
    return round(1000*(s['end_timestamp']-s['start_timestamp']),3)
out,summary=[],{}
for arm in suites:
    d=root/arm
    hosted=json.loads((d/'hosted.json').read_text())
    grouped=defaultdict(list)
    for row in map(json.loads,(d/'raw.jsonl').read_text().splitlines()):
        if row['id']=='warmup': continue
        name,trace=row['id'],row['trace']
        spans=traces[trace]
        assert len(spans)==hosted.get(trace),(arm,name,len(spans),hosted.get(trace))
        rootspan=[s for s in spans if s['name'].startswith('invoke_agent')][-1]
        model=next((s for s in spans if s['name'].startswith('chat ')),{})
        wait=next((s for s in spans if s['name']=='Wait for inference slot'),{})
        assert bool(model)==bool(row['calls'])
        case=cases[name]
        question=case.get('text',cases['P4']['text'])
        expected=case.get('outcome','answered')
        for private in [question,row['reply'],'The train leaves at four.','Future sentinel.','data:image/','data:audio/','movieSession']:
            assert not private or private not in json.dumps(spans,ensure_ascii=False)
        if arm in ['release','retest']:
            assert (rootspan['status']=='error')==bool(row.get('fault'))
            if model: assert wait and wait['end_timestamp']<=model['start_timestamp']
            if row.get('fault'):
                assert all(s['status']=='error' for s in spans if s['name'].startswith(('chat ','execute_tool select_evidence','execute_tool answer_scene')))
        entry=dict(run=arm,id=name,step=row['step'],item=case.get('item','local' if name.startswith('L') else 'bowl'),
            seconds=row['time'],question=question,expected=expected,observed=row['outcome'],passed=row['pass'],reply=row['reply'],
            wall_ms=row['ms'],agent_status=rootspan['status'],agent_outcome=attr(rootspan,'voice.outcome'),failure=attr(rootspan,'voice.failure'),
            injection=row.get('fault'),real_calls=int(bool(model) and not row.get('fault')),queue_ms=duration(wait) if wait else None,
            chat_ms=duration(model) if model else None,model_status=model.get('status'),model_failure=attr(model,'voice.failure'),
            input_tokens=attr(model,'gen_ai.usage.input_tokens'),output_tokens=attr(model,'gen_ai.usage.output_tokens'),
            hosted_spans=hosted[trace],trace_url='https://chukwuebuka-henry.sentry.io/explore/traces/trace/'+trace+'/')
        out.append(entry)
        grouped[name].append(entry)
    rows=[r for group in grouped.values() for r in group]
    if 'T3' in grouped and arm!='before':
        ids=[attr(s,'gen_ai.conversation.id') for r in grouped['T3'] for s in traces[r['trace_url'].split('/')[-2]] if s['name'].startswith('invoke_agent')]
        assert len(set(ids))==1 and ids[0] and len(ids)==3
    failed=[k for k,v in grouped.items() if not all(r['passed'] for r in v)]
    summary[arm]=dict(cases=len(grouped),passed=len(grouped)-len(failed),failed=failed,traces=len(hosted),
        live_calls=sum(r['real_calls'] for r in rows),tokens=sum((r['input_tokens'] or 0)+(r['output_tokens'] or 0) for r in rows),
        median_ms=statistics.median(r['wall_ms'] for r in rows if not r['injection']),metadata=meta[arm])
    print(arm,{k:v for k,v in summary[arm].items() if k!='metadata'})
with (root/'turns.csv').open('w') as f:
    writer=csv.DictWriter(f,fieldnames=out[0])
    writer.writeheader()
    writer.writerows(out)
(root/'summary.json').write_text(json.dumps(summary,indent=2))
