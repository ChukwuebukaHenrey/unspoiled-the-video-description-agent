"""Offline checks for the two-film notebook. Never allocate GPU time."""
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import shutil
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import colab_gpu as c


class Colab(unittest.TestCase):
    def test_empty_or_corrupt(self):
        with self.assertRaises(ValueError):
            c.unpack({'cells': []})
        with self.assertRaises(ValueError):
            c.unpack({'cells': [{'outputs': [{'data': {'text/html': '<code>UNSPOILED1:full:'+'a'*64+':48000:AAAA</code>'}}]}]})

    def test_runner_and_collection(self):
        # Fixture-free CI still exercises all windows with synthetic JPEG stand-ins.
        inputs = c.INPUTS.copy()
        samples = {}
        for name, (count, _) in inputs.items():
            data = json.dumps([dict(start=i*8, end=min(i*8+8,5291.84),
                                    frames=[dict(at=i*8+d, image=f'dummy-{i}-{d}')
                                            for d in (0,2,4) if i*8+d < 5291.84])
                               for i in range(count)]).encode()
            inputs[name] = (count, hashlib.sha256(data).hexdigest())
            samples[name] = data
        with patch.object(c,'INPUTS',inputs), patch.object(c,'fixture',side_effect=samples.get):
            self.exercise(c.book())

    def exercise(self, notebook):
        namespace = {}
        for cell in notebook['cells'][1:-1]:
            exec(''.join(cell['source']), namespace)
        final = notebook['cells'][-1]
        command = ''.join(final['source'])
        namespace['device'] = lambda _: 'CPU'
        with self.assertRaisesRegex(RuntimeError,'T4'):
            exec(command, namespace)
        namespace['device'] = lambda _: 'Tesla T4, test'
        namespace['fetch'] = lambda *_: None
        def setup(_, work):
            link = work / namespace['NODE'] / 'bin/node'
            link.parent.mkdir(parents=True)
            link.symlink_to(shutil.which('node'))
        namespace['extract'] = setup
        namespace['setup_cuda'] = lambda _: (None, None)
        @contextmanager
        def simulated(work, server, env, stats):
            for key in ('4B','9B'):
                stats['models'][key] = dict(load_delta_MiB=2048)
            yield
        namespace['story_models'] = simulated
        namespace['shutil'] = SimpleNamespace(disk_usage=lambda _: SimpleNamespace(free=30*1024**3))
        # Keep the full Node evaluation runner. Replace inference alone.
        entry = 'evaluation/progressive/kaggle.mjs'
        namespace['APP'][entry] = """
globalThis.fetch=async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"decision":"quiet"}'}}],
 usage:{prompt_tokens:303,completion_tokens:6}})
""" + namespace['APP'][entry]
        def display(obj):
            final['outputs'].append({'data':{'text/html':obj.data}})
        import contextlib, io
        with patch('IPython.display.display',display), contextlib.redirect_stdout(io.StringIO()):
            exec(command, namespace)
        reports = c.unpack(notebook)
        self.assertEqual(set(reports), set(c.INPUTS))
        for i, name in enumerate(c.INPUTS):
            data = json.loads(reports[name])
            self.assertEqual(data['accelerator']['warm_start'], bool(i))
            self.assertEqual(len(data['jobs'][0]['windows']), c.INPUTS[name][0])
            self.assertNotIn(b'dummy-', reports[name])
        final['outputs'] = [out for out in final['outputs'] if 'UNSPOILED1:full:' in out['data']['text/html']]
        self.assertEqual(set(c.unpack(notebook)), {'full'})
        final['outputs'] *= 2
        with self.assertRaises(ValueError):
            c.unpack(notebook)
