"""Run from the repository root with the original GGUFs. Never send test labels to Node."""
from pathlib import Path
import argparse,subprocess,os,sys,time,json,urllib.request,hashlib
from probe import CASES
from runner import MODELS
p=argparse.ArgumentParser()
p.add_argument('variant',choices=MODELS)
p.add_argument('server')
p.add_argument('weights')
p.add_argument('encoder')
p.add_argument('output',type=Path)
p.add_argument('--protocol',choices=['original','evidence'],help='Use the extended two-film test. The original protocol runs only the new holdout.')
p.add_argument('--hosted',action='store_true',help='load the project Sentry DSN')
opt=p.parse_args()
if opt.output.exists(): p.error('Use a new output name')
opt.output.parent.mkdir(parents=True,exist_ok=True)
for file,(_,digest) in zip((opt.weights,opt.encoder),MODELS[opt.variant][2:]):
    with open(file,'rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=digest: raise ValueError('Wrong model or vision encoder')
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
port='18742'
with opt.output.with_suffix('.server.log').open('w') as log:
    proc=subprocess.Popen([opt.server,'-m',opt.weights,'--mmproj',opt.encoder,'--host','127.0.0.1','--port',port,
      '-ngl','0','-c','4096','-np','1','-t','4','--reasoning','off','--no-cache-prompt',
      '--image-min-tokens','48','--image-max-tokens','96'],stdout=log,stderr=log)
    try:
        for _ in range(420):
            if proc.poll() is not None:raise RuntimeError('llama-server startup failed')
            try:
                with opener.open('http://127.0.0.1:'+port+'/health',timeout=2) as resp:
                    if json.load(resp).get('status')=='ok':break
            except OSError:time.sleep(.5)
        else:raise TimeoutError('Model did not load')
        rows=[[0,'A man is outside.',1]]+[list(case[:3]) for case in CASES]
        args=['node']+(['--env-file=.env.sentry'] if opt.hosted else [])
        script='evaluation/evidence/bench.mjs' if opt.protocol else 'evaluation/gpu/agent-run.mjs'
        args+=[script,MODELS[opt.variant][2][0][:-5],str(opt.output)]
        if opt.protocol: args.append(opt.protocol)
        subprocess.run(args,input=json.dumps(rows),text=True,check=True,env={k:v for k,v in os.environ.items() if k!='SENTRY_DSN'})
    finally:
        proc.terminate()
        try:proc.wait(timeout=20)
        except subprocess.TimeoutExpired:proc.kill();proc.wait()
