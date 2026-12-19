"""Verify encoded outputs, including synchronisation after AAC muxing."""
import json
from pathlib import Path
import subprocess
import numpy as np
import re
import sys

base = Path('data/sample')
def decode(name):
    return np.frombuffer(subprocess.check_output([
        'ffmpeg', '-nostdin', '-v', 'error', '-i', str(base/name),
        '-vn', '-f', 'f32le', '-ac', '1', '-ar', '24000', '-'
    ]), dtype='<f4')[:40*24000]


def stamp(raw):
    h, m, s = raw.split(':')
    return int(h)*3600+int(m)*60+float(s)


def db(samples):
    return round(float(10*np.log10(1e-12 + np.mean(samples**2))), 1)


movie = decode('original.mp4')
voice = sys.argv[1] if len(sys.argv) > 1 else 'heart'
assert voice in ('heart', 'michael')
alternate = voice == 'michael'
mix = decode('michael.mp4' if alternate else 'described.mp4')
assert np.array_equal(mix, decode('michael.m4a' if alternate else 'narrated.m4a'))
assert movie.size == mix.size == 40*24000
active = np.zeros(movie.size, dtype=bool)
vtt = base / ('michael.vtt' if alternate else 'descriptions.vtt')
windows = re.findall(r'^([0-9:.]+) --> ([0-9:.]+)$', vtt.read_text(), flags=re.M)
assert len(windows)==4
difference = mix - movie
for start, end in windows:
    a, b = int(stamp(start)*24000), int(stamp(end)*24000)
    assert not active[a:b].any()
    active[a:b] = True
    level = db(difference[a:b])
    assert level > -40
    print(start, end, level, 'dBFS difference')
outside = db(difference[~active])
inside = db(difference[active])
print('Outside', outside, 'dBFS difference, inside', inside, 'dBFS')
assert outside < inside - 25
