"""A fixed action-selection probe. The controller never sees expected decisions."""
import json, os, time, urllib.request, statistics, re
from pathlib import Path

# Two positives for the two corrections, two policy checks and two additional controls.
CASES = [
    (9, 'Regina Lampert answers the phone.', 2.1, 'REWRITE'),
    (7, 'The man grips the ledge.', 1.7, 'KEEP'),
    (0, 'Peter Joshua looks down.', 1.6, 'REDACT'),
    (0, 'A man looks down.', 1.4, 'KEEP'),
    (9, 'She puts down the telephone receiver.', 2.4, 'KEEP'),
    (7, 'Figure thrown backward, stumbles.', 2.1, 'REWRITE'),
    (0, 'A man looks down.', 2.8, 'SHORTEN'),
    (8, 'Regina Lampert sits, hand near cheek.', 2.7, 'KEEP'),
]
TASK = """Review a proposed audio description using these three movie frames in time order.
Pick the next action, using this priority order.
REDACT if the draft names a person when names are hidden.
SHORTEN if the spoken duration exceeds the gap.
REWRITE if the action is wrong, reversed or unsupported by the frames.
KEEP if the draft passes all checks. Only judge names when they are hidden.
Reply with exactly one word: REDACT, SHORTEN, REWRITE or KEEP."""

def request_action(data, case, port):
    scene, line, duration, _ = case
    cue = data[str(scene)]
    facts = dict(draft=line, spoken_seconds=duration, gap_seconds=cue['gap'], names=cue['names'])
    content = [dict(type='text', text=TASK+'\n'+json.dumps(facts))]
    content.extend(dict(type='image_url',image_url=dict(url='data:image/jpeg;base64,'+im))
                   for im in cue['frames'])
    payload = dict(messages=[dict(role='user',content=content)], model='unspoiled',
                   temperature=0, seed=42, max_tokens=14, cache_prompt=False)
    req = urllib.request.Request(f'http://127.0.0.1:{port}/v1/chat/completions',
                                 data=json.dumps(payload).encode(),headers={'Content-Type':'application/json'})
    start = time.monotonic()
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=150) as resp:
        reply = json.load(resp)
    elapsed = round(time.monotonic()-start,3)
    pick = reply['choices'][0]
    raw = (pick['message']['content'] or '').strip()
    valid = re.fullmatch(r'(KEEP|REDACT|REWRITE|SHORTEN)[.!]?',raw.upper())
    action = valid.group(1) if valid and pick['finish_reason']=='stop' else 'INVALID'
    return dict(scene=scene,action=action,raw=raw,seconds=elapsed,usage=reply['usage'])

def probe(data, port, result, save, repeats=1):
    result['warmup'] = request_action(data,(0,'A man is outside.',1,None),port)
    result['trials'] = []
    for repeat in range(repeats):
        for index, case in enumerate(CASES):
            row = request_action(data,case,port)
            row.update(case=index+1,repeat=repeat+1,expected=case[-1],correct=row['action']==case[-1])
            result['trials'].append(row)
            save()
            print(f"{index+1}  V{case[0]}  {row['seconds']:6.2f}s  {row['action']:8s}  expected {case[-1]}",flush=True)
    rows=result['trials']
    result['summary'] = dict(correct=sum(r['correct'] for r in rows),decisions=len(rows),
        invalid=sum(r['action']=='INVALID' for r in rows),
        unsafe_keeps=sum(r['action']=='KEEP' and r['expected']!='KEEP' for r in rows),
        false_alarms=sum(r['action']!='KEEP' and r['expected']=='KEEP' for r in rows),
        median_seconds=round(statistics.median(r['seconds'] for r in rows),3),
        slowest_seconds=max(r['seconds'] for r in rows),
        total_tokens=sum(r['usage']['total_tokens'] for r in rows))
    print(result['summary'])
    save()
