# What the agent actually said

**Object continuity improved, with one unresolved transition.** The agent distinguished a bowl being taken from a receiver being held out. It did not say the woman took the ladle or that anyone accepted the receiver. It still could not explain the preparation and offer clearly enough for someone following the story by sound alone.

Open **/agent-listen** on the running server to play both scenes. The earlier **/listen** sample has human edits and remains separate.

| Scene | Soundtrack and narration | Voice on the same timeline | Video | Text |
|---|---|---|---|---|
| By the fire, 46.42 seconds | [Mix](../../data/sample/agent/bowl.m4a) | [Voice](../../data/sample/agent/bowl-voice.m4a) | [MP4](../../data/sample/agent/bowl.mp4) | [VTT](../../data/sample/agent/bowl.vtt) |
| The telephone, 19.67 seconds | [Mix](../../data/sample/agent/telephone.m4a) | [Voice](../../data/sample/agent/telephone-voice.m4a) | [MP4](../../data/sample/agent/telephone.mp4) | [VTT](../../data/sample/agent/telephone.vtt) |

## Listening notes

Times in this table are on the exported player clock, including any pauses. Every line below is verbatim.

| Clip | Starts | Spoken line |
|---|---:|---|
| Bowl | 9.83 s | A hand releases a staff onto the ground. |
| Bowl | 12.29 s | A muscular figure crouches. |
| Bowl | 19.75 s | The ladle moves. |
| Bowl | 21.46 s | A woman reaches out and takes a bowl from a large hand. |
| Bowl | 31.58 s | The standing person sits down. |
| Telephone | 9.29 s | Person moves away from phone, arms outstretched. |
| Telephone | 15.83 s | A hand reaches out and holds the telephone receiver forward. |

**Bowl.** The old automatic review identified receipt at 20.167 seconds of source time. The new one established it at 18.750 seconds and started a pause at 18.792. It includes the reach and the transfer once. The earlier action is weak. The man holds a ladle over a bowl, then moves the bowl toward her. “The ladle moves” fails to connect these actions, and the line begins at source time 17.208, one frame into the next shot. The listener still has to infer who gives her the bowl. The posture descriptions are terse. The surface on which the staff rests is less certain than the line implies. A later head movement lost its slot because there was no safe gap for a detail.

**Telephone.** The old automatic schedule retained only the movement away from the phone. The new one also captures the extension. The model correctly stops short of acceptance. It misses the establishing view, the lift as a distinct action, the identity of the person extending the receiver and the image inside it. The first line is awkward English and starts late in the movement. Both scenes open with over nine seconds before the first description.

## What changed

Qwen3-VL 4B observes the scene and chooses actions and additional views. A rule detects possible exchanges in those observations. The agent can then compare wide and close frames, ask for a structured second reading, check what remains in hand and investigate disputed motion. Qwen3.5 9B supplies an independent view. The two models first identify objects without seeing the other model's labels. The checks for release, timing, disclosure and uncertainty are implemented in code. This is a bounded agent with explicit safeguards.

The initial visual reads still hallucinated a hammer, an anvil and a spear. Continuity checks blocked those names. A first isolated view of the telephone suggested a microphone. After seeing prior context, both models independently reported a telephone receiver and an extension. Neither produced sufficient evidence of a release.

The two observers agreed on the utensil but disagreed about its target. In the final cross-cut check the 4B model called the container a pot and marked the link different. The 9B model called it a bowl and marked it the same. Both withheld a longer sentence. The system preserved the independent handoff and did not project a later object name into an earlier shot.

## Reproducibility and limits

* These are two known development clips, 1,320 source frames at 24 fps in 18 segments. A motion scan uses every frame. The vision models only see selected frames. Development used discrepancies observed on these same clips. No held-out accuracy estimate or blind-listener approval follows from these results.
* A [fresh run](first.json) used two new imports, 81 model calls and no visual cache hits. It produced four lines and two lines. A [second review](results.json) reused those observations, ran a new visual motion query and added one short ladle line. The [final review](linked.json) added two independent cross-cut calls. Its eight deliverables match the second review by SHA-256. The final review reused 15 visual answers. The comparisons isolate changes to review logic by sharing the original inputs.
* The audition read the complete automatic decision file, rejected approvals, synthesized every proposal using Kokoro Heart, and applied Adaptive timing. It checked that every proposal was spoken or accounted for, and that every line, priority and evidence time matched. No human chose, edited, rescheduled or replaced any sentence. Uploads still require editor approval. The source digests are used for attribution only.
* On decoded audio, the seven cues overlapped none of the 27 detected speech intervals. The 40-second clip gained 6.417 seconds in four pauses and the 15-second clip gained 4.667 seconds in two pauses. Minimum waveform correlation with source dialogue after adjusting for pauses was 0.99823 and 0.99970 respectively. This checks signal preservation and timing. Speech detection may miss words and does not measure comprehension, fluency or distraction.
* The [earlier automatic schedule](../story/results.json) had four and one lines. More spoken lines alone do not establish quality. On these CPU servers the initial stage durations totaled about 28 minutes for 55 seconds of footage. A real-time service and full-length films have not been demonstrated.
* The follow-up priority is earlier hand localization, tracking the supported item separately from nearby implements and detecting stale descriptions when a change of shot intervenes. Test new clips with different objects, failed offers and reversed exchanges. Ask a blind listener to identify who held each item, who moved, and which handoff actually finished.

## Hosted Sentry verification

The Sentry CLI returned every expected span ID and the recorded input and output token sums. Each complete pair uses nine trace segments per film. Long operations are split into separate traces. The three comparisons share the first six stages of each clip. Counting each trace once across the study gives **30 traces, 367 spans, 216 tool calls and 84 model calls**. The validator also checked local parentage and scanned payloads for media references, project access keys and sample text. Project membership is needed to open the hosted links.

| Scene | Evidence | Decision | Audio |
|---|---|---|---|
| Bowl | [Object recheck](https://chukwuebuka-henry.sentry.io/explore/traces/trace/5402214cc556420d89f4b9608817b80e/) · [Motion](https://chukwuebuka-henry.sentry.io/explore/traces/trace/7aca9127c7ab4665a7c22e1ec8a4d16c/) | [Cross-cut review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/e20a7172a2e7485790f718bf9be465b0/) · [Continuity](https://chukwuebuka-henry.sentry.io/explore/traces/trace/cfe4537f600c413cb6e1e6f0506d36f8/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/89d65c97a43b4e398cb9140d045a8d4a/) |
| Telephone | [Object recheck](https://chukwuebuka-henry.sentry.io/explore/traces/trace/1034fb8ff0704282b6d36f8a0ec82b97/) | [Review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/b534a61373ef49738f28afe941e0293d/) · [Continuity](https://chukwuebuka-henry.sentry.io/explore/traces/trace/63d11862b074429594860573b70ddbb6/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/47d3d5455b144fd5b90801b9e46f6b47/) |

[Study protocol](PROTOCOL.md) · [Replay instructions](REPLAY.md) · [Reference observations](../story/PROTOCOL.md)

Excerpts from [Sintel](https://archive.org/details/Sintel) © 2010 Blender Foundation and [Elephants Dream](https://archive.org/details/ElephantsDream) © 2006 Orange Open Movie Project Studio, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Trimmed and resized, with synthesized narration and automatic pauses.
