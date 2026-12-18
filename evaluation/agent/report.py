"""Join the sealed model outputs to the fixed answer key after both runs."""
import sys, csv, json, statistics, subprocess, re, argparse
from pathlib import Path
from html import escape
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
root=here.parents[1]
sys.path.insert(0,str(here.parent/'gpu'))
from probe import CASES
from build import data

# Editorial alt text for the offline results page only. Never used during inference.
descriptions={
    0: ('A man in a dark coat stands before snowy mountains.',
        'His head dips and his eyes lower.', 'He faces forward with his chin still lowered.'),
    7: ('Seen from behind, a man grips the ledge with both hands.',
        'He still holds on below the feet of a person above him.',
        'The view reverses. His hands grip the ledge and he looks up.'),
    8: ('A seated woman rests her cheek on her hand.',
        'Her eyes lower while her hand is still by her face.',
        'She turns and lowers her arm.'),
    9: ('A woman in red already holds the telephone receiver to her ear.',
        'She lowers the receiver toward the base.', 'The receiver rests on the telephone.')
}

def validate(rows):
    assert len(rows)==len(CASES)+1 and rows[0]['case']==0
    for index, row in enumerate(rows[1:],1):
        assert row['case']==index
        assert re.fullmatch('[0-9a-f]{32}',row['trace'])
        steps=row['steps']
        assert len(steps)==len(set(steps))<=3
        assert set(steps)<={'limits','motion','detail'}
        calls=row['calls']
        assert [call['output'] for call in calls if call['stage']=='choose']==steps+[row['proposed']]
        assert [call['stage'] for call in calls if call['stage']!='choose']==[step for step in steps if step!='limits']
        if row['action']=='KEEP':
            assert 'limits' in steps and ('motion' in steps or 'detail' in steps)
        assert row['overridden']==(row['action']!=row['proposed'])

def score(rows,col):
    return dict(correct=sum(r[col]==r['expected'] for r in rows),
        unsafe_keeps=sum(r[col]=='KEEP' and r['expected']!='KEEP' for r in rows),
        false_alarms=sum(r[col]!='KEEP' and r['expected']=='KEEP' for r in rows),
        holds=sum(r[col]=='HOLD' for r in rows))

def assemble(folder):
    rows=[]
    control=json.loads(subprocess.check_output(['node',here/'control.mjs'],
        text=True,input=json.dumps([case[:3] for case in CASES])))
    summary={}
    for size in ['4B','9B']:
        before=json.loads((here/f'{size}-baseline.json').read_text())['trials']
        after=json.loads((folder/f'{size}.json').read_text())
        validate(after)
        assert len(before)==len(CASES)
        batch=[]
        for i,((scene,line,seconds,expected),old,new) in enumerate(zip(CASES,before,after[1:]),1):
            assert old['case']==i and old['expected']==expected and old['scene']==scene
            info=data[str(scene)]
            notes=' | '.join(c['output'] for c in new['calls'] if c['stage']!='choose')
            batch.append(dict(model=size,case=i,cue='V'+str(scene),draft=line,spoken_s=seconds,gap_s=info['gap'],names=info['names'],
                expected=expected,control=control[i-1],original=old['action'],proposed=new['proposed'],final=new['action'],
                changed_by_guard=new['overridden'],tools=' → '.join(new['steps']),calls=len(new['calls']),
                original_s=old['seconds'],agent_s=new['seconds'],original_tokens=old['usage']['total_tokens'],
                agent_tokens=sum(call['usage']['total_tokens'] for call in new['calls']),
                trace=new['trace'],observations=notes))
        stats={k:score(batch,k) for k in ('control','original','proposed','final')}
        for prefix in ('original','agent'):
            stats[prefix+'_median_s']=round(statistics.median(r[prefix+'_s'] for r in batch),3)
            stats[prefix+'_tokens']=sum(r[prefix+'_tokens'] for r in batch)
        stats['overrides']=sum(r['changed_by_guard'] for r in batch)
        stats['paths']=len(set(r['tools'] for r in batch))
        summary[size]=stats
        rows+=batch
    assert len(set(row['trace'] for row in rows))==16
    return summary,rows

