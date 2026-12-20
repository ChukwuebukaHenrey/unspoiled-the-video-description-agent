"""Sample the exact 25 fps MP4 of His Girl Friday for private GPU evaluation."""
import base64
import hashlib
import json
from pathlib import Path
import subprocess

BASE = Path(__file__).resolve().parents[2] / '.local/progressive/feature'
MOVIE = '78d45753dac2771e765e608d9894219a3532f24cac3ab1438aa8b06dcf0f0f27'
FRAMES = 'd7555c46955f0479cf32479ef2fbe414db26cc1b34c8379dae94cbcb08327f15'


def sample_feature():
    source, folder = BASE / 'film.mp4', BASE / 'frames'
    with source.open('rb') as handle:
        if hashlib.file_digest(handle, 'sha256').hexdigest() != MOVIE:
            raise ValueError('Expected the exact Archive.org His Girl Friday file.')
    if not folder.exists():
        folder.mkdir(mode=0o700)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
                        '-threads', '2', '-i', str(source), '-an', '-filter_threads', '1',
                        '-vf', "select='not(mod(n,50))*lt(mod(n,200),150)',scale=256:192:flags=bilinear",
                        '-fps_mode', 'passthrough', '-q:v', '8', '-threads', '1',
                        '-start_number', '0', str(folder / '%04d.jpg')], check=True)
    frames = [(folder / f'{i:04d}.jpg').read_bytes() for i in range(1985)]
    fingerprint = hashlib.sha256(b''.join(hashlib.sha256(b).digest() for b in frames)).hexdigest()
    if fingerprint != FRAMES:
        raise ValueError('Feature samples do not match the pinned FFmpeg extraction.')
    windows = []
    for i in range(662):
        start = i*8
        section = frames[i*3:i*3+3]
        images = [dict(at=start+j*2, image=base64.b64encode(frame).decode()) for j, frame in enumerate(section)]
        windows.append(dict(start=start, end=min(start+8, 5291.84), frames=images))
    return json.dumps(windows, separators=(',', ':'))
