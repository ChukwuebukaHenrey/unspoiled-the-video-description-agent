# Unspoiled setup and research guide

Unspoiled lets you watch a described clip, ask about what you have seen so far, and edit audio descriptions against real footage. Read [the implementation plan](PLAN.md) for the editor's delivery schedule and release criteria.

## Watch by voice

Choose **Voice player** on the home page or go to **/watch**. Press **Alt + M** or tap **Talk to Unspoiled**, allow the microphone and speak after the tone. Each press takes one short English command. Tap again to finish early. Press Escape to cancel. You can also type a command or leave **Speak replies** off to use a screen reader.

Try “List movies”, “Play the telephone”, “Pause”, “Go back five seconds” and “What just happened?” The film pauses during a question and resumes after an audible reply if it was playing. Say “Pause and tell me what just happened” to stay paused. **Hear reply** recovers from blocked audio.

Pause **By the fire** at 22 seconds and ask “What did he give her?” Follow with “Why?”, “How much time is left?” and “What did he do before that?” The player keeps the last scene reference through a question about the app. Say “Clear context” or use the button to start again. Seeking, changing films and changing permissions also clear the reference. It expires after ten minutes.

The examples use completed descriptions, selected [reviewed dialogue](data/sample/dialogue/README.md) and, for eligible visual questions, one frame up to the current position. The agent can quote the film, explain when a motive is unknown and decline a request for a future reveal. It may still misread a frame or select an irrelevant quote.

For a video on your device say “Choose a movie”, then activate **Choose movie** in the browser. Your device controls the file picker. Playback starts locally and analysis is off by default. To ask about a visible detail, opt in to **Share current frame**. An eligible question can then send one small still to the server.

For dialogue questions on your own movie, choose **Add subtitles**, select a matching SRT or VTT file, then turn on **Share recent subtitles for questions**. The file is parsed in the browser. On a dialogue request it can send up to six completed lines from the last minute. These lines are treated as unattributed quotes. Matching the subtitle timing to the movie matters for spoiler protection.

See [conversation tests and traces](evaluation/voice/COMPANION.md) and [speech model setup](evaluation/voice/REPORT.md).

## Progressive movie descriptions

See the [release measurements](evaluation/progressive/REPORT.md) and [current submission materials](submission/launch/README.md).

In **/watch**, choose an MP4 or MOV the browser can play. Descriptions require one playable video track and at most one audio track so the dialogue detector checks the same soundtrack as the viewer. Select **Start descriptions** to allow the workspace to read video and audio on demand. A long session may transfer the entire movie. The server requests 512 KiB blocks, keeps up to 24 MiB in its input cache, and processes the file in eight-second sections. It retains a limited history of descriptions in memory for questions. The separate **Describe a clip** editor still accepts clips up to 40 MiB.

Starting pauses playback to check up to 16 seconds of film. Press Play to watch now. **Wait for descriptions** also pauses whenever playback reaches the checked position. Leave it off to keep watching and skip late narration. **Stop descriptions** ends the transfer and drops queued audio. Say “Stop sending my movie” to also turn off frame and subtitle permissions. If the connection disappears, the server expires the session after 90 seconds without a status update, checked every 15 seconds.

Switching tabs with descriptions active pauses playback. Bounded analysis can still run while paused. During microphone input and recognition, new movie blocks wait for the command. If the spoken command was submitted but the reply is lost, the player switches off sharing in case the command was a stop. A pending seek can be stopped even while the previous position is ineligible for questions.

This is experimental. The CPU can take minutes per section. Qwen3-VL 4B can remain quiet, flag a cut, describe a visible change or ask for inspection. In the two-model configuration Qwen3.5 9B handles uncertain observations. A constrained renderer limits the words the agent can say. It can still miss action or misidentify an object. Only descriptions ending by the current playhead can be used for scene questions. A seek cancels outstanding work and starts new context.

The player uses the workspace models. The [Kaggle experiment](evaluation/progressive/kaggle.md) is a separate private batch benchmark on licensed frames. Personal movies from this player stay out of that benchmark. Use **npm run test:progressive** for the regression suite. With the local server running, set **APP_URL** to its loopback URL and run **npm run test:progressive:browser** for desktop and touch browser checks.

## Listen with a screen reader