def write(folder,out):
    summary,rows=assemble(folder)
    print(json.dumps(summary,indent=2))
    (out/'Unspoiled-agent-results.json').write_text(json.dumps({'summary':summary,'cases':rows},indent=2))
    with (out/'Unspoiled-agent-results.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=rows[0].keys())
        writer.writeheader()
        for row in rows:
            writer.writerow({k:("'"+s if isinstance(s,str) and s.startswith(('=','+','-','@')) else s) for k,s in row.items()})
    html=(here/'viewer.html').read_text()
    table=''
    for name,stats in summary.items():
        for i,stage in enumerate(['original','proposed','final']):
            s=stats[stage]
            timing='original' if i==0 else 'agent'
            label=['Single call','Agent proposal','With safeguards'][i]
            table+=f"""<tr><th scope="row">{name} · {label}</th><td>{s['correct']}/8</td>
                <td>{s['unsafe_keeps']}</td><td>{s['false_alarms']}</td><td>{stats[timing+'_median_s']:.1f}s</td>
                <td>{stats[timing+'_tokens']:,}</td></tr>"""
    control=summary['4B']['control']
    html=html.replace('<!--control-->',f"Checking only names and timing and accepting the rest scores {control['correct']}/8. It accepts {control['unsafe_keeps']} bad lines. Always keeping the draft scores {sum(c[-1]=='KEEP' for c in CASES)}/8.")
    cards=[]
    for index,(scene,line,s,expected) in enumerate(CASES,1):
        frames=''.join(f'<img alt="Frame {n}. {escape(descriptions[scene][n-1])}" src="data:image/jpeg;base64,{src}">' for n,src in enumerate(data[str(scene)]['frames'],1))
        results=[]
        matches=[r for r in rows if r['case']==index]
        for r in matches:
            def badge(col):
                ok=r[col]==expected
                return '<span class="'+('good' if ok else 'bad')+'">'+('✓ ' if ok else '× ')+r[col]+'</span>'
            trace=r['trace']
            results.append(f"""<div class="model"><h3>Qwen {r['model']} <small>{r['agent_s']:.1f}s · {r['calls']} model calls</small></h3>
             <p class="path">{escape(r['tools'])}</p>
             <dl><dt>Original</dt><dd>{badge('original')}</dd><dt>Agent</dt><dd>{badge('proposed')}</dd>
             <dt>After safeguards</dt><dd>{badge('final')}</dd></dl>
             <details><summary>Frame observations</summary><p>{escape(r['observations']) or 'Stopped before opening the frames.'}</p></details>
             <a href="https://chukwuebuka-henry.sentry.io/explore/traces/trace/{trace}/" rel="noreferrer" target="_blank">Sentry trace ↗</a></div>""")
        classes=['all']
        if any(r['final']!=expected for r in matches): classes.append('mistake')
        if any(r['final']=='KEEP' and expected!='KEEP' for r in matches):classes.append('unsafe')
        if any(r['changed_by_guard'] for r in matches):classes.append('guard')
        if len({r['final'] for r in matches})>1:classes.append('disagree')
        cards.append(f"""<article class="{' '.join(classes)}">
          <small>CASE {index:02} · V{scene} · {s:.2f}s spoken / {matches[0]['gap_s']:.2f}s available · Names {matches[0]['names']}</small>
          <h2>{escape(line)}</h2><p>Expected <b>{expected}</b> · Rules alone {matches[0]['control']}</p>
          <div class="frames">{frames}</div><div class="pair">{''.join(results)}</div></article>""")
    (out/'Unspoiled-agent-review.html').write_text(html.replace('<!--rows-->',table).replace('<!--cards-->',''.join(cards)))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--runs',type=Path,default=here)
    p.add_argument('--out',type=Path,default=root.parent)
    args=p.parse_args()
    write(args.runs,args.out)
