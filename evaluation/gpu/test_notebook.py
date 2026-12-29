"""Replay archived responses through the generated notebook. Requires Node >=22, no GPU."""
from contextlib import redirect_stdout
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler, HTTPServer
import hashlib
import io
import json
import threading
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import sys
import runpy
from runner import device
from pathlib import Path
from build_evidence import build, frame_bytes, EVIDENCE, ROOT, read


def replay_document(hybrid=False):
    # The mock server replays stored model outputs. Only the retired subset
    # receives opaque test bytes. Never write this notebook or run it on a GPU.
    def frames(scene, index, holdout):
        if holdout:
            return frame_bytes(scene, index, holdout)
        return f'test-slot-{scene}-{index}'.encode()

    with patch('build_evidence.frame_bytes', frames):
        return build(hybrid=hybrid)


def use_test_fingerprints(ns):
    # Compute independent expected digests for the substituted test bytes.
    # All holdout images still use their original recorded SHA-256.
    windows = read(ROOT/'data/windows.json')
    for item in ns['DATA']['cases']:
        if item['id'].startswith('H'):
            continue
        scene = item['scene']
        start, end, _, _, reveal, _ = windows[scene]
        images = [dict(type='image_url', image_url={'url':'data:image/jpeg;base64,'+value})
                  for value in ns['DATA']['frames'][str(scene)]]
        gap = round(end-start, 3)
        inputs = [f'V{scene}', int(gap) if gap.is_integer() else gap, start, reveal, item['line'], item['seconds'], images]
        result = json.dumps(inputs, ensure_ascii=False, separators=(',', ':')).encode()
        ns['FINGERPRINTS'][item['id']] = hashlib.sha256(result).hexdigest()


