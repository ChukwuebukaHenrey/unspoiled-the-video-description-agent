# Progressive description release check

December 20, 2026 · Unspoiled voice player

**Use the reviewed examples for the main demonstration.** Progressive narration is experimental. The real player can open a feature film, keep checking ahead through dialogue, queue spoken audio, clear it on rewind and stop sharing. An active visual scene can take much longer than playback on the workspace CPU. The model still misses meaningful events. No test establishes spoiler safety for all films.

## Release scope

The player opens a browser-playable movie locally. Only **Start descriptions** grants the workspace access to blocks of the movie, including its audio. The 40 MiB upload limit belongs to the separate short-clip editor. Streaming requests can transfer the whole movie and repeat portions after a seek. The server holds a 24 MiB block cache for each of up to three sessions and expires an inactive session after 90 seconds plus the cleanup interval. The player sends no user film to Kaggle.

An eight-second window becomes eligible when its start is less than 24 seconds ahead. The player aims to prepare two windows before starting automatically. A viewer can press Play during startup or select **Wait for descriptions** to pause at later buffer boundaries. The default skips late starts. The browser respects mute, volume, play speed, audio interruptions, seeking and cancellation. The server separately records generated cues and client-reported completions. A completed audio buffer does not establish that a person heard it.

The 4B model chooses silence, a cut, a description or an inspection. In the two-model configuration the 9B reviewer must independently agree on an inspected action. A fixed vocabulary excludes character names and unconstrained dialogue. It can still give a wrong physical description. Observation memory holds up to two changes for at most 16 seconds. Questions can refer to up to 128 completed descriptions from the current session. This limited memory does not establish character identity, track plot arcs across the film, or infer the director’s intent. Rewinding clears the old generation and its context. Automatically catching up preserves earlier completed lines.

## Real browser measurements

These are independent checks in Linux Chromium on the private preview. Timings include different background loads. Open the Sentry links with access to the Unspoiled project.

