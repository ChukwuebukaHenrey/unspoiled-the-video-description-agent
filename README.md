<h1 align="center">
  <a href="https://www.youtube.com/watch?v=ClQjvFVfVdg"><img src="docs/images/unspoiled.png" alt="Unspoiled. Hear the action. Keep the suspense. Watch the Sentry Agent Tracing Challenge demo." width="100%"></a>
</h1>

<p align="center">
  <a href="https://unspoiled-1sg.pages.dev/"><strong>Try Unspoiled</strong></a> &nbsp; · &nbsp;
  <a href="https://www.youtube.com/watch?v=ClQjvFVfVdg"><strong>Watch the 3-minute demo</strong></a> &nbsp; · &nbsp;
  <a href="submission/launch/Transcript.txt">Transcript</a> &nbsp; · &nbsp;
  <a href="#try-it-locally">Quick start</a> &nbsp; · &nbsp;
  <a href="docs/TOUR.md">Product tour</a> &nbsp; · &nbsp;
  <a href="#the-missing-minute">Sentry traces</a> &nbsp; · &nbsp;
  <a href="evaluation/sentry-voice/">Benchmark</a>
</p>

**Unspoiled is a voice-controlled movie player for blind and low-vision viewers.** It describes action between lines of dialogue. Pause to ask what you missed, then pick up where you left off.

