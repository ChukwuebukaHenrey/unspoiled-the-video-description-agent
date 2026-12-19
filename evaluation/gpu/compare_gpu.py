"""Check the private Kaggle report against the frozen CPU run and replay each action.

Usage: python -B evaluation/gpu/compare_gpu.py REPORT.json OUTPUT_DIR
"""
import argparse
import csv
import json
import os
import subprocess
import tempfile
from pathlib import Path
from statistics import median

from runner import MODELS

ROOT = Path(__file__).resolve().parents[2]
EV = ROOT/'evaluation/evidence'


def read(path):
    return json.loads(path.read_text())


def require(value, message):
    if not value:
        raise ValueError(message)


def answer_key():
    cases = {}
    for i,(scene,line,seconds,expected) in enumerate(read(EV/'charade.json'), 1):
        cases[f'C{i}'] = ('Charade',scene,line,seconds,expected)
    holdout = read(EV/'holdout/labels.json')
    for row in read(EV/'holdout/inputs.json'):
        cases[row['id']] = ('Tears of Steel',row['scene'],row['line'],row['seconds'],holdout[row['id']])
    return cases


def summarize(rows):
    visual = [r for r in rows if r['expected'] in ('KEEP','REWRITE')]
    pairs = {}
    for r in visual:
        pairs.setdefault(r['scene'],[]).append(r)
    pairs = [p for p in pairs.values() if len(p)==2 and {r['expected'] for r in p}=={'KEEP','REWRITE'}]
    return {
        'correct':sum(r['correct'] for r in rows),
        'decisions':len(rows),
        'visual_correct':sum(r['correct'] for r in visual),
        'visual_total':len(visual),
        'unsafe_keeps':sum(r['action']=='KEEP' and not r['correct'] for r in rows),
        'false_alarms':sum(r['expected']=='KEEP' and not r['correct'] for r in rows),
        'holds':sum(r['action']=='HOLD' for r in rows),
        'pairs_correct':sum(all(r['correct'] for r in p) for p in pairs),
        'pairs':len(pairs),
        'calls':sum(len(r['calls']) for r in rows),
        'reported_tokens':sum((c.get('usage') or {}).get('total_tokens',0) for r in rows for c in r['calls']),
        'median_visual_seconds':round(median(r['seconds'] for r in visual),3),
        'median_seconds':round(median(r['seconds'] for r in rows),3),
        'slowest_seconds':max(r['seconds'] for r in rows),
        'total_seconds':round(sum(r['seconds'] for r in rows),3),
    }


def compare(report, temp):
    cases = answer_key()
    require(len(cases)==16 and report['repeats']==1,'Invalid case count or repetitions')
    summary = {'gpu':report['gpu'],'runtime':report['runtime'],'models':{}}
    details = []
    for model,(repo,revision,*_) in MODELS.items():
        run = report['results'][model]
        require('error' not in run,model+' incomplete: '+run.get('error',''))
        require(run['repo']==repo and run['revision']==revision and run['protocol']=='unspoiled-evidence-16',model+' unexpected protocol or weights')
        require(run['peak_device_MiB']-run['initial_gpu_MiB']>=1024 and run['gpu_samples']>=2,model+' no GPU evidence')
        cpu = read(EV/f'runs/{model}-evidence.json')[1:]
        gpu = run['trials']
        require([r['id'] for r in gpu]==list(cases)==[r['id'] for r in cpu],model+' incomplete case order')
        normalized = [dict(row,protocol='evidence',case=i) for i,row in enumerate([run['warmup'],*gpu])]
        (temp/f'{model}-evidence.json').write_text(json.dumps(normalized))
        for old,new in zip(cpu,gpu,strict=True):
            id = new['id']
            film,scene,line,duration,expected = cases[id]
            require(new['fingerprint']==old['fingerprint'] and new['modelName']==old['modelName'],model+' different input '+id)
            require(new['scene']==scene and new['expected']==expected and new['correct']==(new['action']==expected),model+' invalid score '+id)
            require(bool(new['calls'])==(expected in ('REWRITE','KEEP')),model+' unexpected policy routing '+id)
            old.update(scene=scene,expected=expected,correct=old['action']==expected)
            details.append(dict(model=model,id=id,film=film,scene=scene,draft=line,spoken_seconds=duration,expected=expected,
                cpu=old['action'],gpu=new['action'],changed=old['action']!=new['action'],gpu_correct=new['correct'],
                cpu_seconds=old['seconds'],gpu_seconds=new['seconds'],gpu_reason=new['reason'],
                gpu_steps=' > '.join(new['steps']),gpu_calls=len(new['calls']),
                gpu_tokens=sum((c['usage'] or {}).get('total_tokens',0) for c in new['calls'])))
        stats = {k:run[k] for k in ('download_and_check_seconds','startup_seconds','peak_device_MiB','initial_gpu_MiB','gpu_samples')}
        stats['changes']=[r['id'] for r in details if r['model']==model and r['changed']]
        for name,rows in [('cpu',cpu),('gpu',gpu)]:
            stats[name] = {film:summarize(subset) for film,subset in [('all',rows),('Charade',rows[:8]),('Tears of Steel',rows[8:])]}
        for film,score in stats['gpu'].items():
            provided = run['summary'] if film=='all' else run['films'][film]
            for key,value in score.items():
                if key in ('total_seconds','visual_correct','visual_total'):continue
                require(provided[key]==value,f'{model} {film} mismatch for {key}')
        stats['median_visual_speedup']=round(stats['cpu']['all']['median_visual_seconds']/stats['gpu']['all']['median_visual_seconds'],2)
        summary['models'][model]=stats
    subprocess.run(['node','--test','--test-isolation=none','--test-name-pattern=^(4B|9B) evidence reproduces','evaluation/evidence/replay.test.mjs'],
                   cwd=ROOT,env=dict(os.environ,EVIDENCE_RUNS=str(temp.resolve())),check=True)
    return summary,details


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report',type=Path)
    parser.add_argument('output_dir',type=Path)
    opts=parser.parse_args()
    opts.output_dir.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=opts.output_dir) as tmp:
        summary,details=compare(read(opts.report),Path(tmp))
    (opts.output_dir/'Unspoiled-GPU-comparison.json').write_text(json.dumps(summary,indent=2)+'\n')
    with (opts.output_dir/'Unspoiled-GPU-comparison.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(details[0]))
        writer.writeheader()
        writer.writerows(details)
    print(summary['gpu'])
    for model,row in summary['models'].items():
        print(model,row['gpu']['all'],row['changes'],row['median_visual_speedup'],row['peak_device_MiB'])
        for film in ('Charade','Tears of Steel'):
            print(film,row['gpu'][film]['correct'],'/ 8')


if __name__=='__main__':
    main()
