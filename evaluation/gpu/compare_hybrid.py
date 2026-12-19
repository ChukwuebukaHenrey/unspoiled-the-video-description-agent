"""Verify a combined Kaggle run against the previous two single-model GPU runs."""
import argparse
import csv
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from build_evidence import build
from compare_gpu import answer_key, compare, require, read, summarize, ROOT
from runner import MODELS
from hybrid_report import render


def verify(raw, previous, tmp):
    ns={}
    # Reconstruct only the frozen input bundle from local sources.
    exec(''.join(build(hybrid=True)['cells'][3]['source']),ns)
    cases=answer_key()
    old,_=compare(previous,tmp)
    require(raw['runtime']==previous['runtime'] and raw['repeats']==1 and raw['gpu'],'Runtime mismatch')
    results=raw['results']
    require(set(results)==set(MODELS),'Unexpected model set')
    names={}
    for k,(repo,revision,weights,_) in MODELS.items():
        model=results[k]
        names[k]=weights[0].removesuffix('.gguf')
        require('error' not in model and (repo,revision)==(model['repo'],model['revision']),k+' weights')
        require(model['peak_device_MiB']>=model['loaded_gpu_MiB']>=model['initial_gpu_MiB']+1024 and
                model['gpu_samples']>=2,k+' GPU unverified')
        require(model['warmup']['modelName']==names[k] and model['warmup']['calls'],k+' warm-up')
    primary,secondary=results['4B'],results['9B']
    require(primary['protocol']=='unspoiled-hybrid-16','Protocol mismatch')
    rows=primary['trials']
    require([r['id'] for r in rows]==list(cases),'Unexpected case order')
    referrals=[]
    table=[]
    for i,r in enumerate(rows):
        case=r['id']
        film,scene,line,duration,expected=cases[case]
        require(r['scene']==scene and r['fingerprint']==ns['FINGERPRINTS'][case],case+' fingerprint')
        require(r['expected']==expected and r['correct']==(r['action']==expected),case+' score')
        require(bool(r['calls'])==(expected in ('REWRITE','KEEP')),case+' unexpected policy routing')
        require(all(c['usage'] and c['output'] and c['ms']>=0 for c in r['calls']),case+' incomplete call')
        require(r['seconds']>=0 and sum(c['ms'] for c in r['calls'])<=r['seconds']*1000+len(r['calls'])+1,case+' invalid timing')
        reviewed='second_opinion' in r['steps']
        count=sum(c['modelName']==names['9B'] for c in r['calls'])
        require(reviewed==bool(count),case+' secondary routing')
        if reviewed:
            referrals.append(case)
        old4,old9=(previous['results'][m]['trials'][i] for m in ('4B','9B'))
        require(old4['fingerprint']==old9['fingerprint']==r['fingerprint'],case+' baseline drift')
        table.append(dict(id=case,film=film,scene=scene,draft=line,spoken_seconds=duration,expected=expected,
            previous_4B=old4['action'],previous_9B=old9['action'],hybrid=r['action'],correct=r['correct'],
            reason=r['reason'],referred=reviewed,steps=' > '.join(r['steps']),seconds=r['seconds'],
            calls_4B=len(r['calls'])-count,calls_9B=count,tokens=sum(c['usage']['total_tokens'] for c in r['calls'])))
    require(secondary['reviewed']==referrals,'Referral mismatch')
    replay=tmp/'replay.json'
    subprocess.run(['node','evaluation/gpu/replay-hybrid.mjs',replay],cwd=ROOT,check=True,
        input=json.dumps(dict(report=results,inputs=ns['DATA'],names=names)),text=True)
    subprocess.run(['node','audit.mjs',replay],cwd=ROOT,check=True)
    groups=[('all',rows),('Charade',rows[:8]),('Tears of Steel',rows[8:])]
    scores={}
    for film,group in groups:
        stats=scores[film]=summarize(group)
        recorded=primary['summary'] if film=='all' else primary['films'][film]
        for k,v in stats.items():
            if k not in ('visual_correct','visual_total','total_seconds'):
                require(recorded[k]==v,film+' '+k)
        require(recorded['incomplete']==sum(x['reason']=='incomplete' for x in group),film+' incomplete')
    summary=dict(gpu=raw['gpu'],runtime=raw['runtime'],referrals=referrals,
                 wide=[r['id'] for r in rows if 'wide' in r['steps']],
                 combined_peak_MiB=max(s['peak_device_MiB'] for s in results.values()),
                 previous={m:old['models'][m]['gpu'] for m in MODELS},hybrid=scores)
    for m in MODELS:
        summary[m+'_calls']=sum(row['calls_'+m] for row in table)
        summary[m+'_changes']=[r['id'] for r in table if r['hybrid']!=r['previous_'+m]]
    return summary,table


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report',type=Path)
    parser.add_argument('previous',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--refresh-demo',action='store_true')
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    raw=read(args.report)
    with TemporaryDirectory(dir=args.output) as directory:
        summary,table=verify(raw,read(args.previous),Path(directory).resolve())
    (args.output/'Unspoiled-Hybrid-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    with (args.output/'Unspoiled-Hybrid-comparison.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(table[0]))
        writer.writeheader()
        writer.writerows(table)
    (args.output/'Unspoiled-Hybrid-review.html').write_text(render(summary,table,raw))
    if args.refresh_demo:
        (ROOT/'public/hybrid.html').write_text(render(summary,table,raw,offline=False))
    print(summary['gpu'],summary['hybrid']['all'],summary['referrals'])
