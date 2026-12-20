# Listen first

The walkthrough opens with the original *Elephants Dream* scene. It shows a local upload, explains a failure in an earlier version of the agent and plays a separate, complete test mix. The movie has open captions, an optional English subtitle track and a [WebVTT sidecar](walkthrough.vtt). No submission or public upload took place.

The [recording checks](QA.md) cover playback, caption defaults, evidence and privacy. The subtitle track is optional so players can avoid duplicating the captions already in the picture.

## Updated walkthrough

`Unspoiled-walkthrough-updated.mp4` adds a second retry of the five-second upload before the credits. The [updated captions](updated.vtt) follow this 119.708-second edit. The original recording and its captions remain available.

The first retry chose another view of the outstretched arm but still withheld both lines. The second retry reused earlier observations. Two readers agreed the person raised the receiver. Additional frames supported the description “bald figure.” Shot one still has no line. At 01:36.417 the guide identifies this as a retry. At 01:44.125 the full 8.583-second test mix plays at normal speed. At 01:49.375 the agent says “The bald figure lifts and holds out the telephone receiver.” No one approved, edited or retimed the line. The agent still cannot confirm a completed handoff.

The [retry report](../rechecks.json) separates the original analysis, reused work and new checks. This is an offline replay of the original short clip with a revised review step. The browser upload shown earlier still ended with both lines on HOLD.

## What each recording shows

| Segment | Source | Result |
| --- | --- | --- |
| Fresh upload | 5.292 seconds, two shots, no image cache | The agent left both lines empty. It could not confirm the first action. For the second, the initial contact checks failed and one model still produced no usable reading on retry. Nothing was approved or mixed on this project. |
| Earlier investigation | [Original 15-second telephone study](../CHALLENGE.md#verify-the-evidence) | The agent recognized the lift but rejected the sentence. The grammar change allowed two verbs to share one verified object. The revised review reused eight cached observations. |
| Saved comparison | [Separate development replay](../WARM.md) of the 15-second excerpt | The complete 21.708-second soundtrack contains two automatic lines. No editor selected, altered or retimed them. It describes the two figures differently. It does not claim that anyone took the receiver. |

The longer recording reused visual observations and had more context. This comparison cannot isolate the effect of either difference. The historical diagnostic resolved a language check. The shorter upload exposed an object-tracking failure.

## Trace evidence

The [seven live trace summaries](traces.json) cover 36 spans, 14 tool calls and 11 model calls, including eight calls to Qwen3-VL 4B and three to Qwen3.5 9B. Sentry matched the local span IDs, parent links and 4,031 input and 370 output tokens. None of the 11 calls used a cached result. The action review recorded `not_confirmed` and `missing_observer` on the two HOLD decisions. The [verification script](verify.py) retains only aggregate counts, trace IDs, tool names and selected decision fields in the report. Run `python evaluation/delivery/demo/verify.py "$SENTRY_ORG/$SENTRY_PROJECT" --fresh` with the signed-in Sentry CLI and matching private workspace to repeat the comparison. A new run writes a new report.

The screen recorder captured the real app in headless Chromium on loopback. About 4 minutes 33 seconds elapsed from pressing the upload button to the review form. Chromium discarded the upload response while navigating, so the recorder reconnected to the same project without resubmitting the clip. Recording resumed during shot two. The walkthrough labels the shortened waits. The Sentry screenshots show the earlier study. Their upper portions reproduce Sentry CLI output with span identifiers cropped. The lower panels distinguish a jq summary of hosted data from the locally saved rejected sentences.

## Source

[Elephants Dream](https://archive.org/details/ElephantsDream) © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org. [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) following the [filmmakers’ guidance](https://orange.blender.org/blog/creative-commons-license-2/). Unspoiled trimmed and resized the movie and added synthetic audio description and pauses. The demonstration input contains frames 192 through 318 of the normalized 24 fps [telephone excerpt](../../story/PROTOCOL.md) starting at 02:45 in the film. That gives 127 frames from 02:53.000 to 02:58.292. The short input file has SHA-256 `69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79`.

The longer comparison is the adaptive test mix with SHA-256 `3f2b37e97ea7ce9a2d1bb29fd2adb699ada8d3bdd9fbc22573e9d3e650450019`, referenced by the narration timing trace `b2a34a59abb84905821810d728f31ae3`. The film runs at 24 fps with 161 automatically added frames. The narration begins at 9.292 and 16.667 seconds on the listening clock.

## Local recording

Use the repository root. Follow the [app setup](../../../README.md) for the two model servers, Python packages, FFmpeg, FFprobe, the speech detector and the Kokoro voices. The recording uses Node 24, a local Chromium executable, Playwright 1.62.1 and @napi-rs/canvas 0.1.100. FontTools with Brotli makes static weights from the bundled [DM Sans](../../../public/home/OFL.txt) font. Set `FONT_PYTHON` to a Python interpreter with those font dependencies if it differs from the app's Python.

1. Start the loopback app with `PORT=4339 node --env-file=.env.sentry server.mjs` in one terminal. Omit the environment file if hosted tracing is disabled.
2. In another terminal, set `NORMALIZED_FILM` to the local 15-second normalized telephone film if the original movement project is unavailable. Use `node evaluation/delivery/demo/capture.cjs preview` to test the form without submitting it. The recorder permits requests to the loopback app only. The default work directory is the ignored `.local/walkthrough`. Keep it private. It contains the project access key.
3. Run `node evaluation/delivery/demo/capture.cjs capture` with an empty recording workspace or immediately after preview. This creates a real local project and runs the agent. The script records the status changes, plays the film and captures the suggestions. It never approves a line during capture.
4. Compare the suggestions to the film and verify the trace report. This upload had no lines to approve. For another run with a verified row, `node evaluation/delivery/demo/capture.cjs review N` takes its zero-based index and checks the original wording and timing before downloading the app's MP4, M4A and WebVTT. Review the captions and shot selection if the results differ.
5. Run `node evaluation/delivery/demo/compose.cjs render`. This writes a local MP4 in the private working folder and a sidecar caption file in this directory. Set `WALKTHROUGH` to choose another local MP4 destination. `compose.cjs check` after the preview makes a private, silent-guide rehearsal and starts no models.
6. To reproduce the updated edition using the original private workspace, retain the verified chapter files in `.local/walkthrough/parts` and the original retry outputs in `.local/walkthrough/direction`. Run `node evaluation/delivery/demo/compose.cjs update`. It checks the first upload’s review trace, the retry’s source and mix hashes, the single unedited line, the lift and the visual checks. It copies all eleven original chapter files and writes the new edition to `.local/walkthrough/updated.mp4` with `updated.vtt` in this directory.

Kokoro Michael voices the guide. Kokoro Heart reads the agent’s descriptions. The updated edition matches the guide level to the film. Every movie segment uses its full source soundtrack at normal speed and unity gain. The guide never speaks over them. Screen recording frames are held for legibility.
