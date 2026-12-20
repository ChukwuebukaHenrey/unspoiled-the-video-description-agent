"""Offline worker. A base64 PCM line in yields one JSON result line out."""
import base64
import json
import sys

import numpy as np
import onnxruntime
from faster_whisper import WhisperModel
from faster_whisper.vad import get_vad_model


def main():
    onnxruntime.disable_telemetry_events()
    model = WhisperModel(sys.argv[1], device='cpu', compute_type='int8',
                         cpu_threads=2, num_workers=1, local_files_only=True)
    get_vad_model()
    print('null', flush=True)
    for line in sys.stdin.buffer:
        pcm = base64.b64decode(line)
        audio = np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768
        segments, _ = model.transcribe(
            audio, language='en', temperature=0, beam_size=1,
            condition_on_previous_text=False, without_timestamps=True,
            vad_filter=True, vad_parameters={'min_speech_duration_ms': 100},
        )
        result = ' '.join(segment.text.strip() for segment in segments).strip()
        print(json.dumps(result), flush=True)


if __name__ == '__main__':
    main()