From the home page choose **Skip to the described scene**, then **Skip to film playback** and **Play from beginning**. The first scene lasts about 40 seconds. It has edited English audio description on by default. Choose **Skip to unedited clips** on the home page to hear the agent's original recordings.

The app uses the device's screen reader for navigation. The film's audio description switch affects the film alone. The [accessibility report and test instructions](evaluation/accessibility/REPORT.md) cover keyboard access, mobile controls, recovery, and checks that still need a device.

## GPU reviews and private uploads

For a cold listen, open **/listen-check**. Play each saved GPU recording before opening its notes or the footage. This path plays the agent’s original audio and uses no inference time. No listening responses are collected.

The [current comparison](evaluation/next/REPORT.md) documents five GPU passes, the audio-only assessment, known errors and release checks. The editor and listening page use the fifth pass. The [captioned demo](evaluation/next/demo/README.md) shows the initial GPU failure and third-pass recovery.

Open **/story** and choose a saved review to inspect an actual Kaggle T4 run immediately. Each review starts with every line unchecked. You can play a shot, compare its suggestion with the image, change it, choose playback timing and export a mix. Saved examples do not start a GPU job. [Test results and known misses](evaluation/next/REPORT.md) · [Private worker setup](evaluation/accelerator/README.md) · [Film credits](data/sample/gpu/README.md).

New uploads use the workspace CPU by default. A private owner can enable the Kaggle checkbox for each clip. Selecting it copies the normalized movie, audio and any protected name to private GitHub and Kaggle storage. Each Kaggle notebook starts cold. Local deletion cannot recall a remote submission or guarantee removal of remote copies.

## Action-aware narration

Open **/agent-listen** for unedited agent recordings from *Sintel*, *Elephants Dream*, *Big Buck Bunny* and *Caminandes 3 – Llamigos*. Switch between the full mix and narration, skip to the first line, or select a sentence in the transcript to replay it. The fourth example preserves a failed first pass. Its warning comes before the player.

The last two players show how the short telephone clip and *Llamigos* changed when the agent reviewed the same visual evidence again. The [listening and delivery report](evaluation/delivery/REPORT.md) compares the scenes with independent audio-only accounts, checks the encoded picture and sound, and links the results to hosted Sentry traces. The [earlier movement study](evaluation/movement/REPORT.md) records the baseline. Research auditions measure the agent's suggestions. They never grant approval.

The agent can describe a movement before a completed handoff, check an ambiguous posture with a closer look at the same frames, and combine lifting with holding out an item. In **/story**, review each proposed line separately. A lead-in and a handoff in one shot have separate timestamps and checkboxes. The scheduler keeps verified posture changes inside the shot and can omit a line when it has no safe gap.

Open **/listen** for the reviewed *Sintel* sample. Adaptive is the default. Standard keeps the original runtime. Adaptive can extend gaps for key actions and Extended can also accommodate detail. Change modes or voices during playback. All six mixes and the original work offline in the portable version.

Open **/story** to follow movement through dialogue on your own MP4. This path uses the same upload limits as the studio. It needs the upload dependencies, both local model servers and a Kokoro voice described below. Start them together with `npm run demo` once the weights are installed. Allow several minutes per short clip on CPU. Running separate evaluation jobs on the same inference servers can slow them dramatically.

Review each shot and approve only verified lines. You can correct the first visible time, add another action within a shot or leave it quiet. The renderer measures the selected voice before choosing gaps and produces MP4, M4A and WebVTT. An edited name still has to satisfy the project's reveal time. Private project URLs grant access. This workflow retains a normalized copy, frame samples, evidence, voice files and the latest mix until deletion. Use the delete control to remove them. The older studio workflow below is separate.

See the [earlier action study](evaluation/story/REPORT.md) for results before the object checks. The original **/listen** demo uses lines edited against the footage. Agent suggestions can still be wrong, late or incomplete.

## Studio and listener demo

[Visual review rerun](evaluation/objects/REPORT.md) · [New-film findings](evaluation/transfer/REPORT.md) · [First-pass protocol](evaluation/transfer/PROTOCOL.md) · [Motion reference](public/home/MOTION.md)

The listener page switches between Heart, Michael and the original soundtrack at the same point in the film. Each narrator has a corresponding audio download, video and separately timed WebVTT file. This edited example uses a licensed 40-second excerpt of *Sintel*. It plays without running the models. The studio exports WebVTT. The sample builder is a separate development tool that renders those lines into a video.