**Solo submission.** I built Unspoiled on my own. Both GitHub accounts listed as contributors are mine ([`@ChukwuebukaHenrey`](https://github.com/ChukwuebukaHenrey) and [`@Chukwuebuka-the-dev`](https://github.com/Chukwuebuka-the-dev)).

In *Sintel*, a man scolds a young woman for traveling alone. She says, “Thank you.” What did she thank him for? Listen again with audio description. While he’s telling her off, he’s handing her a bowl.

[![The Unspoiled voice player paused at 22 seconds. The reply reads, “He offers it to her. She takes the bowl.”](docs/images/handoff.png)](docs/TOUR.md)

[Listen to the original scene](docs/audio/by-the-fire-original.m4a) · [Listen with description](data/sample/modes/adaptive-heart.m4a) · [Read the timed descriptions](data/sample/modes/adaptive-heart.vtt) · [Watch the actual player (74 s)](submission/launch/Player.mp4)

## Try it on your phone

[Pause at 0:22 in the voice player](https://unspoiled-1sg.pages.dev/watch?at=22) and ask **“What did he give her?”** Then ask **“Why?”** Rewind ten seconds and ask **“What just happened?”** The answer changes as you move back through the scene.

The [browser demo](https://unspoiled-1sg.pages.dev/) uses prepared narration, timed dialogue and in-browser question handling. You can [switch between six narration mixes](https://unspoiled-1sg.pages.dev/listen) and [hear the unedited recordings](https://unspoiled-1sg.pages.dev/agent-listen). Voice input depends on browser support. New video analysis and Sentry tracing run in the full app. [Build and test the Pages demo](pages/README.md).

## Try it locally

The included scene and typed questions run with **Node.js 24**. No GPU, model download or Sentry account is needed for this example.

```sh
git clone https://github.com/ChukwuebukaHenrey/unspoiled-the-video-description-agent.git
cd unspoiled-the-video-description-agent
npm ci
npm start
```

Open [the voice player](http://127.0.0.1:4317/watch), select **By the fire** and turn off **Speak replies** for the typed demo. Ask **“What just happened?”** at three points.

| Pause at | What Unspoiled says on the edited track |
| --- | --- |
| [0:12](docs/images/mobile-before.png) | “He crouches by the fire.” |
| [0:22](docs/images/mobile-handoff.png) | “He offers it to her. She takes the bowl.” |
| Rewind to 0:12 | “He crouches by the fire.” |

A rewind clears the previous conversation reference. The agent can no longer use the handoff to answer a follow-up. At 0:22, try **“Why?”** and **“What happens next?”** to hear how it handles uncertain motives and spoilers.

For spoken commands, [install Whisper](evaluation/voice/REPORT.md) and [configure Kokoro](GUIDE.md#optional-natural-voice). Press <kbd>Alt</kbd> + <kbd>M</kbd> or **Talk to Unspoiled**, wait for the tone and speak. Press <kbd>Esc</kbd> to cancel. The [recorded scene](http://127.0.0.1:4317/listen) already includes narration.

## Explore the app

| [Start watching](docs/TOUR.md#choose-a-scene) | [Review a description](docs/TOUR.md#review-a-line) |
| --- | --- |
| [![Home page with shortcuts to the voice player, described scene and unedited clips.](docs/images/home.png)](docs/TOUR.md#choose-a-scene) | [![Studio showing a Charade cue, its timing checks and the scene timeline.](docs/images/studio.png)](docs/TOUR.md#review-a-line) |
| Choose a movie, switch voices or compare narration with the original soundtrack. | Check a suggested line against the footage, adjust its timing and export approved cues. |

[Mobile walkthrough](docs/TOUR.md#ask-a-follow-up) · [Screen reader guide](GUIDE.md#listen-with-a-screen-reader) · [Personal video controls](GUIDE.md#progressive-movie-descriptions)

## How the agent decides

1. **Limit the evidence.** The [voice handler](voice-http.mjs) only uses dialogue and descriptions that have finished playing. A new film or seek resets the conversation.
2. **Choose a source.** The [agent](voice-companion.mjs) checks for a follow-up, reads player state, searches dialogue or looks back at an action. For eligible visual questions it can request a frame with permission.
3. **Check the answer.** For unfamiliar wording, [Qwen3-VL-4B](voice-choice.mjs) running through llama.cpp can select an eligible observation, choose a player help topic or abstain. The app validates the selection. Only recognized commands can change playback.

The [description agent](progressive-agent.mjs) can inspect an action more closely or stay quiet. The optional two-model configuration sends uncertain observations to Qwen3.5-9B for review. [See how progressive processing works](evaluation/progressive/REPORT.md).

## The missing minute

<img src="docs/images/sentry.png" alt="" width="34" align="left">

**Sentry Agent Tracing** helped us find a failure that looked successful. At 22 seconds we asked, “What did he warn her about traveling?” After more than a minute, Unspoiled replied that it lacked enough detail. The request was marked **OK** because the app had returned a reply.

The trace showed that searching the dialogue took less than a millisecond. Asking the model to choose a line took **60.29 seconds** and timed out. We changed [the dialogue tool](voice-dialogue.mjs) to return a clear match directly. A timeout now marks the turn as failed and tells the listener the model is unavailable.

### Before the fix

The top pink bar shows the agent’s time on the server. The dialogue search took **0.65 ms**. The last bar shows the model call that timed out after **60.29 seconds**. [Read the trace as text](submission/launch/evidence/01-timeout-cli.txt).

![Sentry waterfall for trace c6b80d0e. The agent searches the dialogue in 0.65 ms, then spends nearly a minute waiting for Qwen.](submission/launch/evidence/01-timeout-sentry.png)

### After the fix

With the same question, the timeline ends at `search_dialogue`. Check the scale above the bars. The whole run took **4.24 ms**, and the agent never called the model. [Read the trace as text](submission/launch/evidence/02-lookup-cli.txt).

![Sentry waterfall for trace 5e8b28a6. The same question ends at the dialogue search. Eight steps take 4.24 ms in total, with no model call.](submission/launch/evidence/02-lookup-sentry.png)

### What changed for the listener?

| Typed question on CPU | Server agent time | Model tokens in / out |
| --- | ---: | ---: |
| Original wording, timeout | 60.39 s | Unreported |
| Same wording after the fix | 4.24 ms | No model call |
| [“What risk did he mention when she was on her own?”](submission/launch/evidence/03-paraphrase-sentry.png) | 33.31 s | 256 / 11 |
| [Earlier successful run of the original wording](submission/launch/evidence/04-tokens-sentry.png) | 26.80 s | 252 / 11 |

The fixed request took **98 ms round trip** excluding speech. The **4.24 ms** measures only the server’s answer selection. These are individual runs under varying load. A paraphrase still took 33 seconds. In the [Sentry model details](submission/launch/evidence/05-token-detail-sentry.png), Qwen used 252 input tokens and 11 output tokens on the earlier successful run. Direct lookup avoided that 263-token call. Local inference had no per-token API fee. Electricity and hardware costs were unmeasured.

<details>
<summary><strong>Inspect the Sentry fields and reproduce the trace</strong></summary>

The Node SDK records each turn as `gen_ai.invoke_agent`, tool calls as `gen_ai.execute_tool` and model calls as `gen_ai.chat`. Compare `voice.outcome` and `voice.evidence` with the span status to see whether a listener got an answer.

Set `SENTRY_DSN` in a local, ignored `.env.sentry` and restart the server. Repeat the question at 0:22. In your Sentry project, find the latest **Unspoiled Voice** trace and expand **answer_scene**. The direct match should end in **search_dialogue**. Testing the paraphrase with Qwen requires the [local model setup](GUIDE.md#optional-live-inference).

The Sentry screenshots above show how long each step took. To see why the first attempt failed even though the dashboard shows zero issues, compare the agent’s `ok` status with the model’s `error` below. We [extracted these fields](submission/launch/evidence/selected.jq) from the same traces using the Sentry CLI.

![Selected trace fields. The timed-out model call has an error under a successful parent. The fixed request uses dialogue directly.](submission/launch/evidence/fields-jq.png)

[Read the fields as text](submission/launch/evidence/fields-jq.txt) · [All four CLI captures and text equivalents](submission/launch/README.md#sentry-evidence)

</details>

## When “I don’t know” is a bug

At seven seconds in *Big Buck Bunny*, a butterfly has flown past. Ask “What happens to the red thing after the butterfly goes by?” and the player should hold back. Ask again at 10.5 seconds and it should say **“The red object falls.”** Our first attempt gave the same vague answer both times. The agent now checks whether the event following the butterfly has finished playing.

In a separate test we deliberately sent the agent a broken model reply. Sentry showed a successful turn even though the agent couldn’t read the response. We added validation and traced the failure through both tools to the parent agent. A deliberate spoiler refusal still counts as healthy.

[![Comparison of selected Sentry fields for a controlled malformed reply. The model, selection tool, scene tool and agent changed from ok to error. The listener outcome changed from unknown to unavailable.](evaluation/sentry-voice/results/failure.png)](evaluation/sentry-voice/results/traces.json)

*Chart from Sentry CLI exports. [Read the fields](evaluation/sentry-voice/results/hosted-status.json) or [see the original dashboard screenshots](submission/launch/evidence/).*

On the same 36 scenarios, **25 passed before and 36 passed after fixes**. Real model calls fell from six to four and reported usage fell from 1,313 to 852 tokens. Median typed response time stayed near 4 ms. The four questions that still needed Qwen took about 4–7 seconds. These results cover known test cases. The [full benchmark](evaluation/sentry-voice/) includes the misses, reruns, six further questions and [all 168 measured turns](evaluation/sentry-voice/results/turns.csv).

## Tests and limitations

**553 automated tests and 52 typed browser requests passed** in the December 26 run. Some requests passed by declining to answer. [Accessibility testing](evaluation/accessibility/REPORT.md) used emulated devices and automated checks. Native screen readers and listening sessions with blind viewers still need evaluation.

The fireside demo uses **edited narration**. At [2:27 in the film](https://www.youtube.com/watch?v=ClQjvFVfVdg&t=147s), the automatic version says “A person takes a bowl.” It misses who offered it. Generating new descriptions can also fall behind playback on CPU.

<details>
<summary><strong>Run the checks</strong></summary>

Use the [development setup](GUIDE.md#run-locally) for the full suite. For the second group, leave the app running in a separate terminal. The browser harness expects Chromium at `/usr/bin/chromium` or the path set in `CHROMIUM`.

```sh
npm test -- --test-concurrency=1
```

```sh
node submission/launch/verify-scene.mjs
npm ci --prefix evaluation/accessibility
node evaluation/voice/replay.mjs
```

[Expected scene answers](submission/launch/scene-check.json) · [Voice tests](evaluation/voice/COMPANION.md) · [GPU experiments](evaluation/next/REPORT.md)

</details>

## License and credits

The project code is available under the [MIT License](LICENSE). Films, typefaces and third-party marks retain their own terms.

[*Sintel*](https://durian.blender.org/) © 2010 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Excerpts were trimmed, reframed, retimed, captioned and mixed with audio description. [Charade source](GUIDE.md#material) · [Other film credits](data/sample/gpu/README.md) · [Demo and Sentry logo credits](submission/launch/README.md#credits) · [DM Sans](public/home/OFL.txt) · [Phosphor icons](public/home/marks.svg)
