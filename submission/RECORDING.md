# Recording the Unspoiled demo

[DEV draft](DEV.md) · [Hosted trace reports](evidence/) · [Publication checklist](README.md)

The official challenge asks for a video or working link that shows the agent running. The public challenge and rules pages specify no duration limit. Aim for roughly two minutes. Keep the film, the question and the actual reply audible. Use English captions, include a transcript and let the narration describe what changes on screen.

## Before capture

- Start the real demo with `npm run demo` and open **/watch**. Use a clean browser profile, a neutral test file name and only licensed source material. Hide the address bar, account, file system, tokens and notifications. Preserve the visible focus indicator.
- Pick **By the fire**. The included edited *Sintel* clip uses its own timeline and reviewed dialogue. Do not reuse those timings for a full movie. Leave **Speak replies** on. Use headphones for real microphone input.
- For spoken turns use **Alt + M** or **Talk to Unspoiled**, wait for the tone, then speak once. If a synthetic microphone is used, label it. Say which turns are typed. Keep failures in the test log. A typed exchange should never be introduced as a microphone test.
- The captures in [evidence](evidence/) are historical hosted Sentry readbacks. Label them “Recorded test runs · Sentry CLI.” A fresh recording creates different trace IDs and timings. No need to trigger a timeout again.

## Shot list and spoken guide

| Approximate cut | Show and do | Guide and sound |
| --- | --- | --- |
| 0:00–0:15 | Play the edited *Sintel* excerpt from the preparation through the handoff. Pause near 22 seconds. | “If I miss a gesture, I should be able to ask about it without hearing the next scene.” Let the description and “Thank you” play uninterrupted. |
| 0:15–0:38 | Ask “What did he give her?” Follow with “Why?” while paused. Show the heard command and reply. | Keep the agent's full answers. The first should connect the offer to receipt of the bowl. The second should acknowledge that the motive hasn't been established. If helpful, show [the spoken test](evidence/05-follow-up.png) while explaining that recognition and speech also take time. |
| 0:38–0:52 | Type “What did he warn her about traveling?” at 22 seconds. | Keep the actual warning. “This simple question once left a listener waiting a minute.” |
| 0:52–1:10 | Show [01](evidence/01-timeout.png), zooming into the field rows, then [02](evidence/02-lookup.png). | “Sentry showed a successful agent span covering a failed model call. Almost all the time went into selecting evidence. Searching completed dialogue for a clear topic gave the same line in a later test. Its agent span took four milliseconds.” |
| 1:10–1:28 | Show [03](evidence/03-paraphrase.png) and its model usage. Optionally show [04](evidence/04-tokens.png). | “What risk did he mention when she was on her own? That wording still calls Qwen. It chose the right quote, using 267 tokens and taking 33 seconds on this CPU. That's still too slow.” |
| 1:28–1:44 | Ask “What happens next?” Keep the refusal. If time allows, rewind and repeat the earlier handoff question. | “The agent only has completed evidence. Going back clears the follow-up reference.” |
| 1:44–2:05 | Optionally select a local movie with sharing off. Show the genuine playback state and the real permission controls. | “I can choose a file on my device. The voice player asks separately for permission to use a still or recent subtitles.” Show any new movie processing path only after verifying it on this build. |
| 2:05–2:15 | End with limitations and credits in large text. | “These were selected tests. Real listeners still need to tell us where a description gets in the way.” |

If the recording is shorter, retain the interaction, a failure and fix, and the model/token trace. Keep captions and the text version consistent with the final cut. Label every sped-up wait. Trim silence between turns only where it doesn't change the meaning of a measured delay. Never substitute a drafted answer for an actual agent reply.

## Checks and credits

- Listen to the export with the screen off. The user request, the answer, the failure and the fix should be clear. Check captions against the exact spoken words, especially “bowl” and “ball.” Review for overlapping dialogue, clipped answers and unreadable trace fields on a phone.
- Credit *[Sintel](https://durian.blender.org/sharing/)*, © copyright Blender Foundation | durian.blender.org, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Describe the changes actually shown, including trimming, added pauses, captions and synthetic narration. Mention any additional sources in the video description and post.
- After obtaining permission to share, verify video, captions and every embedded screenshot while signed out. An owner-only preview will not work for judges.

## Existing recording if time is short

`/workspace/Unspoiled-GPU-walkthrough.mp4` is a separate earlier film-description demo. The file was checked locally with `ffprobe` and SHA-256. It is 169.792 seconds with H.264 video, AAC audio and a selectable English mov_text track. The SHA-256 is `988b4c9a8b3ff77f1571245dd691bcfcdfc2bc761fe936e890d6ff832fc28513`. See [walkthrough notes](../evaluation/next/demo/README.md) and [WebVTT captions](../evaluation/next/demo/walkthrough.vtt).

The older video demonstrates scene analysis and the telephone lift on Kaggle. It predates the voice companion. If using it, state that distinction in **Demo** and pair it with the [GPU trace](../evaluation/delivery/evidence/gpu-review.png) and the matching [earlier investigation](../evaluation/delivery/SUBMISSION.md). Use one DEV entry only. Credit *Elephants Dream*, © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org, [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/), trimmed and resized with pauses, captions and synthetic narration. The later still is from *[Sprite Fright](https://studio.blender.org/films/sprite-fright/)*, © 2021 Blender Foundation, produced by Blender Studio, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
