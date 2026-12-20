"""Offline tests of the generated notebook. No remote service or GPU needed."""
import base64
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch, Mock
import zlib

if __package__:
    from .build import build, read_input, ROOT, SOURCES
else:
    from build import build, read_input, ROOT, SOURCES


def notebook(*folders):
    doc = json.loads(json.dumps(build(*folders)))
    ns = {}
    for cell in doc['cells'][1:-1]:
        exec(''.join(cell['source']), ns)
    return ns, ''.join(doc['cells'][-1]['source'])


def sample(folder, video=None):
    folder.mkdir()
    (folder / 'source.json').write_text(json.dumps(dict(
        duration=2, speech=[], cuts=[], name='', reveal=61, private='extra-field')))
    (folder / 'input.json').write_text('operator-only')
    (folder / '.env.sentry').write_text('not-for-upload')
    if video is None:
        (folder / 'film.mp4').write_bytes(b'only-for-packing-tests')
    else:
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
                        f'color=c={video}:s=320x180:r=24:d=2', '-c:v', 'libx264',
                        '-threads', '1', str(folder / 'film.mp4')], check=True)
    return folder


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.input = sample(self.root / 'normalized')
        self.ns, _ = notebook(self.input)

    def test_exact_sources_and_only_selected_clip_metadata(self):
        ns = self.ns
        files = json.loads(zlib.decompress(base64.b64decode(ns['APP'])))
        self.assertEqual(set(files), {*SOURCES, 'input/0/source.json'})
        for name in SOURCES:
            self.assertEqual(files[name], (ROOT / name).read_text())
        for forbidden in ['extra-field', 'operator-only', 'not-for-upload', 'KAGGLE_API_TOKEN',
                          'SENTRY_DSN', 'story-render.mjs', 'natural.py']:
            self.assertNotIn(forbidden, json.dumps(files))
        self.assertEqual(ns['PORTS'], {'4B': 18821, '9B': 18742})
        with self.assertRaisesRegex(ValueError, 'Damaged clip'):
            ns['unpack'](self.root / 'tmp', ns['APP'], [('bad', 'QQ==')])

    def test_detached_metadata_stripped_and_only_one_verified_mount_loaded(self):
        second = sample(self.root / 'second')
        (second / 'film.mp4').write_bytes(b'second-clip')
        doc = json.loads(json.dumps(build(self.input, second, detached=True)))
        payload = doc['metadata'].pop('unspoiled')
        raw = payload['data'].encode()
        digest = hashlib.sha256(raw).hexdigest()
        self.assertEqual(payload['sha256'], digest)
        self.assertEqual(payload['filename'], f'unspoiled-{digest}.json')
        self.assertNotIn(base64.b64encode(b'second-clip').decode(), json.dumps(doc))
        ns = {}
        for cell in doc['cells'][1:-1]:
            exec(''.join(cell['source']), ns)
        self.assertNotIn('FILMS', ns)
        mount = self.root / 'input'
        dataset = mount / 'datasets' / 'owner' / 'private'
        dataset.mkdir(parents=True)
        (mount / 'unrelated.json').write_bytes(raw)
        source = dataset / payload['filename']
        read = ns['read_films']
        with self.assertRaisesRegex(ValueError, 'exactly one'):
            read(digest, len(raw), mount)
        source.write_bytes(raw + b'\n')
        with self.assertRaisesRegex(ValueError, 'size'):
            read(digest, len(raw), mount)
        source.write_bytes(raw[:-1] + b'x')
        with self.assertRaisesRegex(ValueError, 'checksum'):
            read(digest, len(raw), mount)
        source.write_bytes(raw)
        app = self.root / 'app'
        ns['read_films'] = lambda key, size: read(key, size, mount)
        ns['run_story'] = lambda packed, films: ns['unpack'](app, packed, films)
        exec(''.join(doc['cells'][-1]['source']), ns)
        for i, folder in enumerate([self.input, second]):
            self.assertEqual((app / f'input/{i}/film.mp4').read_bytes(), (folder / 'film.mp4').read_bytes())
        (mount / payload['filename']).write_bytes(raw)
        with self.assertRaisesRegex(ValueError, 'exactly one'):
            read(digest, len(raw), mount)

    def test_symlinked_or_invalid_input_is_rejected(self):
        film = self.input / 'film.mp4'
        film.unlink()
        film.symlink_to(self.input / '.env.sentry')
        with self.assertRaises(ValueError):
            read_input(self.input)
        invalid = sample(self.root / 'invalid')
        source = invalid / 'source.json'
        source.write_text(json.dumps(dict(json.loads(source.read_text()), cuts=['unrelated text'])))
        with self.assertRaises(ValueError):
            read_input(invalid)

    def test_policy_digest_matches_the_original_node_utf8_bytes(self):
        source = self.input / 'source.json'
        raw = subprocess.check_output(['node', '-e', """
process.stdout.write(JSON.stringify({duration:2,speech:[],cuts:[1.25],name:'Élodie O’Neil',reveal:61}))
"""])
        source.write_bytes(raw)
        ns, _ = notebook(self.input)
        path = self.root / 'staged'
        ns['unpack'](path, ns['APP'], ns['FILMS'])
        self.assertEqual(raw, (path / 'input/0/source.json').read_bytes())
        source.write_bytes(raw[:-1] + b',"name":""}')
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            read_input(self.input)

    def test_offload_requires_memory_increase_for_each_server(self):
        check = self.ns['offload']
        layers = check(3510, 10020, 'load_tensors: offloaded 33/33 layers to GPU')
        self.assertEqual(layers['offloaded_layers'], 33)
        self.assertEqual(layers['load_delta_MiB'], 6510)
        with self.assertRaisesRegex(RuntimeError, 'offload'):
            check(3510, 3590, '')
        with self.assertRaisesRegex(RuntimeError, 'offload'):
            check(3510, 10020, 'offloaded 0/33 layers to GPU')

    def test_broken_model_terminates_and_never_runs_the_agent(self):
        ns = self.ns
        proc = Mock()
        proc.wait.side_effect = [subprocess.TimeoutExpired('llama-server', 10), 0]
        ns['fetch'] = lambda url, target, digest: target
        ns['wait_ready'] = Mock(side_effect=RuntimeError('load failed'))
        ns['device'] = lambda fields: '128'
        with patch.object(ns['socket'], 'socket'), patch.object(subprocess, 'Popen', return_value=proc):
            with self.assertRaisesRegex(RuntimeError, 'load failed'):
                weights = ns['download_model']('4B', self.root)
                with ns['story_model']('4B', self.root, 'llama-server', {}, {}, weights):
                    self.fail('Unhealthy server')
        proc.terminate.assert_called_once()
        proc.kill.assert_called_once()

    def test_downloads_overlap_but_gpu_loads_are_serial_and_verified(self):
        ns = self.ns
        # Each download must start before either can finish. Hold the
        # secondary projector until the primary has started loading.
        both_started = threading.Barrier(2, timeout=3)
        initializing = threading.Event()
        checked = set()
        starts = []
        stats = {'models': {}}
        memory = 0

        def fetch(url, target, digest):
            key = target.parent.name
            repo, rev, *files = ns['MODELS'][key]
            self.assertEqual(url, f'https://huggingface.co/{repo}/resolve/{rev}/{target.name}')
            self.assertIn((target.name, digest), files)
            if target.name == files[0][0]:
                both_started.wait()
            elif key == '9B':
                self.assertTrue(initializing.wait(3))
            checked.add((key, target.name))
            return target

        def ready(proc, port):
            nonlocal memory
            key = {18821: '4B', 18742: '9B'}[port]
            starts.append(key)
            for name, digest in ns['MODELS'][key][2:]:
                self.assertIn((key, name), checked)
            if key == '4B':
                initializing.set()
                memory = 3669
            else:
                self.assertEqual(stats['models']['4B']['loaded_gpu_MiB'], 3669)
                memory = 9821

        ns.update(fetch=fetch, wait_ready=ready, device=lambda fields: str(memory))
        with patch.object(ns['socket'], 'socket'), patch.object(subprocess, 'Popen') as start:
            start.return_value.poll.return_value = None
            with ns['story_models'](self.root, 'llama-server', {}, stats):
                self.assertEqual(starts, ['4B', '9B'])
                self.assertEqual(stats['models']['9B']['load_delta_MiB'], 6152)
                self.assertGreaterEqual(stats['model_setup_seconds'], stats['secondary_wait_seconds'])
            self.assertEqual(start.return_value.terminate.call_count, 2)

    def test_bad_secondary_checksum_stops_primary_and_prevents_analysis(self):
        ns = self.ns
        primary_started = threading.Event()
        primary_stopped = threading.Event()

        def fetch(url, target, digest):
            if target.parent.name == '9B':
                self.assertTrue(primary_started.wait(3))
                raise ValueError('Checksum failed')
            return target

        @contextmanager
        def primary(key, *args):
            self.assertEqual(key, '4B')
            primary_started.set()
            try:
                yield
            finally:
                primary_stopped.set()

        ns.update(fetch=fetch, story_model=primary)
        with self.assertRaisesRegex(ValueError, 'Checksum failed'):
            with ns['story_models'](self.root, 'llama-server', {}, {'models': {}}):
                self.fail('Unverified secondary must block the job')
        self.assertTrue(primary_stopped.is_set())

    def test_first_call_uses_earliest_span_and_does_not_impute_missing_calls(self):
        models = {'4B': {}, '9B': {}}
        attrs = {'sentry.op': {'value': 'gen_ai.chat'}, 'story.role': {'value': 'primary'}}
        jobs = [{'spans': [dict(attributes=attrs, start_timestamp=120, end_timestamp=121),
                           dict(attributes=attrs, start_timestamp=1, end_timestamp=112.96)]}]
        self.ns['record_first_calls'](jobs, models)
        self.assertEqual(models['4B']['first_call_seconds'], 111.96)
        self.assertNotIn('first_call_seconds', models['9B'])

    def test_rejects_media_and_injected_gpu_metadata(self):
        file = self.root / 'result.json'
        for payload in [{'url': 'data:image/jpeg;base64,AA=='}, {'blob': 'A' * 3000},
                        {'accelerator': {'gpu': 'forged'}}]:
            file.write_text(json.dumps(payload))
            with self.assertRaises(ValueError):
                self.ns['read_report'](file)

    def test_cuda_failure_stops_before_any_download(self):
        ns = self.ns
        ns['device'] = Mock(side_effect=RuntimeError('No CUDA'))
        ns['fetch'] = Mock()
        with self.assertRaisesRegex(RuntimeError, 'No CUDA'):
            ns['run_story'](ns['APP'], ns['FILMS'])
        ns['fetch'].assert_not_called()

    def test_node_install_uses_lockfile_and_an_isolated_environment(self):
        ns = self.ns
        (self.root / ns['NODE'] / 'bin').mkdir(parents=True)
        ns['fetch'] = Mock(return_value=self.root / 'node.tar.xz')
        ns['extract'] = Mock()
        with patch.dict(os.environ, {'SENTRY_DSN': 'test', 'KAGGLE_API_TOKEN': 'test'}), \
                patch.object(subprocess, 'run') as run:
            env = ns['setup_node'](self.root)
        self.assertEqual(set(env), {'PATH', 'HOME', 'TMPDIR', 'LANG'})
        self.assertEqual(run.call_args.args[0][:3], ['npm', 'ci', '--ignore-scripts'])
        self.assertEqual(run.call_args.kwargs['env'], env)
        self.assertEqual(ns['fetch'].call_args.args[2], ns['NODE_SHA'])

    def test_two_clips_real_decode_and_sdk_with_simulated_models(self):
        # Install the existing project dependencies only in this local test.
        # The actual notebook checks npm ci, Node 24 and Kaggle's interpreter.
        folders = [sample(self.root / color, color) for color in ('red', 'blue')]
        ns, launch = notebook(*folders)
        output = self.root / 'output'
        output.mkdir()
        paths = []

        def local_node(work):
            paths.append(work)
            (work / 'node_modules').symlink_to(ROOT / 'node_modules')
            if (ROOT / '.deps').is_dir():
                (work / '.deps').symlink_to(ROOT / '.deps')
            (work / 'mock.mjs').write_text(r"""
globalThis.fetch = async (url, options) => {
  const {model, messages} = JSON.parse(options.body)
  const prompt = messages[0].content[0].text
  const port = model === 'Qwen3-VL-4B-Instruct-Q4_K_M' ? 18821 : 18742
  if (url !== 'http://127.0.0.1:' + port + '/v1/chat/completions') process.exit(2)
  let content = 'QUIET'
  if (prompt.startsWith('Three consecutive')) {
    const photos = messages[0].content.filter(item => item.type === 'image_url')
    if (photos.length !== 3 || !photos[0].image_url.url.startsWith('data:image/jpeg;base64,')) process.exit(3)
    content = 'FIRST: A person stands.\nLAST: A person waves.\nACTION: A person waves.'
  } else if (prompt.startsWith('You direct audio')) content = 'MAIN: A person waves.'
  else if (prompt.startsWith('Do these frame notes')) content = 'YES'
  else if (prompt.startsWith('Check an audio description')) content = 'KEEP'
  return Response.json({choices: [{finish_reason: 'stop', message: {content}}],
    usage: {prompt_tokens: 6, completion_tokens: 3, total_tokens: 9}})
}
""")
            return dict(PATH=os.environ['PATH'], HOME=str(work), TMPDIR=str(work), LANG='C.UTF-8',
                        NODE_OPTIONS='--import=' + str(work / 'mock.mjs'))

        @contextmanager
        def fake_model(key, work, server, env, stats, verified):
            stats[key] = {'simulated': True}
            yield
            stats[key]['closed'] = True

        ns.update(device=lambda fields: 'simulated', setup_node=local_node,
                  setup_cuda=lambda work: (None, {}), story_model=fake_model,
                  download_model=lambda key, work: None)
        with patch.object(Path, 'cwd', return_value=output), patch.object(shutil, 'disk_usage') as disk:
            disk.return_value.free = 15 * 1024**3
            exec(launch, ns)
        self.assertFalse(paths[0].exists())
        self.assertEqual([p.name for p in output.iterdir()], ['unspoiled-results.json'])
        report = json.loads((output / ns['REPORT']).read_bytes())
        self.assertEqual(report['protocol'], 'unspoiled-story-1')
        self.assertEqual([j['index'] for j in report['jobs']], [0, 1])
        self.assertEqual(len({j['run'] for j in report['jobs']}), 2)
        for folder, job in zip(folders, report['jobs']):
            self.assertEqual(job['digest'], hashlib.sha256((folder / 'film.mp4').read_bytes()).hexdigest())
            self.assertEqual(job['survey']['frames'], 48)
            self.assertEqual(len(job['traces']), 6)
            self.assertEqual(set(job['traces']), {s['trace_id'] for s in job['spans']})
            self.assertIn('Qwen3.5-9B-Q4_K_M', json.dumps(job['spans']))
        subprocess.run(['node', '--input-type=module', '-e', """
import fs from 'node:fs'
import {validateSpans} from './evaluation/accelerator/telemetry.mjs'
for (const job of JSON.parse(fs.readFileSync(0)).jobs) {
  validateSpans(job.spans, job.traces, job.run)
}
"""], cwd=ROOT, input=json.dumps(report), text=True, check=True)
        stats = report['accelerator']
        self.assertEqual(set(stats['models']), {'4B', '9B'})
        self.assertTrue(all(s['closed'] for s in stats['models'].values()))
        self.assertTrue(all('first_call_seconds' in s for s in stats['models'].values()))
        self.assertAlmostEqual(stats['setup_seconds'] + stats['job_seconds'] + stats['cleanup_seconds'],
                               stats['total_seconds'], delta=.003)
        self.assertGreaterEqual(stats['total_seconds'], stats['job_seconds'])


if __name__ == '__main__':
    unittest.main()
