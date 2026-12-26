# Unspoiled · Sentry Agent Tracing Challenge

[Watch Behind Her on YouTube](https://www.youtube.com/watch?v=BZ4IL4AnxZc) · [Watch the working player](Player.mp4) · [Read the captioned exchange](Player.vtt) · [Read Behind Her](Transcript.txt) · [English film captions](Behind-Her.vtt)

**Behind Her** is the 2 minute 59.75 second film. The separate 74-second screen recording shows the working player answering a typed question, handling a synthetic microphone follow-up, refusing to spoil the ending and opening a movie on the device. Processing waits are shortened in the recording. The table below uses the original Sentry timings.

## Sentry evidence

Each terminal screenshot captures the output of the official Sentry CLI for a hosted trace. The screenshots were captured on December 23, 2026. The CLI rounds durations. The [selected fields screenshot](evidence/fields-jq.png) comes from a separate [jq filter](evidence/selected.jq) on the trace JSON. Its [plain text version](evidence/fields-jq.txt) preserves the status, timing and available token counts. These are terminal captures. The underlying Sentry organization requires sign-in.

| Question at 22 seconds in *By the fire* | Server time | Screenshot | Text |
| --- | ---: | --- | --- |
| What did he warn her about traveling? | 60.39 s | [Timeout](evidence/01-timeout-cli.png) | [11 spans](evidence/01-timeout-cli.txt) |
| Same question after direct dialogue lookup | 4.24 ms | [Direct lookup](evidence/02-lookup-cli.png) | [8 spans](evidence/02-lookup-cli.txt) |
| What risk did he mention when she was on her own? | 33.31 s | [Paraphrase](evidence/03-paraphrase-cli.png) | [Model call](evidence/03-paraphrase-cli.txt) |
| Earlier successful run of the first question | 26.80 s | [Token comparison](evidence/04-tokens-cli.png) | [Model call](evidence/04-tokens-cli.txt) |

In the first run, the search took under a millisecond. The trace establishes its duration. The model call failed before a line was selected. On the second run, the dialogue tool itself returned the warning without asking the model. The first request looked successful because the app returned a reply even though the model timed out. [See both traces in the README](../../README.md#the-missing-minute).

To repeat the five offline checks, start the [local player](../../README.md#try-it-locally), then run the following from the repository root.

```sh
node submission/launch/verify-scene.mjs
```

The script compares the live text, outcome and evidence type with [the recorded responses](scene-check.json). The five requests are independent. For browser tests that include seeking, playback and switching films, see the [voice test guide](../../evaluation/voice/COMPANION.md).

## Credits

* [Sintel](https://durian.blender.org/), © 2010 Blender Foundation, [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/). Excerpts were trimmed, cropped, retimed, color adjusted, captioned, mixed and described. The original dialogue is retained.
* The movie-night shots come from Mixkit [26089](https://mixkit.co/free-stock-video/man-watching-tv-and-eating-fast-food-26089/), [26091](https://mixkit.co/free-stock-video/man-eats-watching-television-on-a-rainy-night-26091/) and [26092](https://mixkit.co/free-stock-video/young-man-eating-while-watching-television-26092/). James is fictional.
* Film narration, viewer dialogue and prepared descriptions use supplied [ElevenLabs](https://elevenlabs.io/) voices. The player responses and the automatic test line were recorded from Unspoiled. Music and transition sounds are from OpenAI Sound.
* The Sentry symbol comes from [Simple Icons](https://cdn.jsdelivr.net/npm/simple-icons@v14/icons/sentry.svg). DM Sans is available under the SIL Open Font License. The marks belong to their respective owners.
