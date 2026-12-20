"""Offline tests of the owner-only GitHub Actions bridge. Every gh command is intercepted."""
from contextlib import redirect_stderr, redirect_stdout
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

if __package__:
    from . import bridge, receive
else:
    import bridge, receive


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.book = self.folder / 'run.ipynb'
        self.book.write_text(json.dumps({'cells': [{'source': ['sample']}]}))
        self.data, self.identity = bridge.notebook(self.folder)
        self.state = self.folder / 'dispatch.json'
        self.output = self.folder / bridge.REPORT
        self.repo = dict(full_name=bridge.REPO, private=True, default_branch='main')
        self.operations = []
        self.result = dict(protocol='unspoiled-story-1', jobs=[{}], accelerator={'gpu': 'Tesla T4'})
        self.out, self.err = io.StringIO(), io.StringIO()
        self.enterContext(redirect_stderr(self.err))
        self.enterContext(redirect_stdout(self.out))
        self.enterContext(patch.dict(os.environ, GH_TOKEN='private', SENTRY_DSN='never', KAGGLE_API_TOKEN='never'))
        self.enterContext(patch.object(bridge.subprocess, 'run', side_effect=self.intercept))
        self.now = 0
        self.enterContext(patch.object(bridge.time, 'monotonic', side_effect=lambda: self.now))
        self.enterContext(patch.object(bridge.time, 'sleep', side_effect=self.tick))
        self.logs = [b'Contact Kaggle\tKaggle status COMPLETE']
        self.submitted = b'Submitted to Kaggle privately. Maximum run time is one hour.'
        self.conclusion = 'success'
        self.blob = self.identity['blob']
        self.uploads, self.rows = [], []
        self.artifacts = None
        self.receipt = self.folder / bridge.RECEIPT
        self.archive = self.folder / 'unspoiled-gpu.zip'

    def tick(self, secs):
        self.now += secs

    def intercept(self, cmd, **kw):
        self.assertEqual(cmd[0], 'gh')
        self.assertTrue(kw['capture_output'])
        self.assertTrue(kw['check'])
        self.assertNotIn('SENTRY_DSN', kw['env'])
        self.assertNotIn('KAGGLE_API_TOKEN', kw['env'])
        self.assertNotIn('private', cmd)
        self.assertEqual(kw['env']['GH_HOST'], 'github.com')
        args = cmd[1:]
        if args[0] != 'api':
            self.assertEqual(args[-2:], ['-R', bridge.REPO])
            args = args[:-2]
        if args == ['api', 'repos/' + bridge.REPO]:
            answer = self.repo
        elif args == ['api', f'repos/{bridge.REPO}/actions/runs/{len(self.rows)-1}/artifacts']:
            self.assertEqual(kw['input'], b'')
            if self.artifacts == 'temporary':
                raise subprocess.CalledProcessError(1, cmd, stderr=b'HTTP 502')
            answer = self.artifacts
        elif args == ['api', 'repos/' + bridge.REPO + '/git/blobs', '-X', 'POST', '--input', '-']:
            payload = json.loads(kw['input'])
            self.assertEqual(payload['encoding'], 'base64')
            self.uploads.append(base64.b64decode(payload['content'], validate=True))
            answer = dict(sha=self.blob)
        elif args[:2] == ['workflow', 'run']:
            self.assertEqual(args[2:5], ['story.yml', '--ref', 'main'])
            fields = dict(value.split('=', 1) for value in args[6::2])
            op = fields['operation']
            self.assertEqual(fields['digest'], self.identity['digest'])
            if op == 'collect':
                self.assertNotIn('blob', fields)
            else:
                self.assertEqual(fields['blob'], self.blob)
            self.assertTrue(self.state.is_file())
            self.operations.append((op, self.now))
            self.rows.append(dict(displayTitle=f"Story {op} {fields['digest']}", databaseId=len(self.rows)+1,
                                  status='completed', conclusion=self.conclusion))
            # Another job can be newer. It must never determine our result.
            self.rows.append(dict(displayTitle='Story collect ' + 'f'*64, databaseId=len(self.rows)+1,
                                  status='completed', conclusion='success'))
            answer = b''
        elif args[:2] == ['run', 'list']:
            self.assertEqual(args[2:6], ['--workflow', 'story.yml', '--branch', 'main'])
            answer = self.rows
        elif args[:2] == ['run', 'view']:
            self.assertEqual(args[2:], [str(len(self.rows)-1), '--log'])
            answer = self.logs.pop(0) if self.operations[-1][0] == 'collect' else self.submitted
        elif args[:2] == ['run', 'download']:
            self.assertEqual(args[2:6], [str(len(self.rows)-1), '-n', 'unspoiled-gpu', '--dir'])
            self.assertEqual(self.operations[-1][0], 'collect')
            if self.artifacts is not None:
                raise subprocess.CalledProcessError(1, cmd, stderr=b'HTTP 503 at private-url')
            (Path(args[-1]) / bridge.REPORT).write_text(json.dumps(self.result))
            answer = b''
        else:
            self.fail('Unexpected command')
        if not isinstance(answer, bytes):
            answer = json.dumps(answer).encode()
        return subprocess.CompletedProcess(cmd, 0, stdout=answer)

    def cli(self, *args):
        with patch.object(bridge.sys, 'argv', ['bridge.py', str(self.folder), *args]):
            return bridge.main()

    def prepare_archive(self, members):
        with zipfile.ZipFile(self.archive, 'w', zipfile.ZIP_DEFLATED) as z:
            for name, data in members:
                z.writestr(name, data)
        raw = self.archive.read_bytes()
        return dict(run=1, artifact=20, digest='sha256:' + hashlib.sha256(raw).hexdigest(), size=len(raw))

    def receive(self):
        with patch.object(bridge.sys, 'argv', ['receive.py', str(self.folder), str(self.archive)]):
            return receive.main()

    def test_blocked_download_creates_only_read_only_receipt_then_accepts_original_zip(self):
        self.state.write_text(json.dumps(self.identity))
        expected = self.prepare_archive([(bridge.REPORT, json.dumps(self.result))])
        item = dict(id=20, workflow_run={'id': 1}, expired=False, name='unspoiled-gpu',
                    digest=expected['digest'], size_in_bytes=expected['size'], url='private-url')
        self.artifacts = dict(total_count=3, artifacts=[item, dict(item, expired=True), dict(item, name='other')])
        self.assertEqual(self.cli('collect', '--wait'), 3, self.err.getvalue())
        self.assertEqual(self.operations, [('collect', 0)])
        self.assertFalse(self.uploads or self.output.exists())
        self.assertEqual(self.receipt.stat().st_mode & 0o777, 0o600)
        self.assertEqual(json.loads(self.receipt.read_bytes()), expected)
        self.assertIn('Private artifact download required.', self.out.getvalue())
        self.assertNotIn('private-url', self.out.getvalue() + self.err.getvalue())
        with patch.object(bridge.subprocess, 'run') as external:
            self.assertEqual(self.receive(), 0, self.err.getvalue())
            self.assertEqual(json.loads(self.output.read_bytes()), self.result)
            self.assertEqual(self.output.stat().st_mode & 0o777, 0o600)
            self.output.write_bytes(b'protected')
            self.assertEqual(self.receive(), 1)
            self.assertEqual(self.output.read_bytes(), b'protected')
            external.assert_not_called()

    def test_interruption_cleans_staging_and_cannot_recreate_deleted_project(self):
        project = self.folder / 'deletable'
        project.mkdir()
        job = bridge.Bridge(project)
        targets = []

        def cancelled(*args):
            targets.append(Path(args[-1]))
            project.rmdir()
            targets[0].mkdir(parents=True, exist_ok=True)
            (targets[0] / bridge.REPORT).write_bytes(b'partial')
            bridge.interrupted(signal.SIGTERM, None)

        with patch.object(job, 'gh', side_effect=cancelled):
            with self.assertRaises(SystemExit) as error:
                job.download('1')
        self.assertEqual(error.exception.code, 143)
        self.assertEqual(targets[0].parent, self.folder)
        self.assertFalse(targets[0].exists() or project.exists())

    def test_rejects_ambiguous_expired_or_mismatched_artifact_metadata_without_polling(self):
        self.state.write_text(json.dumps(self.identity))
        item = dict(id=20, expired=False, name='unspoiled-gpu', digest='sha256:' + 'a'*64, size_in_bytes=120)
        for bad in (dict(expired=True), dict(name='another'), dict(workflow_run={'id': 99}),
                    dict(digest='invalid'), dict(size_in_bytes=4_500_001), dict(id=False),
                    'duplicate', 'incomplete', 'temporary'):
            with self.subTest(bad=bad):
                row = dict(item, workflow_run={'id': len(self.rows)+1})
                if isinstance(bad, dict):
                    row.update(bad)
                rows = [row, row] if bad == 'duplicate' else [row]
                count = len(rows) + int(bad == 'incomplete')
                self.artifacts = 'temporary' if bad == 'temporary' else dict(total_count=count, artifacts=rows)
                self.logs = [b'Kaggle status COMPLETE']
                n = len(self.operations)
                self.assertEqual(self.cli('collect', '--wait'), 1)
                self.assertFalse(self.receipt.exists() or self.output.exists())
                self.assertEqual(len(self.operations), n+1)

    def test_receive_rejects_mismatched_receipt_size_or_digest(self):
        expected = self.prepare_archive([(bridge.REPORT, json.dumps(self.result))])
        for bad in (dict(size=expected['size']+1), dict(digest='sha256:'+'b'*64),
                    dict(artifact=-1), dict(run=True), dict(url='denied')):
            with self.subTest(bad=bad):
                self.receipt.write_text(json.dumps(dict(expected, **bad)))
                self.assertEqual(self.receive(), 1)
                self.assertFalse(self.output.exists())

    def test_receive_rejects_extras_paths_wrong_report_and_unbounded_output(self):
        report = json.dumps(self.result)
        symlink = zipfile.ZipInfo(bridge.REPORT)
        symlink.external_attr = 0o120777 << 16
        for members in ([(bridge.REPORT, report), ('extra', 'data')], [('../' + bridge.REPORT, report)],
                        [(bridge.REPORT, '{}')], [(bridge.REPORT, ' ' * 4_000_001)],
                        [(symlink, report)], [(bridge.REPORT, json.dumps(dict(self.result, jobs='spoof')))]):
            expected = self.prepare_archive(members)
            self.receipt.write_text(json.dumps(expected))
            self.assertEqual(self.receive(), 1)
            self.assertFalse(self.output.exists())

    def test_submit_once_then_poll_only_collect_and_download_correct_run(self):
        self.logs.insert(0, b'Kaggle status RUNNING\nKaggle progress scene analysis observed cases 0 0')
        self.logs.insert(0, b'Kaggle status QUEUED')
        self.assertEqual(self.cli('submit', '--wait'), 0, self.err.getvalue())
        self.assertEqual(self.operations, [('submit', 0), ('collect', 90), ('collect', 180), ('collect', 270)])
        self.assertEqual(self.uploads, [self.data])
        self.assertEqual(json.loads(self.state.read_bytes()), self.identity)
        self.assertEqual(json.loads(self.output.read_bytes()), self.result)
        self.assertEqual(self.output.stat().st_mode & 0o777, 0o600)
        self.assertIn('scene analysis', self.out.getvalue())
        self.assertEqual(self.cli('collect'), 0)
        self.assertEqual(self.cli('submit'), 1)
        self.assertEqual(len(self.operations), 4)

    def test_previous_dispatch_collect_only(self):
        self.state.write_text(json.dumps(self.identity))
        self.logs.insert(0, b'Kaggle status RUNNING')
        self.assertEqual(self.cli('collect'), 0)
        self.assertFalse(self.output.exists())
        self.assertEqual(self.cli('collect', '--wait'), 0)
        self.assertTrue(self.output.is_file())
        self.assertEqual([o for o, _ in self.operations], ['collect', 'collect'])
        self.assertFalse(self.uploads)

    def test_private_main_required_before_any_upload(self):
        for bad in (dict(private=False), dict(default_branch='dev'), dict(full_name='other/repo'), dict(archived=True)):
            with patch.dict(self.repo, bad):
                self.assertEqual(self.cli('submit'), 1)
        self.assertFalse(self.uploads or self.operations or self.state.exists())

    def test_duplicate_digest_and_corrupt_upload_do_not_dispatch(self):
        self.rows.append(dict(displayTitle='Story submit ' + self.identity['digest'], databaseId=1))
        self.assertEqual(self.cli('submit'), 1)
        self.assertFalse(self.uploads)
        self.rows.clear()
        self.blob = '0'*40
        self.assertEqual(self.cli('submit'), 1)
        self.assertFalse(self.operations or self.state.exists())

    def test_missing_or_mutated_state_cannot_collect_or_retry(self):
        self.assertEqual(self.cli('collect'), 1)
        self.state.write_text(json.dumps(self.identity))
        self.book.write_bytes(self.data + b' ')
        for op in bridge.OPERATIONS:
            self.assertEqual(self.cli(op), 1)
        self.assertFalse(self.operations or self.uploads)

    def test_allocation_failure_does_not_trigger_retry_or_echo_private_logs(self):
        self.state.write_text(json.dumps(self.identity))
        self.conclusion = 'failure'
        self.logs = [b'Kaggle status ERROR\nThe session exposes no usable CUDA device.\n::private::malicious\n']
        self.assertEqual(self.cli('collect', '--wait'), 1)
        self.assertIn('No CUDA device', self.err.getvalue())
        self.assertNotIn('malicious', self.out.getvalue() + self.err.getvalue())
        self.assertEqual(self.operations, [('collect', 0)])
        self.conclusion = 'success'
        self.assertEqual(self.cli('retry-gpu'), 0)
        self.assertEqual(self.operations[-1][0], 'retry-gpu')

    def test_billing_guard_stops_submission_and_never_retries(self):
        self.submitted = b'Free-only accelerator access could not be confirmed. sensitive'
        self.conclusion = 'failure'
        self.assertEqual(self.cli('submit', '--wait'), 1)
        self.assertIn('free-only', self.err.getvalue())
        self.assertNotIn('sensitive', self.err.getvalue())
        self.assertEqual(self.cli('submit'), 1)
        self.assertEqual(self.operations, [('submit', 0)])

    def test_ambiguous_dispatch_cannot_spend_another_gpu_hour(self):
        with patch.object(bridge.Bridge, 'dispatch', side_effect=TimeoutError):
            self.assertEqual(self.cli('submit'), 2)
        self.assertTrue(self.state.is_file())
        self.assertEqual(self.cli('submit'), 1)
        self.assertEqual(self.cli('collect'), 0)
        self.assertEqual(self.operations, [('collect', 0)])

    def test_locked_folder_cannot_dispatch_concurrently(self):
        lock = os.open(self.folder, os.O_DIRECTORY)
        try:
            bridge.fcntl.flock(lock, bridge.fcntl.LOCK_EX)
            self.assertEqual(self.cli('submit'), 1)
            self.assertIn('Another process', self.err.getvalue())
            self.assertFalse(self.uploads or self.operations)
        finally:
            os.close(lock)

    def test_timed_out_collect_is_bounded_and_never_submits(self):
        self.state.write_text(json.dumps(self.identity))
        self.logs = [b'Kaggle status RUNNING'] * 50
        self.assertEqual(self.cli('collect', '--wait'), 2)
        self.assertEqual(self.now, 3600)
        self.assertEqual(len(self.operations), 40)
        self.assertTrue(all(o == 'collect' for o, _ in self.operations))

    def test_invalid_report_and_skipped_run_are_rejected(self):
        self.state.write_text(json.dumps(self.identity))
        self.result['jobs'] = []
        self.assertEqual(self.cli('collect'), 1)
        self.assertFalse(self.output.exists())
        self.logs = [b'Kaggle status COMPLETE']
        self.conclusion = 'skipped'
        self.assertEqual(self.cli('collect'), 1)
        self.assertFalse(self.output.exists())

    def test_command_failure_redacts_error_stream_and_does_not_repeat_dispatch(self):
        with patch.object(bridge.subprocess, 'run',
                          side_effect=subprocess.CalledProcessError(1, ['gh', 'sensitive'], stderr=b'sensitive')):
            self.assertEqual(self.cli('submit'), 1)
        self.assertIn('request failed', self.err.getvalue())
        self.assertNotIn('sensitive', self.err.getvalue())


if __name__ == '__main__':
    unittest.main()