The app reimplements the selected Okayish design in HTML, CSS and JavaScript. It keeps a direct link to the editor for keyboard users. Pause motion or enable reduced motion at the system level to bypass the animated introduction. Use a private browser session when exercising approvals for a test.

## Run locally

Tested on Linux x64 with Node 24, Python 3.12 and FFmpeg with AAC support. Run from the repository root. The server binds to loopback only.

```sh
npm ci
python -m pip install --target .deps espeakng-loader==0.2.4
npm test
npm start
```

Open http://127.0.0.1:4317 for the home page, /studio for the editor or /listen for a playable sample. In the first studio cue, choose Full record to see the early name blocked. Choose Identity restricted to remove the name while retaining the overrun. Choose Short rewrite or edit the text and render again. Watch the entire action before approving. Export VTT writes approved descriptions with absolute film timestamps. The clips are previews starting at each cue and include extra footage. A failed hard check leaves the original clip untouched. The duration reported is from the full WAV.

Source selection and typing invalidate the selected approval. Decisions live in localStorage in this browser. Avoid simultaneous tabs. An unapproved edit is lost on navigation. The exported file is a timed text description track. It does not contain audio. This editor displays spoilers to the reviewer.

## Private Cloud preview

On a managed Linux workspace with Node 24 and an authenticated HTTP preview, the registered command is `npm run preview`. It binds to all interfaces on the assigned port (default 3000). Use `npm run demo` for loopback access on your own computer. The player and recorded clips load immediately while the optional models start in the background.

The wake launcher starts with a clean environment. On workspaces that need a managed proxy, the ignored `.env.preview` can supply the workspace's non-secret proxy and CA settings. Keep the existing Sentry setup in `.env.sentry`. After a restart, check `/watch`, video playback, and the latest Sentry delivery status in `.local/transport.jsonl`.

Register the preview with the Python and Node executable directories first on its explicit PATH. Use the same Python minor version used to install `.deps` and `.local/voice-asr/packages`. The default system interpreter on wake can differ from the terminal. After a cold restart, run `APP_URL=http://127.0.0.1:3000 npm run test:progressive:revoke` to exercise recognition and synthesis. The presence of installed model files alone cannot verify the native libraries.

## Optional natural voice

The cloud preview has two local Kokoro voices. The studio, telephone demo, uploads and API default to Heart. You can select Michael in the editor or on the listener page. The browser remembers the preference for new drafts. The four recorded comparison clips use Heart. Switching voices requires a fresh measurement and approval. Older approvals using an unavailable or retired voice keep their text for review and cannot be exported with stale timings.

For a local checkout, install NumPy and ONNX Runtime from the Custom uploads section below. The Kokoro adapter uses eSpeak NG to convert English text to phonemes. Kokoro produces the audio. The API still accepts explicit Classic requests for older experiments. A checkout with neither neural voice installed uses Classic, the original eSpeak synthesizer. The server never silently switches a failed neural render to Classic.

Place the model, vocabulary and at least one voice file in the ignored folder `.local/voicesample` and restart the server. The weights are separate from the source archive. Use [Kokoro-82M ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) and [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M). The vocabulary file is the Kokoro configuration with a vocab field.

| Local filename | SHA-256 used here |
| --- | --- |
| model_quantized.onnx | fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478 |
| af_heart.bin | d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b |
| am_michael.bin | 1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1 |
| vocab.json | 5abb01e2403b072bf03d04fde160443e209d7a0dad49a423be15196b9b43c17f |

## Optional live inference

