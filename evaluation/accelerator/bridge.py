"""Operator CLI for a private Kaggle story job. Only submit and retry-gpu can start a GPU."""
import argparse
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import time

REPO = 'ChukwuebukaHenrey/unspoiled-gpu'
WORKFLOW = 'story.yml'
REPORT = 'unspoiled-results.json'
RECEIPT = 'receipt.json'
MAX_REPORT = 4_000_000
MAX_ARCHIVE = 4_500_000
SERVER_ERROR = re.compile(r'\bHTTP(?:/[0-9.]+)? 5[0-9]{2}\b')
OPERATIONS = ('submit', 'collect', 'retry-gpu')
STAGES = ('GPU detected', 'Node runtime', 'CUDA binaries', 'CUDA libraries', '4B weights',
          '4B vision encoder', '9B weights', '9B vision encoder', 'primary ready',
          'secondary ready', 'clip analyzed', 'scene analysis', 'download retry', 'download issue')


class Error(Exception):
    """Messages contain only fixed labels, never process output."""


class Transient(Error):
    """Only collect may retry an identified transient error."""


class ReceiptReady(Error):
    """The original Actions archive is needed to finish this run locally."""


def note(text):
    print(text, flush=True)


def interrupted(signum, _frame):
    # SystemExit unwinds subprocess.run (which terminates and waits for gh)
    # and the temporary directory context even when only Python gets SIGTERM.
    raise SystemExit(128 + signum)


def progress(log):
    """Only echo known labels. The private log can contain arbitrary user text."""
    status = None
    for line in log.splitlines():
        match = re.search(r'Kaggle status (COMPLETE|QUEUED|NEW_SCRIPT|RUNNING|ERROR)$', line)
        if match and match[1] != status:
            status = match[1]
            note('Kaggle status ' + status)
        if 'Kaggle progress ' in line:
            for stage in STAGES:
                if 'Kaggle progress ' + stage + ' observed cases ' in line:
                    note('Kaggle progress ' + stage)
    return status


def failure(log):
    # A response may contain source material or a signed download URL.
    for marker, message in (
        ('The session exposes no usable CUDA device',
         'No CUDA device allocated. Check quota before an explicit retry-gpu.'),
        ('Free-only accelerator access could not be confirmed.',
         'Kaggle could not confirm free-only GPU billing. Submission blocked.'),
        ('Less than one hour of GPU time remains.', 'Insufficient free GPU time.'),
        ('This benchmark already exists.', 'The notebook already exists. Use collect.'),
        ('Cannot verify private dataset.', 'Could not verify private clip storage.'),
        ('Private storage rejected.', 'Kaggle rejected private clip storage.'),
        ('Timed out waiting for Kaggle storage.', 'Private clip storage timed out.'),
        ('Kaggle account or phone verification', 'Kaggle requires account verification.'),
    ):
        if marker in log:
            return Error(message)
    return Error('Private workflow failed. Inspect the private run before retrying.')


def notebook(folder):
    book = folder / 'run.ipynb'
    if book.is_symlink() or not book.is_file() or not 0 < book.stat().st_size <= 16 * 1024**2:
        raise Error('Expected a private run.ipynb of at most 16 MiB.')
    data = book.read_bytes()
    if not json.loads(data).get('cells'):
        raise Error('Empty notebook.')
    raw = b'blob ' + str(len(data)).encode() + b'\0' + data
    return data, dict(digest=hashlib.sha256(data).hexdigest(), blob=hashlib.sha1(raw).hexdigest())


def verify_report(path):
    if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= MAX_REPORT:
        raise Error('Invalid report file.')
    report = json.loads(path.read_bytes())
    if (not isinstance(report, dict) or report.get('protocol') != 'unspoiled-story-1'
            or not isinstance(report.get('jobs'), list) or not 1 <= len(report['jobs']) <= 8
            or not all(isinstance(job, dict) for job in report['jobs'])
            or not isinstance(report.get('accelerator'), dict) or not report['accelerator'].get('gpu')):
        raise Error('Unexpected GPU report.')


def verify_receipt(receipt):
    if (not isinstance(receipt, dict) or set(receipt) != {'run', 'artifact', 'digest', 'size'}
            or any(type(receipt[k]) is not int or not 0 < receipt[k] < 2**63
                   for k in ('run', 'artifact', 'size'))
            or receipt['size'] > MAX_ARCHIVE or not isinstance(receipt['digest'], str)
            or not re.fullmatch(r'sha256:[0-9a-f]{64}', receipt['digest'])):
        raise Error('Invalid private artifact receipt.')


