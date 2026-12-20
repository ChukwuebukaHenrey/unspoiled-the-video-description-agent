# Recording the player

Run from the repository root with Chromium, FFmpeg, Pillow, Playwright from the accessibility tests, the local speech and transcription models, and the app on localhost port 4383. This recording submits four real requests. The app emits its normal telemetry when configured. The recorder supplies a synthetic microphone stream for the second request only.

Use the Blender Foundation film *Sintel* at `.local/transfer/sintel.mp4` (the 14:48 cut), the existing edited By the fire sample, and the synthetic “Why?” microphone fixture from `evaluation/voice/spoken-companion.cjs`. The recording assumes the same cuts as those sources. If the fixture is absent, create it with the same options as the microphone test.

```sh
mkdir -p .local/voice-asr/companion
PYTHONPATH=.deps python3 -B natural.py .local/voice-asr/companion/why-heart.wav 'Why?' heart
ffmpeg -nostdin -i .local/voice-asr/companion/why-heart.wav -af adelay=500,apad=pad_dur=3 -ar 48000 -ac 1 -c:a pcm_s16le .local/voice-asr/companion/why-mic.wav
node evaluation/progressive/film-demo.cjs
python3 evaluation/progressive/film-demo-assemble.py
PYTHONPATH=.deps python3 -B evaluation/progressive/film-demo-described.py
```

The first script records the page, each server reply WAV and the actual microphone data in `.local/progressive/demo`. The second script shortens processing waits, synchronizes the source film and recorded speech with what appeared in Chromium and writes `demo.mp4` and `demo.srt`. Capture timing depends on CPU load. The third script adds a separate guide voice to describe the typed questions and visible actions. Its cue times match the recorded 74.458-second cut. Update the cue times if you repeat the session. It checks the existing audio for overlap before it writes `presenter.wav`, `described.mp4` and `described.srt`. Only use the matching caption track.

The local movie example opens and plays from disk. It shows the opt-in controls without requesting descriptions. It does not demonstrate a completed description pass on the full film.

Credit *[Sintel](https://durian.blender.org/sharing/)*, © copyright Blender Foundation | durian.blender.org, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), with trimming, timed pauses, captions and synthetic narration. Disclose that Chromium used a synthetic microphone recording for “Why?”, that other questions were typed and that the film and agent speech were synchronized with the screen capture. Processing waits were shortened.
