"""Generate offline WAV fixtures using the project's existing Kokoro voices."""
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[2]
os.chdir(root)
sys.path.insert(0, str(root))
import natural

phrases = {
    'play': 'Play the telephone.',
    'pause': 'Pause the movie.',
    'ask': 'What just happened?',
    'rewind': 'Go back five seconds.',
}
samples = Path('.local/voice-asr/samples')
samples.mkdir(parents=True, exist_ok=True)
for voice in ('heart', 'michael'):
    suffix = '' if voice == 'heart' else '-michael'
    for name, phrase in phrases.items():
        pcm = natural.synthesize(phrase, voice)
        subprocess.run([
            'ffmpeg', '-nostdin', '-loglevel', 'error', '-y', '-f', 's16le',
            '-ar', str(natural.rate), '-ac', '1', '-i', 'pipe:0',
            '-af', 'adelay=150,apad=pad_dur=0.25', '-ar', '16000',
            str(samples / f'{name}{suffix}.wav'),
        ], input=pcm.tobytes(), check=True)
