# Walkthrough verification

Checked December 20, 2026.

## Updated recording with the short retry

`Unspoiled-walkthrough-updated.mp4` runs 119.708 seconds. SHA-256 is `4c741befc1a56e06055118d7a83f8cf2e4c90b0188f7f9e211d2c8a887bed0c0`.

- The picture has 2,873 frames at 24 fps and matches the audio duration. All 2,482 original video packet hashes match in order around the two inserted chapters. The final credit card and license in the file metadata are intact.
- Listened to the new guide, the entire [second retry](../rechecks.json) and the credits. The agent finishes its line about 150 ms before the credits. The new mix matches the retry source with a waveform correlation of 0.99991. The earlier preview and longer comparison remain within 0.01 dB of their original levels. The guide is louder by 2.6 to 5.2 dB in the earlier chapters after level matching. Individual original chapters correlate above 0.9998. The full mix measured −24.1 LUFS integrated, with a true peak of −4.9 dBTP.
- All 39 [updated captions](updated.vtt) match the embedded English track and have no overlaps. Subtitles remain optional. The added scenes show the title card, the film excerpt and the existing credits. The updated file also passed the private key check.

## Original recording

The original runs 103.417 seconds. Its SHA-256 is `e99db2b60c32d4eff00c3339d1e9e03a5aeeca351556fbede2401e46a35535d9`.

| Check | Result |
| --- | --- |
| Playback | The MP4 contains 2,482 H.264 frames at 24 fps, 1920 × 1080, and matching stereo AAC duration. The 33 embedded English cues match the [sidecar](walkthrough.vtt) in text and timing. |
| Caption display | The original mux made the optional subtitles default to on over the open captions. [Packaging](optional-captions.cjs) now clears that flag. Exactly one header byte changed. FFprobe confirmed the selected video and audio tracks, optional subtitles and no forced track. A second pass made no change. |
| Sound | Reviewed the full soundtrack in six sections. After decoding to mono at 24 kHz, the opening excerpt and complete adaptive mix correlate with their source waveforms at 0.99994 and 0.99989 respectively. Both levels are within 0.02 dB of their sources. The first description still has the clipped phrase “away from phone.” |
| Evidence | Compared local spans to the saved Sentry responses using [verify.py](verify.py) in partial mode, without fetching new data. The [seven traces](traces.json) contain 36 spans, 14 tool calls, 11 model calls, 4,031 input and 370 output tokens, and zero cache hits. The upload took 272.7 seconds. Both actions ended on HOLD. |
| Run separation | The historical [writer checks](../../movement/writer-checks.json) and [trace summaries](../evidence/traces.json) support the grammar diagnosis and eight cached observations. The 15-second [comparison](../results.json) has 161 extra frames. Both descriptions and their playback times match the saved mix. It is labeled separately from the short upload. |
| Privacy | Inspected all 38 app images used in the edit, the chapter cards, sample playback frames, subtitle text and MP4 metadata. No project link, access key, authentication token or private account details were visible. The recording and supporting demo files also passed an exact byte search for the private project key. |

The video shows a real failure. A listener cannot infer a completed handoff from this excerpt. The captions retain the wording of both automatic lines. The small CLI text is easiest to inspect in the [full-size exhibits](../CHALLENGE.md#verify-the-evidence).
