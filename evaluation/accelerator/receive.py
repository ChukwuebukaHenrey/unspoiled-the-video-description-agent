"""Verify an operator-supplied Actions ZIP against a local read-only receipt."""
import argparse
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import signal
import stat
import sys
import tempfile
import zipfile

if __package__:
    from . import bridge
else:
    import bridge


def receive(folder, archive):
    receipt = folder / bridge.RECEIPT
    if receipt.is_symlink() or not receipt.is_file() or not 0 < receipt.stat().st_size <= 512:
        raise bridge.Error('Missing or invalid private artifact receipt.')
    expected = json.loads(receipt.read_bytes())
    bridge.verify_receipt(expected)
    if archive.is_symlink() or not archive.is_file() or archive.stat().st_size != expected['size']:
        raise bridge.Error('The archive size does not match this private run.')
    with archive.open('rb') as handle:
        raw = handle.read(expected['size'] + 1)
    if len(raw) != expected['size'] or 'sha256:' + hashlib.sha256(raw).hexdigest() != expected['digest']:
        raise bridge.Error('The archive does not match this private run.')

    # Read the verified bytes directly. Never extract an archive-supplied path.
    with zipfile.ZipFile(io.BytesIO(raw)) as zipped:
        if len(zipped.infolist()) != 1:
            raise bridge.Error('Expected a single private report.')
        item = zipped.infolist()[0]
        if (item.orig_filename != bridge.REPORT or item.filename != bridge.REPORT
                or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG)
                or item.flag_bits & 1 or not 0 < item.file_size <= bridge.MAX_REPORT
                or item.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
            raise bridge.Error('Invalid private report archive member.')
        with zipped.open(item) as source:
            content = source.read(bridge.MAX_REPORT + 1)
        if len(content) != item.file_size:
            raise bridge.Error('Incomplete private report.')

    with tempfile.TemporaryDirectory(dir=folder.parent) as tmp:
        path = Path(tmp) / bridge.REPORT
        with path.open('xb') as handle:
            os.fchmod(handle.fileno(), 0o600)
            handle.write(content)
        bridge.verify_report(path)
        # An existing report must survive even a simultaneous second import.
        os.link(path, folder / bridge.REPORT)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    try:
        fd = os.open(args.folder, os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            receive(args.folder, args.archive)
        finally:
            os.close(fd)
        print('Private report ready.')
        return 0
    except bridge.Error as exc:
        print(str(exc), file=sys.stderr)
    except FileExistsError:
        print('A private report already exists.', file=sys.stderr)
    except Exception:
        print('Could not verify the local private archive.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, bridge.interrupted)
    sys.exit(main())
