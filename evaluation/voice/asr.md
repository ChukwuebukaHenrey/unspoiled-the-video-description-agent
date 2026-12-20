# Local speech recognition

Run the setup once from the project root. It uses the Linux `python3` executable, tested with Python 3.12, plus `pip`, `curl` and `sha256sum`. It installs pinned Python packages and verifies the pinned Faster Whisper `base.en` model files under `.local/voice-asr/`.

```sh
bash evaluation/voice/asr-setup.sh
```

The worker uses CPU int8 inference with two threads and the bundled Silero voice activity detector. The installation needs network access. Applications can use the installed worker offline. The worker loads lazily and can also be preloaded with `warmAsr()`.

## Verify with Kokoro audio

The fixture generator uses the existing `.deps` Python libraries, `.local/voicesample/` Kokoro assets and FFmpeg. It produces four English phrases from each of the Heart and Michael voices. The smoke check measures model startup and transcription, validates the transcripts and WAV format, and exercises no-speech detection, cancellation and queue limits.

```sh
PYTHONPATH=.deps python3 -B evaluation/voice/asr-samples.py
node evaluation/voice/asr-check.mjs
```

The check prints the startup time, transcript and elapsed time per sample. All eight synthetic samples matched their expected phrases in the development environment. Accuracy with human speakers, room noise and different microphones remains unmeasured by these fixtures.
