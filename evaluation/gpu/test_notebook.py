"""Replay archived responses through the generated notebook. Requires Node >=22, no GPU."""
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, HTTPServer
import io
import json
import threading
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import sys
from runner import device
from pathlib import Path
from build_evidence import build, EVIDENCE, read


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
        doc = json.loads(json.dumps(build()))
        ns = {}
        for cell in doc['cells']:
            if cell['cell_type']=='code':
                source = ''.join(cell['source'])
                if source.startswith(('DATA =', '"""GPU runner.', '"""Notebook adapter')):
                    exec(source,ns)
        self.assertEqual(len(ns['DATA']['cases']),17)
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
                        for field in ('id','steps','fingerprint','action','reason','inspections'):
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
