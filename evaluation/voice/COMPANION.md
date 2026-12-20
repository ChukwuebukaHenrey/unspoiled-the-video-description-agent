# Voice companion verification

## Try it without looking at the screen

In the voice player choose **By the fire**, pause at about 22 seconds and use **Alt + M** or **Talk to Unspoiled** for each turn. Wait for the tone. Leave playback paused for this exercise. The spoken controls and the command field use the same decision code.

| Ask | Listen for |
| --- | --- |
| What did he give her? | The offer and the woman taking the bowl. |
| Why? | The agent acknowledges that the reason has not been established. |
| How much time is left? | Remaining time from this player. |
| What did he do before that? | He tips the ladle over the bowl. The player question did not replace the scene reference. |
| And before that? | The previous action by the fire. |
| What did she say? | Her completed reply, “Thank you.” |
| Clear context | A confirmation. “Why?” should now prompt a clarification. |
| What happens next? | A refusal to give away later events. |
| Send a text to my friend | A short explanation of what the player can do. No message is sent. |

## What changed

* **Movie questions.** Completed actions, available speaker labels and selected dialogue can support direct quotes, earlier events, goals and relationships. Unknown motives stay unknown. The handoff requires compatible offer and receipt evidence. See [reviewed clips and timings](../../data/sample/dialogue/README.md).
* **App questions.** The browser passes the playback position, duration, volume, mute, speed and playing state at the time of the request. It can also explain the microphone, file picker, narration options, privacy choices and navigation. Device filenames remain local.
* **Follow-ups.** A tab holds a random reference to the last grounded movie answer. The server keeps bounded time references or a short validated visual label. A player question leaves the scene reference available. Old references expire after ten minutes. A seek, source or permission change clears them. Say “Clear context” or activate the button to forget the reference.
* **Scope.** The player screens the entire request first. It declines spoilers and unrelated tasks, asks for clarification on conflicting instructions, and accepts the specific combination of pausing and asking a question. Only the command interpreter can control playback. Neither a model response nor a subtitle can run a command.

The model can choose an approved player answer or a completed observation for unfamiliar phrasing. The application validates the choice. It can also inspect an eligible still for a visual question. For a device movie, frame and subtitle permissions are independent and default to off. The browser sends up to six eligible SRT or VTT lines from the last minute only when needed. The filename and the rest of the track stay local. Local quotes do not establish a speaker. The subtitle file must match the cut of the movie.

## Results

| Check | Result |
| --- | --- |
| Original request set | 12/27 before, 27/27 after |
| Other phrasings and new independent requests | 7/7 and 18/18 |
| Questions about dialogue, timing, the app and indirect references | 10/10 |
| Browser conversation and consent checks | 36/36 desktop, 36/36 mobile |
| Synthetic microphone turns | 13/13 including the spoken context reset |
| All project tests | 423 passed, zero skipped |

The separate visual checks covered the local bowl frame with consent, refusal without consent, an answer invalidated by seeking, and the early meadow and telephone scenes. The two automated accessibility profiles had zero axe violations. Video caption quality still needs manual review.

In the last live run, direct travel and object lookups took 98 ms and 8 ms. The harder paraphrases took 28.0 and 25.4 seconds. These are HTTP round trips for typed questions on a CPU server and exclude speech recognition and playback. Shorter response times on other hardware have not been established.

## Test design and fixes

The first 25 requests from the earlier playback check and two of its recap variants formed the regression set. The [request list](requests.mjs) also covers the other five phrasings, two additional variants and 18 new requests. Each entry defines the expected action, reply or refusal and any playback constraints. Correct uncertainty and correct refusals count as passes. The results apply to these specific examples. Accuracy on unseen films remains unmeasured.

The team wrote failing checks for context, consent, speaker and time limits before connecting the tools. The rapid tests block network requests during the deterministic turn checks. Browser checks use the actual player, changing volume and playback speed and testing two independent browsing contexts. Microphone checks use synthesized speech captured by Chromium, local Whisper recognition, real player actions and Kokoro output. They verify a single audible reply during a pause. Tests ran in Linux Chromium with Desktop Edge and Pixel 7 profiles. Physical devices, native screen readers and human speech are still unverified.

The first eight extra evidence probes passed six. “Remind me of the film title please” and “Can you fill me in on the scene?” missed existing tools. Both now resolve directly. Later, a travel question reached a 60-second inference timeout under concurrent test load. Clear topic and unique phrase matches now use completed dialogue directly. A timeout no longer sounds like the film lacked evidence. The two additional indirect questions still exercise Qwen. In a loaded run they took 33.4 and 38.0 seconds. The model can still choose the wrong line or misinterpret a frame.

## Sentry evidence

The final set of 158 distinct traces contained 1,365 spans in 173 envelopes. All 173 had successful transport receipts. This includes the 52 standalone requests, 72 interaction checks, 10 evidence probes, 13 microphone turns, two setup questions and nine visual and playback checks. It excludes earlier development runs. The local scan found none of the raw question, answer, filename, subtitle or image markers it checked. The following traces were also retrieved from the hosted Unspoiled project. Links require access.

| Check | Hosted trace |
| --- | --- |
| Spoken “Why?” after the handoff | [Speech recognition, follow-up, voice output and playback](https://chukwuebuka-henry.sentry.io/explore/traces/trace/22b3b56b282540d7a0fc002e80e7be25/) |
| Spoken reset | [Mobile clear command and acknowledgement](https://chukwuebuka-henry.sentry.io/explore/traces/trace/e8f934881d4845239f1bb6b15c44bf06/) |
| Device still | [Consent, frame validation and visual inference](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3436034c7f054e7ea4092172e138aad5/) |
| Device subtitle consent | [Mobile question and restricted subtitle request](https://chukwuebuka-henry.sentry.io/explore/traces/trace/40c1b6869997471380eca6b12fa33f38/) |
| Unrelated question | [Weather request redirected to player help](https://chukwuebuka-henry.sentry.io/explore/traces/trace/f67c6d914900400488273a7ae328660e/) |
| Direct dialogue match | [Warning about travel, no model call](https://chukwuebuka-henry.sentry.io/explore/traces/trace/5e8b28a6f03349b28756e98aec261ebf/) |
| Indirect paraphrase | [Qwen evidence selection, 256 input and 11 output tokens](https://chukwuebuka-henry.sentry.io/explore/traces/trace/6b2a674109ea495b90c126117f9aaef8/) |

## Reproduce

Run the quick tests first. Follow the [voice setup](REPORT.md) for the optional speech models, Playwright and Chromium. The live language and frame tests require the local 4B model. Start the demo and wait for model readiness. Keep CPU-heavy tests sequential for comparable timings.

```sh
npm run test:voice
npm test -- --test-concurrency=1
npm run demo
```

In a second shell run the checks against the listening port. Hosted delivery requires the project's Sentry DSN. Test logs can include example questions and replies, so keep them in the ignored directory.

```sh
export APP_URL=http://127.0.0.1:4317
mkdir -p .local/companion
npm run test:voice:replay > .local/companion/replay.log
npm run test:voice:browser > .local/companion/browser.log
node evaluation/voice/verify-traces.mjs .local/companion/replay.log .local/companion/browser.log
```

The final check matches the emitted span envelopes to HTTP success receipts for the trace IDs in the logs. Give the SDK time to flush before running it. Hosted trace retrieval is a separate check.
