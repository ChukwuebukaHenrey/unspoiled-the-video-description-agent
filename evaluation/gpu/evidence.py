"""Notebook adapter for the existing CUDA runner. Requires the embedded inputs and sources."""
import json, os, statistics, subprocess, tarfile, time, urllib.request
from pathlib import Path


def node_runtime(work):
    for name in ('node', 'nodejs'):
        exe = shutil.which(name)
        if exe and subprocess.run([exe, '-e', 'process.exit(Number(process.versions.node.split(".")[0])>=22?0:1)']).returncode == 0:
            return exe
    # Only install to the temporary benchmark folder. Verify the binary archive first.
    release = 'node-v22.22.0-linux-x64'
    archive = fetch('https://nodejs.org/dist/v22.22.0/'+release+'.tar.xz', work/'node.tar.xz',
                    '9aa8e9d2298ab68c600bd6fb86a6c13bce11a4eca1ba9b39d79fa021755d7c37')
    node = work/'node'
    with tarfile.open(archive, 'r:xz') as bundle, node.open('wb') as out:
        with bundle.extractfile(release+'/bin/node') as src:
            shutil.copyfileobj(src, out)
    node.chmod(0o700)
    return str(node)


def score(rows):
    pairs = {}
    for row in rows:
        if row['expected'] in ('KEEP', 'REWRITE'):
            pairs.setdefault(row['scene'], []).append(row)
    pairs = [p for p in pairs.values() if len(p)==2 and {r['expected'] for r in p}=={'KEEP','REWRITE'}]
    return dict(decisions=len(rows), correct=sum(r['correct'] for r in rows),
        unsafe_keeps=sum(r['action']=='KEEP' and not r['correct'] for r in rows),
        false_alarms=sum(r['expected']=='KEEP' and not r['correct'] for r in rows),
        holds=sum(r['action']=='HOLD' for r in rows),
        incomplete=sum(r['reason']=='incomplete' for r in rows),
        pairs_correct=sum(all(r['correct'] for r in p) for p in pairs), pairs=len(pairs),
        median_seconds=round(statistics.median(r['seconds'] for r in rows),3),
        median_visual_seconds=round(statistics.median(r['seconds'] for r in rows if r['calls']),3),
        slowest_seconds=max(r['seconds'] for r in rows),
        calls=sum(len(r['calls']) for r in rows),
        missing_usage=sum(not c['usage'] for r in rows for c in r['calls']),
        reported_tokens=sum(c['usage']['total_tokens'] for r in rows for c in r['calls'] if c['usage']))


def probe(data, port, result, save, repeats=1, secondary=None):
    if repeats != 1:
        raise ValueError('Use one measured pass for this comparison')
    model = next(spec[2][0].removesuffix('.gguf') for spec in MODELS.values() if spec[0]==result['repo'])
    result['protocol'] = 'unspoiled-hybrid-16' if secondary else 'unspoiled-evidence-16'
    rows = result['trials'] = []
    args = [NODE, 'review.mjs', str(port), model]
    if secondary:
        other_port, other = secondary
        other_model = MODELS['9B'][2][0].removesuffix('.gguf')
        args.extend([str(other_port),other_model])
        other['reviewed'] = []
    with subprocess.Popen(args, cwd=WORK, text=True,
                          stdout=subprocess.PIPE) as proc:
        try:
            if secondary:
                warm = json.loads(proc.stdout.readline())
                if warm['id']!='warmup' or warm['modelName']!=other_model or warm['fingerprint']!=FINGERPRINTS['warmup']:
                    raise ValueError('Invalid secondary warmup')
                other['warmup']=warm
            for item in data['cases']:
                line = proc.stdout.readline()
                if not line:
                    raise RuntimeError('Agent stopped before finishing '+item['id'])
                row = json.loads(line)
                case = item['id']
                if row['id'] != case or row['fingerprint'] != FINGERPRINTS[case]:
                    raise ValueError('The input differs from the CPU benchmark at '+case)
                if case == 'warmup':
                    result['warmup'] = row
                else:
                    row.update(scene=item['scene'], expected=KEY[case], correct=row['action']==KEY[case])
                    rows.append(row)
                    if secondary and 'second_opinion' in row['steps']:
                        other['reviewed'].append(case)
                        print(f"{other_model:25} {case:7} second opinion",flush=True)
                save()
                print(f"{model:25} {case:7} {row['seconds']:6.2f}s  {row['action']:8} {row['reason']}",flush=True)
            if proc.wait(timeout=20) != 0:
                raise RuntimeError('Agent exited unsuccessfully')
        finally:
            if proc.poll() is None:
                proc.kill()
    if len(rows)!=16:
        raise RuntimeError('Incomplete results')
    result['summary'] = score(rows)
    result['films'] = {'Charade':score(rows[:8]), 'Tears of Steel':score(rows[8:])}
    save()


def run_evidence(models, hybrid=False):
    global WORK, NODE
    print('Selected device:',device('name,memory.total,driver_version'))
    with tempfile.TemporaryDirectory(prefix='unspoiled-agent-') as temp:
        WORK = Path(temp)
        NODE = node_runtime(WORK)
        for name, source in SOURCES.items():
            path = WORK/name
            path.parent.mkdir(exist_ok=True)
            path.write_text(source)
        (WORK/'inputs.json').write_text(json.dumps(DATA))
        return benchmark(models, 1, hybrid=True) if hybrid else benchmark(models, 1)
