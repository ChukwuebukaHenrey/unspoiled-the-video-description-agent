# Unspoiled · Sentry Agent Tracing Challenge

[Watch Behind Her on YouTube](https://www.youtube.com/watch?v=ClQjvFVfVdg) · [Read the captioned exchange](Player.vtt) · [Read Behind Her](Transcript.txt) · [English film captions](Behind-Her.vtt)

**Behind Her** is the 2 minute 59.75 second film. The separate 74-second recording is withheld pending voice clearance. Its transcript documents the working player answering a typed question, handling a synthetic microphone follow-up, refusing to spoil the ending and opening a movie on the device. Processing waits are shortened in the recording. The table below uses the original Sentry timings.

## Sentry evidence

The Sentry dashboard screenshots show how long each step took. Each row links to the same trace in the Sentry CLI and in plain text. The CLI rounds durations. For the exact totals, errors and token counts, see the [selected trace fields](evidence/fields-jq.png) or their [text equivalent](evidence/fields-jq.txt), extracted with [this filter](evidence/selected.jq).

| Question at 22 seconds in *By the fire* | Server time | Sentry dashboard | Terminal | Text |
| --- | ---: | --- | --- | --- |
| What did he warn her about traveling? | 60.39 s | [Before the fix](evidence/01-timeout-sentry.png) | [CLI](evidence/01-timeout-cli.png) | [11 spans](evidence/01-timeout-cli.txt) |
| Same question after direct dialogue lookup | 4.24 ms | [After the fix](evidence/02-lookup-sentry.png) | [CLI](evidence/02-lookup-cli.png) | [8 spans](evidence/02-lookup-cli.txt) |
| What risk did he mention when she was on her own? | 33.31 s | [Different wording](evidence/03-paraphrase-sentry.png) | [CLI](evidence/03-paraphrase-cli.png) | [Model call](evidence/03-paraphrase-cli.txt) |
| Earlier successful run of the first question | 26.80 s | [Earlier answer](evidence/04-tokens-sentry.png) · [Token details](evidence/05-token-detail-sentry.png) | [CLI](evidence/04-tokens-cli.png) | [Model call](evidence/04-tokens-cli.txt) |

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
