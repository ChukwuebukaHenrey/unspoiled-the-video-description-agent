"""Run the local Silero detector on one bounded 16 kHz mono PCM window."""
from pathlib import Path
import json
import sys

import numpy as np
import onnxruntime as ort

ort.disable_telemetry_events()
options = ort.SessionOptions()
options.intra_op_num_threads = 1
options.inter_op_num_threads = 1
options.add_session_config_entry('session.intra_op.allow_spinning', '0')
net = ort.InferenceSession(str(Path(__file__).parent / '.deps' / 'vad.onnx'),
                           options, providers=['CPUExecutionProvider'])
pcm = sys.stdin.buffer.read(320001)
if not pcm or len(pcm) > 320000 or len(pcm) % 2:
    raise ValueError('Invalid audio window')
samples = np.frombuffer(pcm, dtype='<i2').astype('float32') / 32768
length = len(samples)
samples = np.pad(samples, (64, 512))
state = np.zeros((2, 1, 128), np.float32)
rate = np.array(16000, dtype='int64')
segments = []
for start in range(0, length, 512):
    prob, state = net.run(None, {
        'input': samples[start:start + 576][None, :], 'state': state, 'sr': rate,
    })
    if not np.isfinite(prob.item()):
        raise ValueError('Invalid speech probability')
    if prob.item() >= 0.35:
        if not segments or segments[-1][1] < start - 1024:
            segments.append([start, start + 512])
        else:
            segments[-1][1] = start + 512
print(json.dumps(segments))