class Bridge:
    def __init__(self, folder):
        self.folder = folder
        self.deadline = time.monotonic() + 3600

    def remaining(self):
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError()
        return left

    def gh(self, *args, body=None):
        # Never copy Kaggle/Sentry keys or app variables into subprocesses.
        env = {k: os.environ[k] for k in ('PATH', 'HOME', 'GH_CONFIG_DIR', 'GH_TOKEN',
               'GITHUB_TOKEN', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy',
               'no_proxy', 'SSL_CERT_FILE') if k in os.environ}
        env.update(GH_HOST='github.com', GH_PROMPT_DISABLED='1', GH_NO_UPDATE_NOTIFIER='1')
        if args[0] != 'api':
            args = (*args, '-R', REPO)
        try:
            return subprocess.run(['gh', *args], input=body or b'', env=env, check=True,
                                  capture_output=True, timeout=min(90, self.remaining())).stdout
        except (OSError, subprocess.SubprocessError) as exc:
            self.remaining()
            if isinstance(exc, subprocess.CalledProcessError) and SERVER_ERROR.search(
                    (exc.stderr or b'').decode('utf8', 'replace')):
                raise Transient('Temporary server error contacting the private workflow.') from None
            raise Error('Private workflow request failed. Check access or use collect to resume.') from None

    def check_repo(self):
        info = json.loads(self.gh('api', 'repos/' + REPO))
        if (info.get('full_name') != REPO or info.get('private') is not True
                or info.get('default_branch') != 'main' or info.get('archived') or info.get('disabled')):
            raise Error('Cannot confirm the private compute repository on main.')

    def runs(self):
        rows = json.loads(self.gh('run', 'list', '--workflow', WORKFLOW, '--branch', 'main',
                                 '--event', 'workflow_dispatch', '--limit', '100',
                                 '--json', 'displayTitle,databaseId,conclusion,status,createdAt'))
        if not isinstance(rows, list) or any(type(r.get('databaseId')) is not int for r in rows):
            raise Error('Unexpected workflow records.')
        return sorted(rows, key=lambda r: r['databaseId'], reverse=True)

    def save_receipt(self, run_id):
        # Bind the receipt to the selected run. A partial page cannot prove
        # there is exactly one matching archive. Never persist signed URLs.
        try:
            result = json.loads(self.gh('api', f'repos/{REPO}/actions/runs/{run_id}/artifacts'))
        except Error:
            raise Error('Could not verify private artifact details.') from None
        rows = result.get('artifacts')
        if not isinstance(rows, list) or result.get('total_count') != len(rows):
            raise Error('Incomplete private artifact list.')
        matches = [row for row in rows if row.get('name') == 'unspoiled-gpu' and row.get('expired') is False]
        if len(matches) != 1 or matches[0].get('workflow_run', {}).get('id') != int(run_id):
            raise Error('No unique archive for this private run.')
        item = matches[0]
        receipt = dict(run=item['workflow_run']['id'], artifact=item.get('id'),
                       digest=item.get('digest'), size=item.get('size_in_bytes'))
        verify_receipt(receipt)
        with tempfile.TemporaryDirectory(dir=self.folder.parent) as tmp:
            source = Path(tmp) / RECEIPT
            with source.open('x') as handle:
                os.fchmod(handle.fileno(), 0o600)
                json.dump(receipt, handle)
            os.replace(source, self.folder / RECEIPT)

    def download(self, run_id):
        # gh may recreate its destination mid-download. Never give it a path
        # inside the project, which a user can delete while this call runs.
        with tempfile.TemporaryDirectory(dir=self.folder.parent) as tmp:
            try:
                self.gh('run', 'download', run_id, '-n', 'unspoiled-gpu', '--dir', tmp)
            except Error:
                self.save_receipt(run_id)
                raise ReceiptReady() from None
            path = Path(tmp) / REPORT
            verify_report(path)
            path.chmod(0o600)
            os.link(path, self.folder / REPORT)
        note('Private report ready.')

    def dispatch(self, operation, identity, previous):
        digest = identity['digest']
        title = 'Story ' + operation + ' ' + digest
        floor = max((r['databaseId'] for r in previous), default=0)
        fields = ['-f', 'operation=' + operation, '-f', 'digest=' + digest]
        if operation != 'collect':
            fields.extend(['-f', 'blob=' + identity['blob']])
        self.gh('workflow', 'run', WORKFLOW, '--ref', 'main', *fields)
        # Older gh versions return no run ID. Never take the latest unrelated
        # report or mistake a previous collection for the one just requested.
        expiry = time.monotonic() + 420
        selected = None
        while time.monotonic() < expiry:
            time.sleep(min(7, self.remaining()))
            matches = [r for r in self.runs() if r['databaseId'] > floor and r['displayTitle'] == title]
            if not matches:
                continue
            if selected is None:
                selected = matches[-1]['databaseId']
                note('Private ' + operation + ' run ' + str(selected))
            row = next((r for r in matches if r['databaseId'] == selected), None)
            if not row or row['status'] != 'completed':
                continue
            log = self.gh('run', 'view', str(selected), '--log').decode('utf8', 'replace')
            state = progress(log)
            if row.get('conclusion') != 'success':
                if operation == 'collect' and row.get('conclusion') == 'failure' and (
                        'Kaggle authorization failed. Check the repository secret.' in log
                        or SERVER_ERROR.search(log)):
                    raise Transient('Temporary error collecting the private result.')
                raise failure(log)
            if operation != 'collect':
                if 'Submitted to Kaggle privately.' not in log:
                    raise Error('Kaggle submission could not be verified. Use collect.')
                note('Private Kaggle submission accepted.')
                return False
            if state == 'COMPLETE':
                self.download(str(selected))
                return True
            if state not in ('RUNNING', 'QUEUED', 'NEW_SCRIPT'):
                raise Error('Missing or unexpected Kaggle status. Use collect.')
            return False
        raise TimeoutError()

    def attempt(self, operation, data, identity):
        self.check_repo()
        previous = self.runs()
        if operation == 'submit':
            if any(r['displayTitle'] in ('Story ' + op + ' ' + identity['digest'] for op in OPERATIONS)
                   for r in previous):
                raise Error('Notebook already dispatched. Use the original folder to collect.')
            body = json.dumps(dict(content=base64.b64encode(data).decode(), encoding='base64')).encode()
            blob = json.loads(self.gh('api', 'repos/' + REPO + '/git/blobs', '-X', 'POST',
                                     '--input', '-', body=body))
            if blob.get('sha') != identity['blob']:
                raise Error('The private notebook upload could not be verified.')
            # Reserve the dispatch before sending. On ambiguity only collect.
            with (self.folder / 'dispatch.json').open('x') as handle:
                os.fchmod(handle.fileno(), 0o600)
                json.dump(identity, handle)
        return self.dispatch(operation, identity, previous)

    def run(self, operation, wait):
        if operation not in OPERATIONS:
            raise Error('Invalid operation.')
        state, output = self.folder / 'dispatch.json', self.folder / REPORT
        data, identity = notebook(self.folder)
        if operation == 'submit':
            if state.exists() or output.exists():
                raise Error('Dispatch already recorded. Use collect.')
        elif state.is_symlink() or not state.is_file() or json.loads(state.read_bytes()) != identity:
            raise Error('The notebook and dispatch record do not match.')
        if output.exists():
            if operation != 'collect':
                raise Error('This job already has a report.')
            verify_report(output)
            note('Private report ready.')
            return
        retries = 2
        while True:
            start = time.monotonic()
            try:
                if self.attempt(operation, data, identity) or not wait:
                    return
            except Transient:
                if operation != 'collect' or retries == 0:
                    raise
                retries -= 1
                note('Temporary collection error. Checking again in 25 seconds.')
                time.sleep(min(25, self.remaining()))
                continue
            # A wait loop can only collect. Retry is always a new manual CLI call.
            operation = 'collect'
            time.sleep(min(max(0, start + 90 - time.monotonic()), self.remaining()))


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('folder', type=Path)
    args.add_argument('operation', choices=OPERATIONS)
    args.add_argument('--wait', action='store_true', help='Collect every 90 seconds, for up to an hour.')
    options = args.parse_args()
    try:
        if options.folder.is_symlink() or not options.folder.is_dir():
            raise Error('Expected a private job folder.')
        # Lock the directory itself so no control files follow user links.
        fd = os.open(options.folder, os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            Bridge(options.folder).run(options.operation, options.wait)
        finally:
            os.close(fd)
        return 0
    except ReceiptReady:
        note('Private artifact download required.')
        return 3
    except TimeoutError:
        print('Polling timed out. Resume with collect --wait.', file=sys.stderr)
        return 2
    except Error as exc:
        print(str(exc), file=sys.stderr)
    except BlockingIOError:
        print('Another process is handling this folder.', file=sys.stderr)
    except Exception:
        print('Invalid or unavailable private job data.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, interrupted)
    sys.exit(main())
