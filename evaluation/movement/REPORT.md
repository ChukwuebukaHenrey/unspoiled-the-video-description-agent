# Following the action before the outcome

All three requested moments are audible in the two development scenes. The first run on the new film exposed a different problem. The agent can discard an important action even when two models describe it, and it can accept an incorrect description of a different action.

## Listen

Open **/agent-listen**. The three mixes, isolated voices, videos and transcripts below come directly from Adaptive timing and Kokoro Heart. The isolated tracks keep the same silences. No human supplied, selected, retimed or corrected any spoken line. These clips are research outputs. No editor approval was issued.

| Film | Film audio | Narration only | Video | Text | Source → player |
|---|---|---|---|---|---|
| *Sintel* | [Mix](../../data/sample/agent/bowl.m4a) | [Voice](../../data/sample/agent/bowl-voice.m4a) | [Watch](../../data/sample/agent/bowl.mp4) | [VTT](../../data/sample/agent/bowl.vtt) | 40 → 48.54 s |
| *Elephants Dream* | [Mix](../../data/sample/agent/telephone.m4a) | [Voice](../../data/sample/agent/telephone-voice.m4a) | [Watch](../../data/sample/agent/telephone.mp4) | [VTT](../../data/sample/agent/telephone.vtt) | 15 → 20.58 s |
| *Big Buck Bunny* | [Mix](../../data/sample/agent/meadow.m4a) | [Voice](../../data/sample/agent/meadow-voice.m4a) | [Watch](../../data/sample/agent/meadow.mp4) | [VTT](../../data/sample/agent/meadow.vtt) | 21 → 23.96 s |

## What the listener hears

Player time includes automatic pauses. Source time is the position in the original clip when narration starts. Each row quotes the agent verbatim.

| Scene | Source | Player | Line |
|---|---:|---:|---|
| Bowl | 14.83 | 17.50 | The man pours from the ladle into the bowl. |
| Bowl | 17.96 | 22.50 | The man brings the bowl closer. |
| Bowl | 18.79 | 24.42 | The man gives the bowl to the woman. |
| Bowl | 22.92 | 30.58 | The man sits. |
| Telephone | 13.13 | 15.83 | The person lifts and holds out the telephone receiver. |

**Approach.** The footage shows a lean and the bowl moving closer. There is no clear view of footsteps. Both visual models classified the held item moving toward the other person. The new line uses frames 415, 422 and 430. The later release is established at frame 450. The editor can approve the approach and exchange separately. The voice repeats “The man” several times.

**Sitting.** The previous output started at 25.71 s of source time, after the cut at 25.00 s. The first new review disagreed about a bend or a sit and found no safe break for the late cue. The closer inspection compensated for camera movement and used the same frame interval. Qwen3-VL 4B and Qwen3.5 9B agreed the man was seated by frame 549. The mix holds that frame and starts narration 2.79 s earlier in the source timeline. The line describes the resulting pose and omits the initial bend.

**Telephone.** Both models saw upward motion in frames 245, 265 and 288. The 9B writer added a dangling pronoun. The initial validator also rejected a valid 4B sentence because it expected the object before the conjunction. The new rule accepts two verbs sharing one object and continues to reject the invalid version. The agent generated the sentence again. It waits until the extension is confirmed, near the end of the shot, and makes no claim that anyone took the receiver. It leaves the holder unnamed. One later proposed detail was skipped for lack of a safe break.

## First test on a different film

The previously unused excerpt of *Big Buck Bunny* runs from 01:15 to 01:36. The film was outside Unspoiled’s evaluation history. The pretrained models' prior exposure is unknown. The agent used frozen revision `d451d22` without a prior project, image cache or test notes. The three lines below are its entire first recording.

| Player | Unedited line | Check against the picture |
|---|---|---|
| 0.50 s | Rabbit sniffs flowers, eyes wide. | The nose is close to the flowers. Sniffing is an interpretation of slight movement. |
| 4.75 s | Rabbit lies on grass as pink butterfly lands on its head. | Incorrect. The overhead view shows the rabbit looking up as the butterfly flies past. The footage does not establish a landing. |
| 20.96 s | Rabbit brings red object to mouth, then lowers it. | The rabbit raises the object to its face and lowers it. The line arrives near the end. |

