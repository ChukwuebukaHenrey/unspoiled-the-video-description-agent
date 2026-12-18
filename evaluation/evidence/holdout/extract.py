"""Extract the 12 reference frames from the pinned Tears of Steel file."""
from pathlib import Path
import hashlib
import subprocess
import sys

TIMES = {
    "A": (120, 121.25, 122.5),
    "B": (146.5, 147.75, 149),
    "C": (217, 218.75, 220.5),
    "D": (271, 273, 275),
}

def extract(src, out):
    with src.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    if digest != '9a2008b049bed63030d01c966c71b43b26e7902f672c0388075bc6f4ac27b9fc':
        raise ValueError('Unexpected source movie. See README.md for the pinned version.')
    out.mkdir(exist_ok=True, parents=True)
    for letter, times in TIMES.items():
        for i, seconds in enumerate(times):
            subprocess.run([
                'ffmpeg', '-v', 'error', '-n', '-threads', '1', '-ss', str(seconds),
                '-i', str(src), '-frames:v', '1',
                '-vf', 'scale=320:-2:flags=lanczos,pad=320:180:0:(oh-ih)/2,setsar=1',
                '-q:v', '2', str(out / f'{letter}-{i}.jpg')
            ], check=True)

if __name__ == '__main__':
    extract(Path(sys.argv[1]), Path(sys.argv[2]))
