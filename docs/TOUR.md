# A scene in Unspoiled

[Back to the README](../README.md) · [Watch the demo](https://www.youtube.com/watch?v=BZ4IL4AnxZc) · [Read the transcript](../submission/launch/Transcript.txt)

Start with your ears. Listen to [the original audio](audio/by-the-fire-original.m4a), then [the same scene with description](../data/sample/modes/adaptive-heart.m4a). Listen for what happens between “You’re lucky your blood’s still flowing” and “Thank you.”

These screenshots show the running application in Chromium. The links to the player and studio work after [starting the app locally](../README.md#try-it-locally).

## Choose a scene

Open [the home page](http://127.0.0.1:4317/). Select **Voice player**, or use the **Skip to voice player** link with a keyboard. Choose **By the fire** for the edited sample. **The telephone** and **In the meadow** use unedited agent descriptions.

![Home screen with the orange Unspoiled mark, the Voice player shortcut, and links to described and unedited scenes.](images/home.png)

## Ask a follow-up

Pause [the player](http://127.0.0.1:4317/watch) at 22 seconds. Use the command field, or press **Talk to Unspoiled** if [speech recognition](../evaluation/voice/REPORT.md) is installed. The views below use a phone-sized Chromium window.

| What did he give her? | Why? | What happens next? |
| --- | --- | --- |
| [![The agent reports that the man offers the bowl and she takes it.](images/mobile-handoff.png)](images/mobile-handoff.png) | [![The agent remembers the handoff but says the scene has not revealed why he offered the bowl.](images/mobile-followup.png)](images/mobile-followup.png) | [![The agent says it can answer about the movie so far and declines to reveal later events.](images/mobile-future.png)](images/mobile-future.png) |
| Describes the action. | Leaves the motive open. | Protects the ending. |

Rewind ten seconds and ask “What just happened?” [At 12 seconds](images/mobile-before.png), the agent describes the man crouching by the fire. The later handoff has dropped out of the available evidence.

If you use a screen reader, turn **Speak replies** off so the player and the screen reader don’t talk over each other. See [the accessibility report](../evaluation/accessibility/REPORT.md) for tested controls and remaining device checks.

## Listen at your own pace

Open [the listening view](http://127.0.0.1:4317/listen). Toggle **Audio description** to compare the edited mix with the original. Choose **Standard** to keep the film’s timing, **Adaptive** to make room for important actions, or **Extended** for more detail. Change the voice without starting the scene over.

![The listening view shows the fireside scene with description enabled, Adaptive timing and the Heart voice selected.](images/listening.png)

## Review a line

In [the studio](http://127.0.0.1:4317/studio), select the **Snowy terrace** cue. Compare the saved short rewrite with **Full record**. The longer version reveals a protected name too early. Check the timing and the footage before approving any line. The editor can expose future events to the reviewer.

![The Charade editor shows a saved description, 1.36 seconds of speech in a 2.35-second pause, and a timeline of eleven scenes.](images/studio.png)

## Check what the model actually saw

Open [Describe a clip](http://127.0.0.1:4317/story) and select **Elephants Dream** under **Saved GPU examples**. Play the original clip, then listen to a shot. The first suggestion reads “Person moves closer to telephone.” The reviewer can adjust when the action first becomes visible or leave the line out. Opening the saved example starts no GPU job.

<p align="center">
  <img src="images/review.png" width="560" alt="The telephone scene above a proposed description, first visible time, importance selector and unchecked review box.">
</p>

[Read the GPU study](../evaluation/next/REPORT.md) · [Inspect the Sentry captures](../submission/launch/README.md#sentry-evidence) · [Return to setup](../GUIDE.md)

## Sources

The voice and listening views use [*Sintel*](https://durian.blender.org/), © 2010 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The original audio is extracted from a 40-second excerpt. The edited mix adds narration and pauses. [Sample details](../data/sample/README.md)

The review screen uses a trimmed and resized excerpt of [*Elephants Dream*](https://orange.blender.org/), © 2006 Blender Foundation / Netherlands Media Art Institute, [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/). The studio shows an excerpt of [*Charade* (1963)](../GUIDE.md#material). The [project mark](../public/skydive.svg), [DM Sans](../public/home/OFL.txt) and [Phosphor icons](../public/home/marks.svg) match the app. The Sentry symbol comes from [Simple Icons v14](https://cdn.jsdelivr.net/npm/simple-icons@v14/icons/sentry.svg).
