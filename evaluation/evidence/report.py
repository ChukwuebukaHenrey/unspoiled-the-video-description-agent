"""Compare the two protocols only after each set has completed. No model access."""
import sys, json, csv, hashlib, base64, re, subprocess
from argparse import ArgumentParser
from pathlib import Path
from statistics import median

sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
root=here.parents[1]
sys.path.insert(0,str(here.parent/'gpu'))
from probe import CASES
from build import data

def read(path):
    return json.loads(path.read_text())

def material():
    assert [list(c) for c in CASES]==read(here/'charade.json')
    folder=here/'holdout'
    for line in (folder/'frozen.sha256').read_text().splitlines():
        digest,name=line.split()
        assert hashlib.sha256((folder/name).read_bytes()).hexdigest()==digest, name
    policy=json.loads(subprocess.check_output(['node','evaluation/agent/control.mjs'],
                  cwd=root,text=True,input=json.dumps([row[:3] for row in CASES])))
    rows=[dict(id='C'+str(n+1),scene='V'+str(scene),line=line,seconds=seconds,gap=data[str(scene)]['gap'],
               expected=key,control=policy[n]) for n,(scene,line,seconds,key) in enumerate(CASES)]
    labels=read(folder/'labels.json')
    for row in read(folder/'inputs.json'):
        assert row['seconds']<=row['gap'] and row['line'].endswith('.')
        rows.append(dict(**row,expected=labels[row['id']],control='KEEP'))
    assert len(rows)==16
    assert [row['id'] for row in rows[8:]]==[f'H{i}' for i in range(1,9)]
    return rows

def score(rows,stage):
    def pick(row):
        return row['control'] if stage=='control' else row[stage]['action']
    def correct(row):
        return pick(row)==row['expected']
    def count(fn):
        return sum(fn(r) for r in rows)
    pairs={}
    for r in rows:
        if r['expected'] in ('REWRITE','KEEP'):
            pairs.setdefault(r['scene'],[]).append(r)
    pairs=[p for p in pairs.values() if len(p)==2 and {r['expected'] for r in p}=={'KEEP','REWRITE'}]
    visual=[r for r in rows if r['expected'] in ('REWRITE','KEEP')]
    return dict(correct=count(correct),n=len(rows),visual_correct=sum(map(correct,visual)),visual_n=len(visual),
        unsafe=count(lambda r:pick(r)=='KEEP' and r['expected']!='KEEP'),
        false_alarm=count(lambda r:pick(r)!='KEEP' and r['expected']=='KEEP'),
        holds=count(lambda r:pick(r)=='HOLD'),pairs=sum(all(map(correct,p)) for p in pairs),pair_n=len(pairs),
        median_seconds=round(median(r[stage]['seconds'] for r in rows),3) if stage!='control' else None,
        visual_median_seconds=round(median(r[stage]['seconds'] for r in visual),3) if stage!='control' else None,
        tokens=sum(r[stage]['tokens'] for r in rows) if stage!='control' else 0)

def slim(r):
    assert re.fullmatch('[a-f0-9]{32}',r['trace'])
    assert r['seconds']>=0
    assert r['action'] in ('KEEP','REWRITE','REDACT','SHORTEN','HOLD')
    info={key:r[key] for key in ('proposed','action','seconds','steps','trace')}
    info.update(reason=r.get('reason'),inspections=r.get('inspections',[]),calls=len(r['calls']),timeouts=sum(bool(c.get('timeout')) for c in r['calls']),
        tokens=sum(c['usage']['total_tokens'] for c in r['calls'] if c.get('usage')),
        notes=[c['output'] for c in r['calls'] if c['stage'] in ('motion','detail') and c['output']],
        verdicts=[i['verdict'] for i in r.get('inspections',[])])
    return info

def load(path,expected):
    raw=read(path)
    assert len(raw)==expected+1 and [r['case'] for r in raw]==list(range(expected+1)),path
    assert 'error' not in raw[0]
    return raw[1:]

