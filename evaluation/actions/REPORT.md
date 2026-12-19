# Hearing the pour and the handoff

The agent now tells the listener who is pouring, where the liquid goes and who receives the bowl. It leaves the contents unnamed. In the second clip it describes someone holding out a receiver without claiming anyone accepted it.

Open **/agent-listen** and choose **Play from the action**. The files below are the full Adaptive exports with Kokoro Heart. No one selected, corrected, approved or retimed individual lines. The voice tracks retain the pauses.

| Excerpt | With soundtrack | Voice only | Video | Transcript |
|---|---|---|---|---|
| *Sintel*, 47.13 s | [Mix](../../data/sample/agent/bowl.m4a) | [Narration](../../data/sample/agent/bowl-voice.m4a) | [MP4](../../data/sample/agent/bowl.mp4) | [VTT](../../data/sample/agent/bowl.vtt) |
| *Elephants Dream*, 19.67 s | [Mix](../../data/sample/agent/telephone.m4a) | [Narration](../../data/sample/agent/telephone-voice.m4a) | [MP4](../../data/sample/agent/telephone.mp4) | [VTT](../../data/sample/agent/telephone.vtt) |

## What changed

| Player time | Source time | Verbatim narration |
|---|---|---|
| 17.50 s | 14.83 s | The man pours from the ladle into the bowl. |
| 23.33 s | 18.79 s | The man gives the bowl to the woman. |
| 15.83 s, telephone | 13.13 s | A hand reaches out and holds the telephone receiver forward. |

Previously “The ladle moves.” began a frame after the cut at 17.17 s of source time. Both the preparation and the exchange now start in their own shots. Adaptive timing inserted 7.125 seconds across the 40-second bowl clip and 4.667 seconds across the 15-second telephone clip. That accounts for the difference between source and player time.

1. The agent follows local motion between two early frames, then Qwen3-VL 4B and Qwen3.5 9B inspect the tool, target and action separately. When the close view hides the person, both models check an earlier view against the current shot. The pour has to stand on its own evidence before the next shot is considered.
2. The contact check establishes whether the object changes hands. The two models disagreed about who held it in the middle of the exchange. Comparing clear views before and after resolved the roles. Both identified the man first and the woman last. This check can only name the participants in an already established transfer. It cannot turn an extended receiver into a transfer.
3. The writer initially treated the ladle as the material being poured. The direction check rejected those sentences. The next attempt produced “The man pours FROM ladle INTO bowl.” A general grammar now limits the writer to verified nouns, articles, compatible verbs and connecting words. The model can decline to write. No clip-specific line is provided. In the last review the 9B model wrote both accepted action lines.

## Verification

Each original excerpt was imported again. The two films had 18 shots and 90 sampled frame positions. Both wide and detail images matched the earlier [continuity study](../continuity/REPORT.md) byte for byte. The two subsequent review passes reused the six input stages per film, including the director's decisions. Exact visual request matches could use cached responses. The last telephone review reused all six responses and its two audio tracks and transcript matched the first run byte for byte.

The final pair had 18 hosted stage traces, 242 spans, 59 model calls, 125 tool calls and 32 cache hits. Across the three passes there were 30 unique traces, including the shared stages. The validator matched trace and span IDs and model token totals against Sentry. The links require access to the Unspoiled project.

| Scene | Evidence | Final review | Audio render |
|---|---|---|---|
| Bowl | [First review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/24921a75aa754f068f5b1542906e288e/) · [Holder comparison](https://chukwuebuka-henry.sentry.io/explore/traces/trace/301680ab2c5c4df096eb7d4d521efdcf/) | [Writer](https://chukwuebuka-henry.sentry.io/explore/traces/trace/1bd857201e6c4789b42a7ed04de81ef0/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/84396b3d5f3c45e285d1e5f5a0f33117/) |
| Telephone | [Two-model review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/5f344cc722f941c69883993482e49a08/) | [Repeat review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8ac1a57a088e47e5bfd460e2ef418f0e/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/ec11b333cd6a406faf831eb7b9fdcae4/) |

Decoded audio checks found all seven spoken lines and zero overlaps with the 27 automatically detected speech intervals. The online and offline players passed the playback, keyboard, transcript, track switching and narrow layout checks. All 109 Node tests and three optical motion tests passed.

## What still needs testing

The bowl description omits the intervening approach, and the later sitting line starts about 0.7 seconds after the cut. The telephone description misses the initial lift and the first line lacks articles. Automatic dialogue detection can miss speech. Both films are familiar development examples. A new film and feedback from blind listeners are needed to evaluate comprehension, pacing and whether this approach transfers to other scenes.

[Protocol](PROTOCOL.md) · [Replay](REPLAY.md) · [First pass](initial.json) · [Role checks](roles.json) · [Final decisions and hashes](results.json) · [Before and after](comparison.json)

Excerpts from [Sintel](https://archive.org/details/Sintel) © 2010 Blender Foundation and [Elephants Dream](https://archive.org/details/ElephantsDream) © 2006 Orange Open Movie Project Studio, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Unspoiled trimmed and resized the clips and added pauses and synthesized descriptions.