| Check | Observed result |
| --- | --- |
| Local file and seek | Opened the 384,258,272-byte feature in **/watch**, went directly to 5,288 s and returned to 5,278 s. The warm test sent 6,770,912 bytes before Stop. The first cleared interval after rewind started at 5,272 s. |
| [Cold start failure](https://chukwuebuka-henry.sentry.io/explore/traces/trace/f54a8442ac15451ab33b9e004c3079d8/) | A model HTTP 503 at startup consumed the final 3.84 s window. The player now distinguishes a failed check from an uneventful shot and waits for model readiness. Two consecutive inference failures stop analysis. |
| [Cold retest](https://chukwuebuka-henry.sentry.io/explore/traces/trace/b0a8bed5e7f34e4892b4bf8bf7dcf2bb/) | Ten readiness waits took 20.61 s. The 4B call used 523 input and 6 output tokens. The browser reached the end after 144.819 s with zero failures, classified a cut and issued no line. |
| [Dialogue excerpt](https://chukwuebuka-henry.sentry.io/explore/traces/trace/f94fde44f2d640e984961cd0a13ffe1f/) | The player started at 1,152 s. The first 16 s were ready after 8.072 s. Playback advanced 42.094 s in 42.942 s of wall time. Across 41 polls the minimum checked lead was 14.306 s. Nine windows lacked a usable speech slot. No visual call or new speech was needed. |
| [Initial bowl check](https://chukwuebuka-henry.sentry.io/explore/traces/trace/902ccf11d6a248ee9a0b2ebcc90a4e7d/) | Three samples crossed a cut. The model was quiet. The next window [timed out](https://chukwuebuka-henry.sentry.io/explore/traces/trace/1307703bd42e4ab09c4f649f4f574443/) even with a 180 s model timeout. |
| [Shot-aware trial](https://chukwuebuka-henry.sentry.io/explore/traces/trace/70621bad46c64d0b85781b63856080d7/) | The agent used frames at 124 s and 125 s and generated “A person takes a bowl.” Kokoro fit the line at 125.608–126.949 s. The model alone took 129.99 s with 515 input and 19 output tokens. The browser received the line after 141.827 s, then played it to completion once. The giver and preparation were missing. |
| Same question at three positions | “What just happened?” yielded [no bowl before the action](https://chukwuebuka-henry.sentry.io/explore/traces/trace/4d27e8f75b724a8289ff744505793d71/), [the exact generated line after it played](https://chukwuebuka-henry.sentry.io/explore/traces/trace/227dd53809754a748796ef9a00918676/) and [no bowl after rewind](https://chukwuebuka-henry.sentry.io/explore/traces/trace/d7b80723e7c946139872f6b370dd2c7e/). The question was typed with spoken replies off. |
| [Privacy control](https://chukwuebuka-henry.sentry.io/explore/traces/trace/d8a4b425b9b5429a896f182af54605e0/) | The voice API closed a real server session even while the browser’s usual stop request was held back. A separate [synthetic microphone](https://chukwuebuka-henry.sentry.io/explore/traces/trace/be58c44187ee429e8f9604c6c53d8282/) exercised speech recognition. No utterance can grant the initial movie permission. |

The release rerun opened the final section with [zero failures in 65.172 s](https://chukwuebuka-henry.sentry.io/explore/traces/trace/bac06c1780394979a234a599396bff85/). Across another 42.045 s of the same [dialogue segment](https://chukwuebuka-henry.sentry.io/explore/traces/trace/47f67aef97c64adcbcd569a0f69e0674/), initial preparation took 3.283 s and the minimum measured lead was 23.053 s. CPU load varied between runs.

## Release checks after restart

The final release review reproduced alternate video and audio tracks pointing to different content. The player limits description sharing to one playable video track with up to one audio track. It pauses playback when backgrounded, retries stale seeks, and keeps the stop control available during a seek while withholding stale evidence. New movie blocks wait during speech recognition.

The first cold restart exposed a [speech worker failure](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8ada945b34c84ef8b2330a606a3cac95/). A different Python version tried to load the native libraries on wake. After pinning Python 3.12 in the launcher, a [synthetic spoken stop](https://chukwuebuka-henry.sentry.io/explore/traces/trace/f0dae4327f8e4c99b281754d18746f54/) passed against a delayed test seek. No additional block left the browser. A separate [live server check](https://chukwuebuka-henry.sentry.io/explore/traces/trace/77626948de984df099e19046f5f1aa9b/) verified session closure while the normal release request was held back.

The restarted preview processed the [last 3.84 seconds of the feature](https://chukwuebuka-henry.sentry.io/explore/traces/trace/242b18ffc73041a99a4affb3767f37d5/) in 55.76 seconds from the browser start, with no failure and no spoken line. The [dialogue run](https://chukwuebuka-henry.sentry.io/explore/traces/trace/7974ae3cd5474f5398148781cd98bb71/) played 42.05 seconds with a minimum lead of 23.032 seconds and zero waits across 41 polls. None of the nine checked windows had a speech gap. A lead in that excerpt says little about speed when inference and narration are required.

## Transition into action

The standard player opened *His Girl Friday* at 43:36 with **Wait for descriptions** on. It checked 16 seconds in 4.195 seconds, played those 16 seconds, then paused once. Playing 32.602 seconds of film took 157.983 seconds after pressing Play. The audio clock confirmed one complete line, zero interruptions and zero late cues.

The [first visual decision](https://chukwuebuka-henry.sentry.io/explore/traces/trace/558d798861f741f99563276524c2fefc/) produced “A woman lifts a hand.” Playback at 43:57.736 matched the verified speech gap. A frame review confirmed the gesture, though by then the men had begun to turn. The [following decision](https://chukwuebuka-henry.sentry.io/explore/traces/trace/99a5a55a2c354d2bbc4d284ffdc6c21e/) classified a cut and missed the men approaching and leaning out of the windows. A successful trace can still hide missed action.

We asked “What just happened?” [before](https://chukwuebuka-henry.sentry.io/explore/traces/trace/fc8acf5d88ce40a295c59c1f5571d143/), [after](https://chukwuebuka-henry.sentry.io/explore/traces/trace/2bd5f81970c8470cb58c8a1d8d98a41d/) and [after rewind](https://chukwuebuka-henry.sentry.io/explore/traces/trace/048a892e03c043f2be6eee6b9a0a5be5/). Only the middle answer returned the gesture. It was almost ten seconds old. The player now dates a completed observation more than a section old when asked what just happened. We also fixed an extra section of waiting after the media clock stopped 25 ms past the buffer boundary. The new allowance only applies to refilling the buffer. Speech and question timing rules remain strict.

The [second run](https://chukwuebuka-henry.sentry.io/explore/traces/trace/1f774b73decf403aacd98f6923317efc/) overlapped cold model loading and the test suite. Playing 32.537 seconds took 250.186 seconds. The first visual decision included 34.68 seconds for readiness and 132.39 seconds in the model. The player again paused once, resumed, completed the same line at the same timestamp and [missed the next movement](https://chukwuebuka-henry.sentry.io/explore/traces/trace/07dc7e4fb8944686b6b8c0b73429b8fa/). The [answer](https://chukwuebuka-henry.sentry.io/explore/traces/trace/1488390ed9b74d1d9777736fe633a089/) now said the last description was about ten seconds old. The [rewind](https://chukwuebuka-henry.sentry.io/explore/traces/trace/340c8df4c76c4a53bfd873f3103a1f18/) removed that answer again. These results do not isolate the effect of the timing fix.

The two runs exposed a tracing bug. Counting only a moving playhead missed stalls because the browser had already paused itself. An in-memory Sentry transport test reproduces the 25 ms overrun and checks that a single pause affects only one window. We then verified the fix against hosted Sentry with a third run. A 32.502-second excerpt took 175.398 seconds to play, after initial preparation of 3.368 seconds. The same one line played, the next action was missed, and the answers correctly identified the old cue and cleared it after rewind.

| Agent span in hosted Sentry | Start | Browser waits | Held playback in this section | Missed deadline |
| --- | ---: | ---: | --- | --- |
| [Before](https://chukwuebuka-henry.sentry.io/explore/traces/trace/558d798861f741f99563276524c2fefc/) | 2,632 s | 1 | Field absent | False |
| [After](https://chukwuebuka-henry.sentry.io/explore/traces/trace/c544acb07c824011ab6603dab6bc9f1d/) | 2,632 s | 1 | True | True |
| [Next section](https://chukwuebuka-henry.sentry.io/explore/traces/trace/9d2f3ab624da465cbdbd7c6f968da0cb/) | 2,640 s | 1 | False | False |

The browser counter is cumulative. The last two columns describe the individual section. To verify in the Sentry events API, select the spans dataset and filter by the linked trace. Request the typed fields **tags[progressive.start,number]**, **tags[progressive.browser_waits,number]**, **tags[progressive.held_playback,boolean]** and **tags[progressive.missed_deadline,boolean]**. Untyped string lookups can return empty values. After film inference stopped, the editor workflow passed in 13.23 seconds under the original timeout. The complete app suite passed 537 tests with no skips or cancellations, followed by 30 accelerator checks. The accelerator checks exercise the bridge and runtime locally.

To reproduce the live test, run **npm run test:progressive:action** with APP_URL set to the loopback app and save the output in .local/progressive/movie-crossing.log. The [listening sample script](preview-action.mjs) checks the source, exact cue times, browser completion and dialogue gap before [reconstructing the voice](https://chukwuebuka-henry.sentry.io/explore/traces/trace/0aeb1cb720a54ae1b181a26c0ac243d6/). It removes the pause from the listening excerpt. Run CPU-heavy suites separately. During the concurrent test, one editor workflow reached its 60-second test timeout.

## Measured media stage

| Film | Runtime | Windows | Frames | Median and p95 per window | Windows over 8 s | With at least 1.5 s for speech |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [His Girl Friday](https://archive.org/details/HisGirlFriday) | 5,291.84 s | 662 | 1,985 | 0.960 s / 3.213 s | 0 | 62 |
| [Sintel](https://archive.org/details/Sintel) | 888 s | 111 | 333 | 2.933 s / 10.167 s | 15 | 101 |

These measurements cover FFmpeg and Silero with the local files. They exclude movie transfer, model inference, voice synthesis and browser scheduling. The feature-length pass used 874.822 s of sequential preparation. The [hosted sampling trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/090548d96c8945b49d14aa642b8c0b90/) contains 663 spans. The shorter film used 471.725 s, including 72 windows from earlier checkpoints and the final 39 in the [resumed trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/9746a6a0518a46458416e3e8e4225e9f/).

A fixed observation normally ends four seconds into a section. Synthesis requires a gap of at least 250 ms after that point, then tests the entire measured waveform with margins. Of the feature’s 662 windows, 460 could not meet even the first condition. The updated player bypasses inference in those windows and breaks the model’s continuity assumption across the unchecked footage. Earlier completed answers remain available. Among 20 independently selected action examples, one had a full second available. A hypothetical two-second observation would raise this to six, at the risk of missing the end of a movement. Speech detection can be wrong. A computed gap is not a human review of the soundtrack.

The separate shot-aware trial kept two or three observations in one probable shot. Across 48 manually inspected sample groups from Sintel, 32 fixed groups crossed an edit. The alternative crossed seven of 46 retained groups and withheld two. This measures sample selection. The live agent still missed the giver, and the [sitting trial](https://chukwuebuka-henry.sentry.io/explore/traces/trace/72583dffb403434a8b89be718c8d77cf/) chose silence. The trial remains off by default.

## GPU test boundary

Two private, free-only Kaggle notebooks were submitted with no sound, credentials, reference labels or user footage. The original short film job requested a T4 for 111 windows. A separate 662-window feature job included all 1,985 visual samples and the 3.84-second tail. The feature input used 256 × 192 JPEGs so the complete sequence fit one private notebook transfer. Both runs use the same bounded agent across all six trace segments. Neither notebook contains the later no-gap shortcut or the optional shot-aware sampler.

GPU status at the last recorded check was **queued for both jobs**. No GPU timing, accuracy or real-time claim follows from the local media results. The [operator guide](kaggle.md) covers collecting the original reports, validating trace parentage and token counters, synthesizing accepted lines, checking overlap and scoring deadlines. The combined timing is a projection. The actual player runs on the workspace CPU.

## Verification

Run **npm test** for the full set or **npm run test:progressive** for the fast path. Browser checks use the Playwright installation in evaluation/accessibility. Set APP_URL to the local server. Run **npm run test:progressive:browser**, **npm run test:progressive:revoke** and **npm run test:progressive:dialogue**. The browser timing and interruption suite uses controlled replies and audio on keyboard and touch profiles. The separate live runs invoke the server directly. Neither emulation verifies Windows Narrator, Android TalkBack or comprehension by blind listeners.

A two-hour synthetic replay exercised 900 sections, 47 cuts and 111 inspections with at most two remembered events and 148 bytes of serialized observation state. A second integration check used a generated moving MP4 and the real HTTP bridge, FFmpeg and timing policy with a deterministic observer and tone. These tests validate transport and state handling. They do not measure the model’s visual accuracy.

For the shot experiment, start a private server with **UNSPOILED_SHOT_TRIAL=1**, then run **node evaluation/progressive/shot-live.cjs** against that server with the pinned sample available. The [listening sample generator](preview-shadow.mjs) uses the unedited shadow observations from a separate pass, renders the same Kokoro wording again, checks the duration against the measured gap and combines it with the original movie audio.

His Girl Friday (1940), Columbia Pictures, directed by Howard Hawks. US public-domain [source information](https://commons.wikimedia.org/wiki/File:His_Girl_Friday_(1940).webm). The film and private test frames are excluded from the submission. Sintel © 2010 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The excerpt was trimmed and mixed with synthetic audio description.

## December 21 update

At 03:12 UTC both private Kaggle jobs still reported `QUEUED`. The service
returned no reason or start time. The [Modal alternative](modal.md) adds
a private per-request benchmark that includes the network trip in model
latency. Both inputs passed the checksum check. A rehearsal with simulated
responses covered all 773 windows and 12 trace segments locally. That
exercise checked transport and trace structure. A separate CPU check
using the first six real Sintel windows returned six responses in 461.4
seconds for 48 seconds of footage. Regression tests overlapped the CPU
run, so this is an integration check with contention. No CPU speed
comparison should use it as an isolated measurement.

Modal account authorization, the
owner's out-of-pocket limit check, real L4 inference and the corresponding
hosted traces remain pending.
