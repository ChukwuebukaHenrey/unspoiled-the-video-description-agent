"""Synthesize Heart replies over stdin/stdout with the local Kokoro model."""

import ctypes
import io
import json
import os
import signal
import struct
import sys
from types import SimpleNamespace
import wave


def encode_wave(samples, rate):
    output = io.BytesIO()
    with wave.open(output, 'wb') as writer:
        writer.setparams((1, 2, rate, 0, 'NONE', ''))
        writer.writeframes(samples.tobytes())
    return output.getvalue()


def main(parent):
    if sys.platform == 'linux':
        # Terminate promptly even if the server dies during native inference.
        pr_set_pdeathsig = 1
        if (ctypes.CDLL(None).prctl(pr_set_pdeathsig, signal.SIGKILL, 0, 0, 0)
                or os.getppid() != parent):
            return

    import natural

    runtime = natural.rt
    options = runtime.SessionOptions()
    options.intra_op_num_threads = 2
    options.add_session_config_entry('session.intra_op.allow_spinning', '0')
    model = runtime.InferenceSession(str(natural.base / 'model_quantized.onnx'),
                                     options, providers=['CPUExecutionProvider'])
    # Keep the same phonemes, Heart style, pace and leveling as narration.
    # This private process uses the same model for each call to synthesize.
    natural.rt = SimpleNamespace(SessionOptions=runtime.SessionOptions,
                                 InferenceSession=lambda *args, **kwargs: model)

    while request := sys.stdin.buffer.readline(1500):
        if not request.endswith(b'\n'):
            return
        audio = b''
        try:
            text = json.loads(request)
            if isinstance(text, str) and 0 < len(text) <= 360:
                samples = natural.synthesize(text, 'heart')
                if 0 < len(samples) <= 30 * natural.rate:
                    audio = encode_wave(samples, natural.rate)
        except (ValueError, KeyError):
            pass
        sys.stdout.buffer.write(struct.pack('>I', len(audio)))
        sys.stdout.buffer.write(audio)
        sys.stdout.buffer.flush()


if __name__ == '__main__':
    main(int(sys.argv[1]))