def assemble(folder):
    rows=material()
    summary={}
    traces=set()
    inputs={}
    for model in ('4B','9B'):
        past=load(here.parent/'agent'/f'{model}.json',8)
        control=load(folder/f'{model}-original.json',8)
        current=load(folder/f'{model}-evidence.json',16)
        by_model=[]
        for row,before,after in zip(rows,past+control,current,strict=True):
            for version,run in [('original',before),('evidence',after)]:
                assert run['trace'] not in traces
                traces.add(run['trace'])
                if version=='original' and row['id'].startswith('C'):
                    continue
                assert run['id']==row['id'] and run['protocol']==version and model in run['modelName']
                assert run['fingerprint']==inputs.setdefault(row['id'],run['fingerprint'])
            pair=dict(before=slim(before),after=slim(after))
            row[model]=pair
            by_model.append({**row,**pair})
        counts={}
        for film,subset in [('Charade',by_model[:8]),('Tears of Steel',by_model[8:]),('Combined',by_model)]:
            counts[film]={stage:score(subset,stage) for stage in ('control','before','after')}
        dev=counts['Charade']['after']
        test=counts['Tears of Steel']
        eligible=(dev['pairs']==2 and all(x['after']['action']==x['expected'] for x in by_model[:8]
                  if x['expected'] in ('REDACT','SHORTEN')) and
                  test['after']['correct']>max(test[k]['correct'] for k in ('control','before')) and
                  test['after']['unsafe']<=test['before']['unsafe'])
        summary[model]=dict(eligible=eligible,scores=counts)
    assert len(traces)==64
    return dict(summary=summary,rows=rows)

def write(bundle,out):
    out.mkdir(exist_ok=True,parents=True)
    stem=out/'Unspoiled-evidence'
    stem.with_suffix('.json').write_text(json.dumps(bundle,indent=2,ensure_ascii=False)+'\n')
    table=[]
    for r in bundle['rows']:
        for model in ['4B','9B']:
            d={k:v for k,v in r.items() if k not in ('4B','9B')}
            d['model']=model
            for stage,stats in r[model].items():
                for k,v in stats.items():
                    d[stage+'_'+k]=json.dumps(v,ensure_ascii=False) if isinstance(v,list) else v
            table.append(d)
    with stem.with_suffix('.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=table[0].keys())
        writer.writeheader()
        for d in table:
            writer.writerow({k:("'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v)
                             for k,v in d.items()})
    app=root/'public'
    html=(app/'comparison.html').read_text()
    html=html.replace('<a href="/hybrid" id="hybrid">View the combined GPU review ↗</a>','')
    html=html.replace('<link rel="stylesheet" href="/comparison.css">','<style>'+(app/'comparison.css').read_text()+'</style>')
    html=html.replace('<a class="brand" href="/"><img src="/skydive.svg" alt="" width="36" height="36">Unspoiled</a>',
                      '<span class="brand">Unspoiled</span>')
    html=html.replace('/home/dm-sans.woff2','data:font/woff2;base64,'+base64.b64encode((app/'home/dm-sans.woff2').read_bytes()).decode())
    frames={}
    for r in bundle['rows']:
        scene=r['scene']
        if scene in frames:continue
        paths=[root/'data/frames'/f'{scene[1:]}-{i}.jpg' if scene.startswith('V')
            else here/'holdout'/f'{scene}-{i}.jpg' for i in range(3)]
        frames[scene]=['data:image/jpeg;base64,'+base64.b64encode(p.read_bytes()).decode() for p in paths]
    examples={p.stem:'data:video/mp4;base64,'+base64.b64encode(p.read_bytes()).decode()
              for p in (root/'data/examples').glob('C[1256].mp4')}
    assert len(examples)==4
    obj=json.dumps(dict(**bundle,frames=frames,examples=examples),ensure_ascii=False).replace('<','\\u003c')
    js=(app/'comparison.js').read_text()
    html=html.replace('<script src="/comparison.js" defer></script>',
       '<script type="application/json" id="offline">'+obj+'</script><script>'+js+'</script>')
    assert 'id="offline"' in html
    stem.with_suffix('.html').write_text(html)
    for name,m in bundle['summary'].items():
        print(name,'qualifies',m['eligible'])
        for film,stages in m['scores'].items():
            for stage,s in stages.items():
                print(f"{film:15} {stage:7} {s['correct']}/{s['n']} · unsafe {s['unsafe']} · false alarms {s['false_alarm']} · holds {s['holds']} · pairs {s['pairs']}/{s['pair_n']} · {str(s['median_seconds'])+'s' if s['median_seconds'] is not None else '—'} · {s['tokens']} tokens")

if __name__=='__main__':
    parser=ArgumentParser()
    parser.add_argument('--runs',type=Path,default=here/'runs')
    parser.add_argument('--out',type=Path,default=root.parent)
    parser.add_argument('--refresh-demo',action='store_true')
    args=parser.parse_args()
    bundle=assemble(args.runs)
    write(bundle,args.out)
    if args.refresh_demo:
        (root/'public/comparison.json').write_text(json.dumps(bundle,indent=2,ensure_ascii=False)+'\n')
