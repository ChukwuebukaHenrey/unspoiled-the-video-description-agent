"""Optional offline US English Kokoro voice. Only stdout is the measured duration."""
import ctypes as c
import json
from pathlib import Path
import re
import sys
import wave

import espeakng_loader as es
import numpy as np
import onnxruntime as rt

rt.disable_telemetry_events()
base = Path('.local/voicesample')
rate = 24000


def phonemes(text):
    lib = es.load_library()
    folder = str(Path(es.get_data_path()).parent).encode()
    if lib.espeak_Initialize(2, 0, folder, 0) <= 0 or lib.espeak_SetVoiceByName(b'en-us'):
        raise ValueError('Voice initialization failed')
    ipa = lib.espeak_TextToPhonemes
    ipa.restype = c.c_char_p
    ipa.argtypes = [c.POINTER(c.c_char_p), c.c_int, c.c_int]
    chunks = []
    for part in re.split(r'([.,?!:;…—]+)', text):
        if not part.strip():
            continue
        if part[0] in '.,?!:;…—':
            chunks.append(part)
            continue
        source = c.c_char_p(part.strip().encode())
        while source.value:
            sounds = ipa(c.byref(source), 1, 2).decode().strip()
            chunks.append(' ' + sounds)
    result = ''.join(chunks).strip()
    for pair, token in [('oʊ','O'), ('aʊ','W'), ('aɪ','I'), ('ɔɪ','Y'), ('eɪ','A'),
                        ('tʃ','ʧ'), ('dʒ','ʤ'), ('ɜːɹ','ɜɹ'), ('r','ɹ'), ('ɐ','ə')]:
        result = result.replace(pair, token)
    return result


def synthesize(text):
    vocab = json.loads((base / 'vocab.json').read_text())['vocab']
    tokens = [vocab[ch] for ch in phonemes(text)]
    styles = np.fromfile(base / 'af_heart.bin', dtype=np.float32).reshape(-1, 256)
    size = len(tokens)
    if not 0 < size < min(len(styles), 511):
        raise ValueError('Unsupported phoneme length')
    opts = rt.SessionOptions()
    opts.intra_op_num_threads = 2
    model = rt.InferenceSession(str(base / 'model_quantized.onnx'), opts,
                                providers=['CPUExecutionProvider'])
    samples = model.run(None, dict(input_ids=np.array([[0, *tokens, 0]], np.int64),
                                   style=styles[size:size+1], speed=np.array([1.05], np.float32)))[0].flatten()
    peak = abs(samples).max()
    if not np.isfinite(peak) or peak < 0.001:
        raise ValueError('Invalid audio')
    # Retain a margin around the first and last audible samples.
    audible = np.flatnonzero(abs(samples) > 0.005 * peak)
    samples = samples[max(0, audible[0]-960):audible[-1]+1921]
    return (samples * 27000 / peak).astype('<i2')


if __name__ == '__main__':
    pcm = synthesize(sys.argv[2])
    with wave.open(sys.argv[1], 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', ''))
        out.writeframes(pcm.tobytes())
    print(round(len(pcm) / rate, 3))
