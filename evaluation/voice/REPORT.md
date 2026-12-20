# Voice player verification

This report covers the first player release. See [conversation and scope verification](COMPANION.md) for the expanded player, regression results, privacy checks and traces.

The new **/watch** page accepts a single spoken or typed English command at a time. The microphone requires an explicit gesture. For example, press **Alt + M**, allow access, and say “Play the telephone” after the tone. Use **Escape** to cancel. The first skip link on the player goes directly to the microphone.

## What ran

The full project suite passed 287 tests with none skipped. Both synthetic voices passed all four direct transcription checks each. The browser tests below exercise different layers of the app.

The browser used Chromium on Linux with the Playwright Desktop Edge profile for Windows keyboard and forced colors, plus the Pixel 7 profile for Android touch. These are emulations. Neither Windows Narrator, NVDA, Android TalkBack, iOS VoiceOver nor physical devices were available. A virtual screen reader exercised the home page and microphone links. A human listening session is still needed to evaluate the clarity of prompts, pronunciation and audio balance.

* All eight microphone turns succeeded. Each profile selected and played *The telephone*, paused, went back five seconds and answered “What just happened?” during *By the fire*. Chromium received prerecorded synthetic speech as its microphone input. The actual app captured PCM, ran Whisper, chose tools, changed playback and played the Kokoro answer. No transcript was substituted for audio.
* On mobile the test deliberately blocked automatic reply playback. **Hear reply** played the answer once before the film resumed. A paused film stayed paused. Denied microphone permission and cancellation during a pending permission request left the controls usable.
* Keyboard, touch, seek boundaries, the local MP4 file chooser, muted spoken feedback and 44-pixel primary touch targets passed. The player had zero violations in the automated axe checks. Both forced-color palettes passed direct contrast measurements. Video captions require manual assessment.
* The local movie test withheld the image when permission was off and for “What happens next?” even with permission enabled. An eligible visual question at 21.3 seconds sent one JPEG up to 448 pixels on its longest side. The agent identified a bowl. Request inspection showed no filename or video upload. A backward seek cleared the later answer and a separate test discarded a delayed reply after seeking.

## Evidence and corrections

1. Whisper sometimes transcribed “What just happened?” as “Which just happened.” Only whole recap phrases qualify for that correction. Playback commands still require explicit matches. The UI preserves the original transcript.
2. At 19 seconds, the agent cannot yet verify the handoff. At 21.037 seconds the receipt line has finished. The 22-second recap says “He offers it to her. She takes the bowl.” Rewinding to 12 seconds gives “He crouches by the fire.” A direct question about what she holds can reuse the completed receipt for two seconds. It makes no claim about her still holding it later.
3. The first visual pass described a person lying down in the meadow and a seated person in the telephone scene. General still-image answers now use a restricted subject and optional visible detail, with an explicit uncertainty choice. The retest at two seconds identified a rabbit and butterfly. At ten seconds in *The telephone* it identified a person and omitted the posture. These are regression cases, not an estimate of accuracy on arbitrary films.
4. One cold CPU run timed out at 45 seconds. The model now has a 60-second limit, subject to the overall turn deadline. Pending turns give a progress cue and can be cancelled. Visual inspection is still slow.

## Sentry evidence

The workspace received successful Sentry transport responses for 17 distinct traces from the final microphone and scene runs. The two spoken recaps and the local still were read back in the hosted project. Links require project membership. Times below are server durations from the completed run. The microphone recording interval and playback of the reply are additional.

| Case | Server time | Result |
| --- | ---: | --- |
| [Desktop spoken recap](https://chukwuebuka-henry.sentry.io/explore/traces/trace/26b0c61c24d149ddbae4a9ba88868e9a/) | 5.85 s | Transcription, cutoff, narration answer, speech and player acknowledgement |
| [Mobile spoken recap](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3990e8e7ddc34073a0808085ccbffd82/) | 3.48 s | The automatic reply was deliberately blocked. The browser test confirmed manual recovery |
| [Future question](https://chukwuebuka-henry.sentry.io/explore/traces/trace/0b29bc3df380450a98cad47fad56e0f7/) | 1 ms | Declined without requesting an image |
| [Recent item](https://chukwuebuka-henry.sentry.io/explore/traces/trace/2e3a6b2583f34de0af7b41490e9556b0/) | 6 ms | Used narration, typed input and spoken feedback off |
| [Local still](https://chukwuebuka-henry.sentry.io/explore/traces/trace/509baacd71ea4b099b911901eb2d9fd5/) | 50.97 s | Linked permission and image turns, bowl identified, 251 input and 11 output tokens |
| [Meadow](https://chukwuebuka-henry.sentry.io/explore/traces/trace/e3c279d2f15d4e3bae18ba05a35281ba/) | 42.33 s | Rabbit and butterfly |
| [Telephone](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8218a3ce726c4ecd9d4f2c711afada84/) | 29.96 s | Person |

Sentry records model identifiers, token counts when supplied by Qwen, durations, actions, evidence sources, failures and player outcomes. The app sends command audio or text to the workspace for processing. Sentry receives no question, reply, filename, media bytes or raw transcript from the voice tools. A one-use, short-lived ticket carries a turn across the frame request and player acknowledgement. Early cancellations, manual controls, microphone failures and recovery attempts can have separate traces. The development server samples all traces. Production uses the existing sampling policy.

## Repeat the run

Use the dependencies in the [main README](../../README.md), including FFmpeg, the Kokoro Heart files and local Qwen3-VL 4B with its vision encoder. Install the [Whisper worker](asr.md) and the accessibility test dependencies. The microphone needs localhost or a secure HTTPS page. All browser tests use a loopback server and Chromium. Set CHROMIUM for a nonstandard executable path. Start the demo from the repository root.

```sh
npm ci
npm ci --prefix evaluation/accessibility
bash evaluation/voice/asr-setup.sh
npm run demo
```

In a second shell, use the same port as the server. The default is 4317. The test run here used 3000. A locally configured SENTRY_DSN enables hosted tracing. Without one, the app keeps development spans in the ignored .local folder.

```sh
export APP_URL=http://127.0.0.1:4317
npm test -- --test-concurrency=1
PYTHONPATH=.deps python3 -B evaluation/voice/asr-samples.py
node evaluation/voice/asr-check.mjs
npm run test:voice:browser
node evaluation/accessibility/scan.cjs
```

## Native device checklist

Try the same commands with a person's voice in a quiet room and with the film audible. On Windows, test Edge with Narrator or NVDA. On Android, test Chrome with touch and TalkBack. Check the microphone permission prompt, cancellation, Bluetooth output, OS file selection, the moment the film pauses, and whether the reply overlaps dialogue or another reader. Repeat after denying permission and with **Speak replies** off. The device file picker can require a tap or keypress. A personal video has no generated narration history in this player. Use **Describe a clip** separately to create a track.