class Replay(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        call = self.server.calls.pop(0)
        self.server.requests.append((body,call))
        payload = json.dumps(dict(usage=call['usage'],choices=[
            dict(finish_reason='stop',message=dict(content=call['output']))])).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


class TestNotebook(unittest.TestCase):
    def test_withdrawn_frames_stop_the_legacy_notebook(self):
        with self.assertRaisesRegex(RuntimeError, 'Charade frames withdrawn'):
            runpy.run_path(str(Path(__file__).with_name('build.py')))
        for hybrid in (True, False):
            with self.assertRaisesRegex(RuntimeError, 'Charade frames withdrawn'):
                build(hybrid=hybrid)

    def test_joint_notebook_routes_only_uncertain_cases_to_the_secondary(self):
        doc = replay_document(hybrid=True)
        ns = {}
        for cell in doc['cells']:
            src=''.join(cell['source'])
            if cell['cell_type']=='code' and src.startswith(('DATA =','"""GPU runner.', '"""Notebook adapter')):
                exec(src,ns)
        use_test_fingerprints(ns)
        self.assertNotIn('expected',json.dumps(ns['DATA']))
        self.assertNotIn('KAGGLE_API_TOKEN',json.dumps(doc))
        self.assertNotIn('SENTRY_DSN',json.dumps(doc))
        with ExitStack() as stack:
            servers={}
            for m in ['4B','9B']:
                server=servers[m]=stack.enter_context(HTTPServer(('127.0.0.1',0),Replay))
                thread=threading.Thread(target=server.serve_forever,daemon=True)
                thread.start()
                stack.callback(thread.join,2)
                stack.callback(server.shutdown)
                server.calls=read(EVIDENCE/f'runs/{m}-evidence.json')[0]['calls']
                server.requests=[]
            # Synthetic routing exercise, independent of the answer key.
            notes='FIRST: A person stands.\nLAST: The person waves.\nACTION: A hand rises.'
            def replies(m,outputs):
                servers[m].calls.extend(dict(output=x,usage=dict(prompt_tokens=5,completion_tokens=1,total_tokens=6)) for x in outputs)
            for n in range(14):
                replies('4B',['motion',notes,'NO' if n<2 else 'YES'])
                if n<2:
                    replies('4B',[notes,'NO','SEQUENCE'] if n==0 else [notes,'YES'])
            replies('9B',[notes,'YES','YES'])
            def replay(models,repeats,hybrid):
                self.assertTrue(hybrid)
                a,b=({ 'repo':ns['MODELS'][m][0]} for m in models)
                ns['probe'](ns['DATA'],servers['4B'].server_port,a,lambda:None,
                            secondary=(servers['9B'].server_port,b))
                self.assertEqual(len(a['trials']),16)
                self.assertEqual(b['reviewed'],['C2'])
                self.assertEqual(a['trials'][0]['action'],'REWRITE')
                self.assertEqual(a['trials'][1]['action'],'KEEP')
                for m,s in servers.items():
                    self.assertEqual(s.calls,[])
                    self.assertTrue(all(req['model']==ns['MODELS'][m][2][0][:-5] for req,_ in s.requests))
                self.assertEqual(len(servers['9B'].requests),len(b['warmup']['calls'])+3)
            ns['benchmark']=replay
            ns['device']=lambda fields:'local replay'
            with redirect_stdout(io.StringIO()):
                ns['run_evidence'](['4B','9B'],hybrid=True)

    def test_gpu_without_smi(self):
        cuda = SimpleNamespace(is_available=lambda:True, mem_get_info=lambda i:(4*2**30, 15*2**30),
                               get_device_name=lambda i:'simulated T4',device_count=lambda:0)
        torch = SimpleNamespace(cuda=cuda,version=SimpleNamespace(cuda='test'))
        with patch.dict(sys.modules,torch=torch), patch('runner.shutil.which',return_value=None):
            self.assertEqual(device('memory.used'),str(11*1024))
            self.assertIn('simulated T4',device('name,memory.total,driver_version'))
            cuda.is_available=lambda:False
            with redirect_stdout(io.StringIO()), self.assertRaisesRegex(RuntimeError,'no usable CUDA'):
                device('memory.used')

    def test_recordings(self):
        doc = json.loads(json.dumps(replay_document()))
        ns = {}
        for cell in doc['cells']:
            if cell['cell_type']=='code':
                source = ''.join(cell['source'])
                if source.startswith(('DATA =', '"""GPU runner.', '"""Notebook adapter')):
                    exec(source,ns)
        self.assertEqual(len(ns['DATA']['cases']),17)
        use_test_fingerprints(ns)
        self.assertNotIn('expected',json.dumps(ns['DATA']))
        self.assertNotIn('SENTRY_DSN',json.dumps(doc))
        self.assertNotIn('KAGGLE_API_TOKEN',json.dumps(doc))
        with HTTPServer(('127.0.0.1',0),Replay) as server:
            worker = threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            def replay(models, repeats):
                self.assertEqual(repeats,1)
                results = {}
                for model in models:
                    saved = read(EVIDENCE/f'runs/{model}-evidence.json')
                    server.calls = [c for r in saved for c in r['calls']]
                    server.requests = []
                    result = results[model] = dict(repo=ns['MODELS'][model][0])
                    ns['probe'](ns['DATA'],server.server_port,result,lambda:None)
                    self.assertFalse(server.calls)
                    for body,call in server.requests:
                        content = body['messages'][0]['content']
                        self.assertEqual(body['model'],saved[0]['modelName'])
                        self.assertEqual(len(content),4 if call['stage'] in ('motion','detail') else 1)
                    for r, old in zip([result['warmup']]+result['trials'],saved,strict=True):
                        self.assertEqual(r['fingerprint'], ns['FINGERPRINTS'][old['id']])
                        for field in ('id','steps','action','reason','inspections'):
                            self.assertEqual(r[field],old[field])
                        self.assertEqual([c['stage'] for c in r['calls']],[c['stage'] for c in old['calls']])
                    summary = result['summary']
                    self.assertEqual((summary['correct'],summary['unsafe_keeps'],summary['false_alarms']),(12,0,4))
                    self.assertEqual(summary['reported_tokens'],{'4B':6871,'9B':7088}[model])
                    self.assertEqual(summary['pairs_correct'],{'4B':2,'9B':3}[model])
                return dict(results=results)
            ns['benchmark'] = replay
            ns['device'] = lambda fields:'local replay'
            try:
                with redirect_stdout(io.StringIO()):
                    ns['run_evidence'](['4B','9B'])
            finally:
                server.shutdown()
                worker.join(2)


if __name__=='__main__':
    unittest.main()
