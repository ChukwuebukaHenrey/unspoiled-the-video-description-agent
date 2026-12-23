# Unspoiled

**Hear the action. Keep the suspense.**

In *Sintel*, a man scolds a young woman for traveling alone. She says, “Thank you.” Listen again with audio description. While he’s telling her off, he’s handing her a bowl.

Unspoiled is a movie player for blind and low-vision viewers. It describes actions between lines of dialogue and lets you pause to ask a question. When you rewind, the agent has to forget what comes next.

[**Watch the Unspoiled demo on YouTube**](https://www.youtube.com/watch?v=BZ4IL4AnxZc) · [Watch the player in action (74 seconds)](submission/launch/Player.mp4) · [Read the recording](submission/launch/Player.vtt) · [Read the short film](submission/launch/Transcript.txt) · [DEV challenge write-up](submission/launch/DEV.md)

![Unspoiled paused at 22 seconds in By the fire. The speaking indicator lights up as the agent reads back the warning about traveling alone.](submission/launch/voice-player.png)

## Try it in one scene

Use Node.js 24. The included scene and the typed questions below work without a GPU, model downloads or Sentry credentials.

```sh
npm ci
npm start
```

Open [the voice player](http://127.0.0.1:4317/watch), choose **By the fire**, turn **Speak replies** off and type in the command field. Try asking **“What just happened?”** at each of these points.

| Where you pause | The agent’s reply on the edited track |
| --- | --- |
| 0:12 | He crouches by the fire. |
| 0:22 | He offers it to her. She takes the bowl. |
| Back at 0:12 | He crouches by the fire. |

At 0:22, try “What did he give her?” and then “Why?” The agent can describe the handoff. It can’t establish his motive. Ask “What happens next?” to hear how it handles a request for a spoiler.

[Check the recorded answers](submission/launch/scene-check.json) · [Try a longer conversation](evaluation/voice/COMPANION.md) · [Set up speech, local models and the editor](GUIDE.md)

For microphone input, install [Whisper](evaluation/voice/REPORT.md) with `bash evaluation/voice/asr-setup.sh`. With speech configured, press **Alt + M** or **Talk to Unspoiled**, wait for the tone and speak. Press **Escape** to cancel. For spoken replies, follow the [voice setup](GUIDE.md#optional-natural-voice). The [listener](http://127.0.0.1:4317/listen) already has recorded descriptions.

## How the agent decides what it can say

1. The [voice handler](voice-http.mjs) limits the available dialogue and descriptions to lines that have finished playing. Seeking or switching films clears the conversation reference.
2. The [companion](voice-companion.mjs) checks the question against the current scene and player state. It can resolve a follow-up, quote dialogue, look back at an action or request a permitted frame. Exact playback commands are handled separately.
3. For unfamiliar wording, [Qwen3-VL-4B](voice-choice.mjs) runs through llama.cpp and can select a numbered observation, choose a help topic or abstain. The application validates that selection before speaking. A model response cannot trigger a player command.

For personal movies, playback starts locally. Frame sharing, sharing recent subtitles and progressive description each require a choice in the player. Progressive description can transfer the whole movie over time. See the [guide](GUIDE.md#progressive-movie-descriptions) for data handling and limits.

## The minute Sentry helped us find

At 0:22 we asked **“What did he warn her about traveling?”** A minute later the agent said it lacked enough detail. The server had returned a reply, so its top-level operation said **OK**.

Sentry Agent Tracing showed a different story inside that request. Searching the dialogue took less than a millisecond. Asking the model to choose a line took **60.29 seconds** and timed out. We changed [dialogue lookup](voice-dialogue.mjs) to return a clear match directly and made a model timeout visible as a failed turn.

| CPU run | Server agent time | Model input / output tokens | Trace |
| --- | ---: | ---: | --- |
| Original question, timeout | 60.39 s | Unreported | [Before](submission/launch/evidence/01-timeout-cli.txt) |
| Same question after the change | 4.24 ms | No model call | [After](submission/launch/evidence/02-lookup-cli.txt) |
| “What risk did he mention when she was on her own?” | 33.31 s | 256 / 11 | [Paraphrase](submission/launch/evidence/03-paraphrase-cli.txt) |
| Earlier successful run of the original question | 26.80 s | 252 / 11 | [Token comparison](submission/launch/evidence/04-tokens-cli.txt) |

The 4.24 ms is the server’s selection time. The typed request took 98 ms round trip, excluding speech. These are single runs under varying load. The earlier successful call used 263 tokens for an answer the new lookup could retrieve directly. Local inference had no per-token API fee. Hardware and electricity costs were not measured.

### Before the fix

![Sentry CLI tree for the failed turn. Inside select_evidence, a Qwen chat call takes nearly the entire minute.](submission/launch/evidence/01-timeout-cli.png)

### After the fix

![Sentry CLI tree for the same question after the fix. The last tool is search_dialogue and no chat call runs.](submission/launch/evidence/02-lookup-cli.png)

[All four terminal captures and accessible text](submission/launch/README.md) · [Timing, status and token fields](submission/launch/evidence/fields-jq.txt)

The Node SDK records `gen_ai.invoke_agent` for a turn, `gen_ai.execute_tool` for tool calls and `gen_ai.chat` for inference. Compare `voice.outcome` and `voice.evidence` with the span status to see what the listener received. To trace a run in your own Sentry project, set `SENTRY_DSN` in a local, ignored `.env.sentry`, restart the server and repeat the question. The screenshots above show hosted data retrieved through Sentry’s CLI.

## Verification and limits

The December 23 check passed 544 automated tests and 52 typed requests in Chromium. The browser set includes 27 original requests, seven variants and 18 additional cases. Correct refusals count as passes. These checks do not establish usability for blind viewers or native screen reader compatibility.

```sh
npm test -- --test-concurrency=1
# With the app running and Chromium installed
npm ci --prefix evaluation/accessibility
node evaluation/voice/replay.mjs
node submission/launch/verify-scene.mjs
```

The full development environment uses Linux, Node 24, Python 3.12 and FFmpeg. See the [setup guide](GUIDE.md#run-locally) for additional dependencies and [accessibility checks](evaluation/accessibility/REPORT.md) for device coverage.

The fireside example uses an **edited** description. In an automatic test the agent said, “A person takes a bowl.” It missed the giver. [Hear the research recordings](http://127.0.0.1:4317/agent-listen) or [read the results](evaluation/progressive/REPORT.md). Generating new descriptions can fall behind playback on CPU.

## Credits

[*Sintel*](https://durian.blender.org/), © 2010 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The excerpts were trimmed, reframed, retimed, captioned and mixed with description. See the [sample notes](data/sample/README.md), [other film credits](data/sample/gpu/README.md) and [demo credits](submission/launch/README.md#credits).