A red object falls around 8.7 s. The rabbit bends and picks it up around 12.2–12.7 s. Neither action is explained in the soundtrack. The director and reviewer repeated the same wording about the pickup, including a questionable hand assignment. The continuity rule treated the repeated wording as an unverified revision and suppressed the entire line. The previous shot's reference to the object appearing was suppressed for the same reason. The gap was caused by the decision policy, with no lines dropped by the scheduler on this film.

**Next test.** When a reviewer repeats a draft, ask it to verify the movement from the frames independently of the object's name, color and left or right hand. Keep only what the pictures support. Test the change on another reserved film. Automatic timing and speech checks cannot tell us how well blind listeners can follow the scene.

## Sentry and verification

The final three recordings account for **27 hosted stage traces, 337 spans, 173 tool calls and 88 model calls**. The 4B model made 74 calls and the 9B model made 14. The validator matched span IDs, hierarchy and token totals against Sentry. Across both development passes and the separate writer diagnostic, including the new film and counting shared inputs once, the study produced 34 distinct verified traces, 451 spans and 107 model calls.

| Scene | Evidence and earlier checks | Final review | Continuity | Soundtrack |
|---|---|---|---|---|
| Bowl | [Wide view](https://chukwuebuka-henry.sentry.io/explore/traces/trace/e55fd888b02b47fa88925e23953b52ba/) | [Posture](https://chukwuebuka-henry.sentry.io/explore/traces/trace/939510c91d234d20919edb80b1736219/) | [Sequence](https://chukwuebuka-henry.sentry.io/explore/traces/trace/31e23b24697a44b8b514a2b6f257b5fe/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/5027e2fb5ee643f18e4f5e56330edd87/) |
| Telephone | [Lift](https://chukwuebuka-henry.sentry.io/explore/traces/trace/dca8025884ce492ab1dab3c70edf89d9/) · [Rejection](https://chukwuebuka-henry.sentry.io/explore/traces/trace/bd002deb196c45e3a3d0f57748335215/) | [Writer](https://chukwuebuka-henry.sentry.io/explore/traces/trace/b9a9e4f87d164183b6cf2ebc07f50b51/) | [Sequence](https://chukwuebuka-henry.sentry.io/explore/traces/trace/a2e1df3249ca44d5a1a2e30d77f9d6b5/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/addba10778414c68b4b3335da782e59e/) |
| Meadow | First pass | [Visual review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/ffab9eadd9ce4275b1119d1802dfd85e/) | [Omitted pickup](https://chukwuebuka-henry.sentry.io/explore/traces/trace/789bcac15781428ba3ddbcca815b9cd9/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/234c6aeb79ef4e778f347135c5a79ff8/) |

All three imports and initial surveys were fresh. The bowl clip matched all prior sampled frames. Two telephone frame encodes differed slightly despite identical source bytes, so no prior-study cache was used for the telephone. Later review passes reused matching image requests, with 29 cache hits in the final bowl run, eight in the final telephone run and zero on the new film. The final scripts, timings and mixes were generated automatically.

All eleven narration starts matched the corresponding decoded video frames and fell inside the source shots. No narration overlapped the 28 intervals marked by automatic speech detection. These included one interval on the nonverbal third soundtrack. The checker does not guarantee every word or sound was detected. The study also passed 120 JavaScript tests and seven Python tests. Playback checks covered rapid switching, keyboard control, downloads, voice alignment, transcripts, offline use and a 320-pixel viewport.

[Protocol](PROTOCOL.md) · [Replay](REPLAY.md) · [First development passes](wide.json) · [Writer check](writer-checks.json) · [Final decisions and hashes](results.json) · [Comparison](comparison.json) · [Encoded frame checks](sync.json)

Excerpts from [Sintel](https://archive.org/details/Sintel) © 2010 Blender Foundation, [Elephants Dream](https://archive.org/details/ElephantsDream) © 2006 Orange Open Movie Project Studio and [Big Buck Bunny](https://archive.org/details/BigBuckBunny) © 2008 Blender Foundation. All three use [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Unspoiled trimmed and resized the footage and added automatic pauses and synthetic narration.