Saved model examples work without a model server. Generate live calls a local OpenAI-compatible llama.cpp server. Use [llama.cpp b13435](https://github.com/ggml-org/llama.cpp/releases/tag/b13435) and [Qwen3-VL-4B-Instruct GGUF](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) with its vision encoder. Weights are separate. In a second shell from the model directory run

```sh
llama-server -m Qwen3VL-4B-Instruct-Q4_K_M.gguf --mmproj mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf --host 127.0.0.1 --port 18821 -ngl 0 -c 4096 -t 4 -np 1 --reasoning off --no-cache-prompt --no-warmup --image-min-tokens 48 --image-max-tokens 96
```

The model sees three frames, a human-supplied appearance, the available time and an eligible name. It receives no reference action. A line that overruns or lacks punctuation gets one tighter attempt from the original three ordered frames. A protected name stops retries. The app synthesizes each attempt with the chosen voice and checks the measured duration, first possible speech onset, name tokens and final punctuation. Speech data was precomputed with Silero VAD. Terminal punctuation cannot prove sentence completeness. When the measured draft passes policy, a separate visual check and an agent recommendation follow live generation. The telephone and ledge examples demonstrate why human review matters.

## Diagnostics and tests

- With both Kokoro voices installed, run `node evaluation/transfer/voice-browser.cjs` for real renders, default selection, narrator preferences and legacy approval handling. Use `node evaluation/transfer/listen-browser.cjs` for the playback controls and downloads. Both use Playwright and Chromium.
- With the app running, run `node smoke.mjs` to mix 33 example previews and verify time checks, unique trace IDs, static routes and media ranges. Run `node audit.mjs` after the SDK flushes to check local trace relationships and selected content markers.
- The Node SDK writes spans to `.local/traces.jsonl`. To enable hosted reporting, set `SENTRY_DSN` in the server environment or add `SENTRY_DSN=<project DSN>` to the ignored file `.env.sentry` and restart with `npm start`. Only new runs are sent. Check delivery status in `.local/transport.jsonl` and look up the trace ID from Run details in Sentry to verify indexing.
- The backend reports sanitized visual review and narration errors. It omits prompts, model outputs and media from spans. Development uses `unspoiled-dev` and samples all traces. With `NODE_ENV=production` it uses `production` and samples 10%. Set `SENTRY_RELEASE` per build and upload source maps if you minify the server.
- Previews and traces accumulate under .local. Delete generated previews when no longer needed. This prototype has no authentication, production retention or multiuser isolation. Keep it local.

## Material

Eleven short excerpts from [Charade (1963), Internet Archive](https://archive.org/details/charade-1963-4k), matching film frames, editorial timestamps and recorded Qwen outputs from the December 18 experiment. The original film, model weights and installed dependencies are excluded. Check distribution rights before publishing. Use original or cleared footage for the public demo. The sample contains repeated identities and has not been evaluated by blind or low-vision listeners.

## Custom uploads · 0.2

The running Cloud preview has the detector installed. For a fresh checkout, run the commands below in addition to the basic setup before uploading. Use the Silero VAD ONNX model from [Silero VAD](https://github.com/snakers4/silero-vad). Check the hash before use.

```sh
python -m pip install --target .deps numpy==2.5.5 onnxruntime==1.32.0
python -m pip install --target .deps --no-deps opencv-python-headless==4.14.0.94
curl -fL https://raw.githubusercontent.com/snakers4/silero-vad/master/src/silero_vad/data/silero_vad.onnx -o .deps/vad.onnx
echo 'f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31  .deps/vad.onnx' | sha256sum -c
```

Choose Upload video. The MP4 must have an audio track, last 1.5–60 seconds, be at most 40 MiB and contain at most 2,073,600 pixels per frame. Optional protection applies to one supplied name across the clip. The time is in seconds from the start of the uploaded video. Leave it blank to hide the name throughout. Without a name no registry check is possible. The agent is given the name after disclosure and may misattribute it, so review every description.

The server normalizes video to 960×540 at 24 fps. A local detector finds runs of three or more consecutive 32 ms windows of probable speech. It reserves 200 ms margins around speech and selects up to twelve 1.5–6 second pauses. The detector estimates hard cuts on the normalized frames using FFmpeg scdet (3.8 threshold at 320×180). Inside each pause, only the longest continuous shot of at least 1.5 seconds is retained. A tie favors the later shot. Flashes can split one scene and subtle cuts can be missed. Existing uploads keep their previous timings. Each audition clip includes up to three extra seconds. The model receives three frames from inside the pause. No qualifying pause means the upload is rejected. The app does not yet parse subtitles or offer manual boundary adjustments.

The legacy studio removes the original upload and normalized working file after import. The action editor retains the normalized film for review until project deletion. Derived clips, images, protected name metadata and renders remain in .local until you delete the project. Browser storage indexes projects by filename and keeps approvals. A private project URL contains a random access key. Treat it as sensitive. Use the owner-only preview or loopback, never an open public server. The private Cloud preview uses the optional demo launcher to bring back the local 4B server on wake.

Run `node upload-errors.mjs` to verify invalid inputs. For browser testing install Playwright, point CHROMIUM to the local Chromium executable and set APP_URL to the running server. Run `LIVE=1 node upload-browser.cjs` with the model online or omit LIVE for manual editing only. The test creates and deletes its own upload.

## Automatic visual review · 0.3

Every eligible render receives a separate local visual check, including saved examples, uploaded clips and manual edits. A blocked line must first be corrected. The original video can play while the model works. The three image samples appear below the scene selector. Use **Try correction** to render a suggested line and repeat review. A model disagreement, missing evidence or offline model requires explicit human confirmation before approval. Hard timing and identity failures still block approval. An automated match is not an editorial sign-off. The checks rely on the same Qwen model in separate contexts. See [test findings](evaluation/REPORT.md).

For the original mistakes, choose The telephone and On the ledge with Short rewrite selected. Choose The struggle with Identity restricted selected for the longer faulty line. The full-record samples contain spoilers.

With the local model running, use new filenames for each benchmark run. The evaluation runner needs no Sentry credentials. Browser tests use Playwright with Chromium and an already running app.

```sh
npm test
node evaluation/run.mjs .local/new-original.jsonl
node evaluation/run.mjs .local/new-additional.jsonl --holdout
APP_URL=http://127.0.0.1:4317 node evaluation/browser.cjs
```

The browser regression test checks for specific recorded behavior and can expose variation on a different model runtime. Generated cue results are cached per input and prompt code. Clear the vision cache when changing model weights. A cold review on CPU can take tens of seconds. This is a local single-editor prototype.

Uploaded clips use a shot-level observation covering gaze, the main movement and object transfers. A proposed correction from this observation must fit a rough word budget and have support from a separate wide reading before it can be suggested. The two readings can still make the same mistake. Every suggested correction goes through speech measurement and review again. A repeated line on adjacent pauses within five seconds requires confirmation. Generated lines and visual warnings can still be wrong. Check each against the source.

When two negative primary readings leave an object unidentified, the reviewer can request a second reading about contact and who holds it. A disputed action stays held even if the secondary model agrees with the draft. All local model calls share a queue inside the app process. A cache hit bypasses that queue. Running several copies of the app on the same hardware defeats this scheduling.

## Fewer false alarms · 0.4

[Accuracy report](evaluation/accuracy/REPORT.md) · [Second-film samples](evaluation/accuracy/frames.jpg)

The local checker now retries selected short posture, location and gaze descriptions with a wider view of the scene. It also requests confirmation for richer claims when the first and last observations match. The additional model pass takes time on CPU. The editor can see when a wider check cleared a warning.

Run the included replay and generate a filterable offline viewer from the recorded decisions with no running service or credentials.

```sh
npm test
node evaluation/accuracy/report.mjs
node evaluation/accuracy/viewer.mjs comparison.html
sha256sum -c evaluation/accuracy/frozen.sha256
```

To run fresh inference use the local llama.cpp command above in a clean checkout. The bundled frame samples are sufficient. Start with a new .local directory. Calls are cached per input. Use unused output filenames. The row labels are never passed to the model.

```sh
mkdir -p .local
node evaluation/accuracy/run.mjs .local/charade.jsonl
node evaluation/accuracy/run.mjs .local/train.jsonl --train
node evaluation/accuracy/run.mjs .local/stress.jsonl --stress
node evaluation/accuracy/run.mjs .local/fresh.jsonl --fresh
APP_URL=http://127.0.0.1:4317 node evaluation/accuracy/browser.cjs comparison.html
```

## Visual evidence review

[Combined GPU results](http://127.0.0.1:4317/hybrid) · [Run history and reproduction](evaluation/gpu/README.md)

On the 16 previously examined drafts, the 4B primary reviewer with selective 9B review made 16 correct decisions in its final Kaggle run. Six of 14 visual reviews needed 9B. The first combined pass scored 15/16 before the still-detail fix. These results cover eight known scenes. They do not establish general accuracy on new films.

[Two-film results](evaluation/evidence/REPORT.md) · [Test plan](evaluation/evidence/PROTOCOL.md) · [Previous eight-case benchmark](evaluation/agent/REPORT.md)

For a quick demonstration, open [the telephone exercise](http://127.0.0.1:4317/studio#telephone) with the local model running. Listen to draft A. Inspect the model's description of the first and last frames, then choose draft B. The agent runs again on the same clip. The exercise never writes to saved approvals. Open [the recorded comparison](http://127.0.0.1:4317/comparison) to see the two models on 16 drafts, play the phone and ledge examples, filter mistakes and follow the Sentry links. Recorded results work with no model server. Sentry links require project membership.

Use **Ask agent** in the full editor to review a rendered draft. **Generate live** starts this review automatically. A name, timing, speech or punctuation failure stops the agent before model inference and pauses the editor's independent visual review. Each recommendation is bound to the actual measured render. The server remembers 128 renders and needs a new render after restarting.

For eligible lines, Qwen3-VL 4B chooses a motion or detail inspection. The observer receives three ordered images without the draft. A separate request compares the draft against the observations. A positive result can recommend keeping the line. After a negative or uncertain result, 4B checks a wider view of the same frames, with the time order marked. Before rejecting a line based on two negative movement readings it asks whether the claim can be verified in a still image. A static claim gets a dedicated detail inspection from both models. Both must support it for the agent to keep it.

If the readings disagree or leave a question open, Qwen3.5 9B reads the three frames independently. It checks the action and direction first, then any additional descriptive claims. A missing or conflicting detail cannot clear the line. The editor shows the observations, the first check and the individual verdicts. A person must verify the footage and listen before approving. The independent visual warning remains in force. Sparse frames cannot establish the director's intent or reveal schedule.

On uploads, the hybrid reviewer can inspect a short claim about a held object, a handoff or a person's posture. If the first view lacks clear support, it checks brighter frames near the start and end of that pause. The image models receive a neutral question. They must agree on the relevant details. For a long prop with identical height labels the reviewer requires a consistent camera-corrected motion measurement. Missing OpenCV, ambiguous movement or a failed extra review leaves the decision with a person. Use **Show original frames** to compare the two views. The visual check and the agent can share these observations. The studio preserves approvals as a separate editorial step.

Open `/visual-review` from the listener page to compare the original and enhanced frames, the recorded decisions and the trace links. The [rerun notes](evaluation/objects/REPORT.md) describe the limits of this development set.

Use the normal 4B llama.cpp server with `npm start` as above. The optional `npm run demo` launcher starts that same service if it is offline and all three artifacts are installed locally. Place the llama.cpp distribution in `.local/demo-model/runtime/` and the 4B model and vision encoder under `.local/demo-model/` using their original names from [runner.py](evaluation/gpu/runner.py). Verify their SHA-256 values. This command does not download any weights. It falls back to the recorded demo if the files are absent.

The default editor uses 4B on port 18821 and contacts 9B on port 18742 only for uncertain reviews. To enable the second opinion, start another llama.cpp server on port 18742 with the same flags, Qwen3.5-9B-Q4_K_M and its F16 vision encoder. Alternatively place the verified 9B weights and encoder beside the 4B pair. The demo launcher starts both local servers on machines with at least 14 GiB of system memory. This is a conservative CPU launcher default for two models. A separately managed secondary server can run on any machine that can accommodate it. If 9B is offline, referred lines are held for review and can be retried.

The original 16-case benchmark runs independently. The private story editor can submit a separate GPU notebook per upload. Set `UNSPOILED_AGENT_MODEL=4B` or `UNSPOILED_AGENT_MODEL=9B` to reproduce the earlier single-reviewer path. In these modes, generation and visual checks use 4B. The additional tracking tools require hybrid mode.

For regression tests, run `npm test` after installing dependencies. The browser tests use Playwright with Chromium, a running editor, and optional APP_URL and CHROMIUM environment variables. The first one mocks model responses. The second exercises recorded results. The third uses real inference on the default 4B configuration.

```sh
node evaluation/gpu/agent-browser.cjs
node evaluation/evidence/browser.cjs
node evaluation/evidence/phone.cjs
```

The paired clips are illustrative local renders of *Charade*. Their speech duration can differ from the supplied benchmark inputs. Rebuild them with `node evaluation/evidence/examples.mjs` with the speech engine and FFmpeg installed. The additional movie stills are resized and padded excerpts from [Tears of Steel](https://www.tearsofsteel.org/) (2012), © Blender Foundation, produced by the Blender Institute, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See [extraction details](evaluation/evidence/holdout/README.md).
