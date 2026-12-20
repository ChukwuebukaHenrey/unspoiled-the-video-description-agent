# Unspoiled on Kaggle

December 20, 2026 · Private evaluation · No competition submission

**Current build.** The [fifth pass](#fifth-pass-with-targeted-checks) is in the editor and audio pack. The walkthrough compares the first and third passes. The telephone line survived three consecutive runs. The fruit exchange and the bird rescue remain unresolved. Keep human approval on for every line.

The goal is to hear who does what in a film, preserve the original dialogue and avoid premature revelations. A technically successful model run can still fail that listening test. All three tested excerpts are short. The results cannot establish performance on a whole film or replace listener feedback.

## The experiment

We tested a 5.29-second telephone excerpt from *Elephants Dream*, a 21-second fruit exchange from *Caminandes 3 – Llamigos* and a 16-second excerpt from *Sprite Fright*. The last film was new to our evaluation. Its [visual key](HOLDOUT.md) was frozen before the first run, then used to assess omissions and false claims. Later passes are development tests on known material. We cannot determine the films' presence in model training.

Each fresh project started from an MP4 with no manual cues or model cache. We repeated speech and cut detection and checked that the disclosure settings and normalized movie hashes matched across comparisons. Where a new H.264 encode differed, the comparison used the earlier normalized file and retained the fresh encode privately. No title, reference notes, prior review, human corrections or future scene summaries were supplied to either model.

The Node agent runs the same observation, contact, direction, dispute, review and continuity code on the GPU and CPU paths. The Qwen3-VL 4B director can request a closer view, use context, revise or stay silent. Qwen3.5 9B reviews visual claims. Each Kaggle session confirmed separate GPU memory increases on device 0. The local workspace prepares the media, measures Kokoro speech and mixes the audio with FFmpeg. A research audition speaks only the agent's own proposals that fit the playback policy. The editor requires an explicit check for every exported line.

## First two passes

| Scene | Initial GPU result | Second pass |
| --- | --- | --- |
| Telephone | The reviewer replaced a lift with a bald man holding a black object toward a seated person. The line about the floor had no safe gap. | The models named the receiver but labeled the action differently. No spoken line. |
| Fruit | No spoken lines. One model read a transfer while the other saw a lift. | “Penguin holds berries while llama looks on.” No explanation of who offered the fruit or how the recipient got it. |
| Forest | “A hand holds a yellow frog over a notebook.” The animal was a bird. The cylinder description did not fit. Zero of four core actions conveyed. | No spoken lines. Zero of four core actions conveyed. |

The second pass increased the visual token limit from 96 to 224, added an independent visual inventory for newly introduced details, and routed more outward movements and partial exchanges to evidence checks. It removed the incorrect animal label but left the listener with less information. Removing a false claim by omitting the entire event is a coverage failure.

**Independent audio checks.** An AI listener received only anonymous mono files, with no captions, scripts, titles or images. It inferred a phone from the soundtrack but could not tell what the object was from the narration. It heard a reference to a wagtail in the forest dialogue and could not reconcile that with “frog.” It could identify a penguin with berries in the second fruit mix but could not say how it acquired them. No human or blind participant has evaluated these tracks yet.

## Third pass with structured model replies

**The telephone lift came through clearly. The fruit exchange and bird rescue were still hard to follow.** This run constrained the director and reviewer to a small set of commands and retained the 224-token image limit. The table quotes every spoken line in order, without editorial changes. Adaptive playback can pause the picture and original soundtrack to make room for narration.

| Scene | Unedited narration | Adaptive pauses | Final length |
| --- | --- | --- | ---: |
| Telephone | “The bald figure lifts and holds out the telephone receiver.” | One 3.17 s hold on the last frame | 8.46 s |
| Fruit | “creature lifts head and erects ears.” “Llama lowers head toward berries.” | One 0.42 s pause | 21.42 s |
| Forest | “Girl shifts notebook to left hand while stepping forward.” “The hand releases the creature from the cage.” “Child releases bird.” “Creature vanishes from air.” | Four pauses totaling 6.21 s | 22.21 s |

The telephone line began at 5.125 s, just before the clip ended. A separate approach line had no safe break. In the fruit scene a later motion check withheld a draft about the penguin picking up berries. The remaining lines never explained how the berries changed hands.

The forest scored **0/4** against the [frozen visual key](HOLDOUT.md). The narration missed the plastic rings trapping the bird, the girl lifting it, her pulling the rings off and the bird flying from her palm. The cage was invented. “Child releases bird” gave no account of how she freed it, and “vanishes” left its flight unexplained. Three additional proposals had no safe break.

The [forest review trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/d4d7fe512de0435d8dfe35cf2550cc00/) shows seven draft comparisons. Across the three clips, the worker recorded **KEEP on all 11 comparisons** by the 9B reviewer, including the cage claim. A separate recovery attempt in the fruit scene was rejected as unsupported. Later checks could still suppress a line. The acceptance rate measures the reviewer's tendency to agree, and the forest example shows why agreement alone cannot establish accuracy.

**Audio-only check.** A separate AI listener heard the receiver being lifted and held out but could not identify a recipient. It was unsure which other animal was near the berries. It inferred a cage and possibly two rescuers, found the disappearance ambiguous and noticed the pauses. This is an automated comprehension check. Human listening, including feedback from blind or low-vision viewers, remains outstanding.

## Fourth pass with an independent look at the frames

**The extra check rejected too much.** After the reviewer accepted a draft, we asked the same 9B model to describe the frames again without showing it the draft. The agent then required the two descriptions to support each other. This blocked the invented cage but also withheld every one of the 11 drafts sent for a second look. Spoken coverage fell from seven lines to one.

| Scene | Unedited outcome | Adaptive playback |
| --- | --- | --- |
| [Telephone](https://chukwuebuka-henry.sentry.io/explore/traces/trace/caf1138fbec842f89c26383fad447e5a/) | “The bald figure lifts and holds out the telephone receiver.” A separate movement check preserved the lift. The agent withheld “Person moves closer to telephone.” | 8.46 s including a 3.17 s final hold |
| [Fruit](https://chukwuebuka-henry.sentry.io/explore/traces/trace/bb16ab17885848f88d57e2061ff97041/) | No narration. The previous line “Llama lowers head toward berries.” was withheld along with the rest of the scene. The exchange remained unexplained. | 21 s of original audio |
| [Forest](https://chukwuebuka-henry.sentry.io/explore/traces/trace/85b504f9522644fba3fa71993dcd786d/) | No narration. The agent rejected “The hand releases the creature from the cage.” It gave no account of the actual rescue or flight. The score remained **0/4**. | 16 s of original audio |

The fruit and forest decisions happened before scheduling. Neither clip had a proposed line left to fit into a gap, so the renderer produced no narrated file for either one.

| Review tool | Telephone | Fruit | Forest | Outcome |
| --- | ---: | ---: | ---: | --- |
| `compare_draft_to_film` | 1 | 3 | 7 | 11 KEEP |
| `read_independent` | 1 | 3 | 7 | 9 unsupported and 2 protected, all withheld |
| `compare_accounts` | 0 | 0 | 2 | Both comparisons ended without a spoken proposal |
| `recover_action` | 0 | 1 | 0 | 1 unsupported |

Only two independent reads reached the comparison of accounts. These two calls are included in the 11 independent decisions. The remaining nine stopped earlier. The label `protected` grouped ambiguous wording, invalid evidence or phrasing, and identity restrictions under one outcome. Both instances occurred in the fruit scene. No protected name was configured, so neither counts as a detected spoiler. The trace cannot distinguish the exact rejection reason within that group.

## Fifth pass with targeted checks

The fourth pass rejected every ordinary draft that entered the extra check. We kept the original evidence check and image review for routine body motion. Claims about transfer, release, containment and other changes in object state now get the additional unprompted read. The agent can also request a closer sequence of frames around a possible transfer or departure. The [fifth run](targeted.json) took the same three inputs through all six visual stages on one T4. The table gives every spoken line in order. None was edited.

| Scene and review trace | What played | What the evidence showed |
| --- | --- | --- |
| [Telephone](https://chukwuebuka-henry.sentry.io/explore/traces/trace/6297bbb49e614374bdc7de7e47baf827/) | “The bald figure lifts and holds out the telephone receiver.” | The onset was 5.125 s. The film ended with a 3.17 s hold. An approach draft had no safe gap. The narration did not invent a recipient. |
| [Fruit](https://chukwuebuka-henry.sentry.io/explore/traces/trace/cee64f49a6834edfabd492b5b8f74b8d/) | “creature lifts head and erects ears.” “Llama lowers head toward berries.” | Two lines returned. The llama offers fruit to the chick, who takes one piece. The 4B model failed the check for contact, a single piece changing hands and consistent labels on frames 312, 328, 344 and 360. That ended the check before escalation. The two lines omit the exchange. |
| [Forest](https://chukwuebuka-henry.sentry.io/explore/traces/trace/1659733f1dbe4f5eacfbdf4ee7127646/) | “Girl shifts notebook to left hand while stepping forward.” | The cage and disappearance claims were withheld. The models disagreed on the support change across frames 254, 264 and 274. No rescue or flight was narrated. The score stayed **0/4**. The remaining sentence is also misleading. In frames 73–136 the notebook is already in the girl’s left hand. The editor now flags handedness for review. |

The unprompted check ran six times. It withheld all six drafts. Keeping ordinary movement outside the extra check brought back three lines. The narrower scope also let the erroneous notebook claim through. These results show a tradeoff between false claims and silence. They do not establish a net accuracy improvement. The four remaining lines played in 48.96 seconds of audio with three holds, adding 6.67 seconds to the source. There were zero overlaps with 25 detected speech intervals. Minimum correlations were 0.993 for original voices and 0.858 for narration.

**Fresh listening check.** A separate AI listener received three anonymous mono files without scripts, frames, titles or prior discussion. It heard both parts of the phone action and could not establish who took the phone. It heard a creature and a llama but could not connect them or explain the exchange. It inferred a distressed bird from dialogue and could not describe how the girl helped it. It accepted the notebook switch as stated. The listener found the narration clear and heard the soundtrack cut off abruptly for the telephone and forest descriptions. A human listening session is still outstanding. Use the [private organizer guide](LISTENER-GUIDE.md) after the first retelling.

**Evidence boundary.** The Sentry CLI supplied the review decisions, tool names, model identities, clocks, parent relationships and usage. It omitted two custom booleans on the new tools. The audit checked those values against the original worker and forwarded SDK spans and marked them as absent in the hosted reply. These local readings explain the exchange failure and departure disagreement above. Later forwarding also creates a short text label from each boolean. Automated tests cover that conversion. Hosted visibility of those new labels has not been retested. The original traces and mix were left intact.

## Latency and evidence

| T4 session | Setup and shutdown | Analysis job | Notebook total |
| --- | ---: | ---: | ---: |
| [Initial telephone](hosted.json) | 233.717 s | 132.941 s | 366.658 s |
| [Initial fruit and forest](hosted.json) | 236.261 s | 179.426 s | 415.687 s |
| [Second pass with all three](repeat.json) | 180.985 s | 193.407 s | 374.392 s |
| [Third pass with structured replies](structured.json) | 164.676 s | 202.558 s | 367.234 s |
| [Fourth pass with independent reads](independent.json) | 178.391 s | 242.448 s | 420.839 s |
| [Fifth pass with targeted checks](targeted.json) | 160.802 s | 225.550 s | 386.352 s |

The first two notebooks together took 782.35 seconds. Batching the same three inputs and overlapping the downloads took 374.39 seconds in the next notebook. This is a measured comparison of two configurations, with different session counts, image settings, model outputs and network conditions. GitHub scheduling, the Kaggle queue, polling, local import, local rendering and manual review all fall outside these clocks.

In the [first GPU observer trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/35c356dc2ca745c4a0d9e5c77dace1e8/), the 4B calls took 107.39 s and 1.62 s with identical input token counts. In the batched rerun the first 4B and 9B calls took 104.46 s and 21.87 s. The later 21-second and 16-second clips took 24.82 s and 30.62 s for analysis respectively. This supports reusing a session for multiple clips. It supplies no guarantee about a fresh upload's wait. The workflow checks free quota and disables submission if pay-to-scale is enabled.

On the third pass the telephone, fruit and forest analyses took 152.016 s, 20.535 s and 29.664 s respectively. The telephone ran first and included the first 4B and 9B calls at 104.033 s and 21.620 s. The analysis job also includes 0.343 s outside the individual clip timers. Local imports took another 13.239 s and rendering took 42.525 s across all three clips.

The fourth pass took 156.370 s for the telephone, 32.215 s for the fruit and 53.563 s for the forest. The first calls took 105.119 s on 4B and 22.845 s on 9B. Local imports took 14.087 s. The 6.194 s spent on rendering and timing reflects how little survived review. Only the telephone required a mix.

The fifth pass spent 150.722 s on the telephone, 25.335 s on the fruit and 49.210 s on the forest. Local imports added 15.738 s and local rendering and timing added 32.517 s. The T4 reported separate memory increases of 3,689 MiB for 4B and 6,168 MiB for 9B. Its first calls took 102.567 s and 21.347 s respectively. These are batch measurements. A new browser upload starts a separate cold session.

We matched 120 distinct traces from five passes with hosted Sentry, including model and tool names, start and end times, parent spans and token counts. Each pass had 24 traces and zero cache hits. The saved private worker output supplied the earlier review verdicts. On the last two passes we also checked the supported review decision labels against Sentry. The audit files in the repository contain counts, timings and trace IDs.

| Pass | Spans | Tool calls | 4B calls | 9B calls | Input tokens | Output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | 191 | 93 | 47 | 15 | 18,773 | 1,377 |
| Second | 182 | 83 | 49 | 14 | 33,659 | 1,463 |
| Structured | 223 | 113 | 52 | 22 | 40,160 | 1,412 |
| First three combined | 596 | 289 | 148 | 51 | 92,592 | 4,252 |
| Independent | 215 | 98 | 51 | 30 | 50,332 | 1,695 |
| First four combined | 811 | 387 | 199 | 81 | 142,924 | 5,947 |
| Targeted | 226 | 108 | 54 | 28 | 48,788 | 1,617 |
| All five combined | 1,037 | 495 | 253 | 109 | 191,712 | 7,564 |

## Release checks

The private prototype passed 252 JavaScript and 60 Python tests on December 20. The Python count includes 12 in the private workflow repository. The following checks were run separately.

- At 320 and 1,280 pixels, the actual editor opened, played and removed a new copy of each saved film. All six copies started with zero approvals, seven matching source and analysis traces, and export disabled. Left and right hand claims acquired a visible warning and an accessible description. Edits removed stale warnings. Removed video links returned HTTP 404.
- The hosted listening page played the three numbered tracks. The offline page also played two earlier local sound replays. Keyboard controls, accessible audio labels, exclusive playback and hidden titles passed at both widths. These browser checks do not replace a human accessibility evaluation.
- The recovery test rejected a modified archive and accepted the exact matching original. The private workflow used its existing read-only repository permissions. The cloud workspace could not fetch GitHub's temporary storage redirect directly. We retrieved the matching ZIP through the connected GitHub app and verified the dispatch, archive ID, bytes and digest. A new job can still require ZIP import.
- The video compares the first and third passes. The editor, offline audio files and mobile ZIP use the fifth. The delivery script checked every current audio file against its measured mix and saved proposal, and matched the audio hashes across the three delivery formats.

**Decision.** Suitable for a private demonstration with explicit editorial review. The agent still misses events and makes unsupported claims. The listening test with a person has been postponed. The prototype processes short excerpts up to 60 seconds. Full films, production load and ongoing hosting have not been validated.

## Audio

The [decoded audio checks](../continuity/check_audio.py) found all seven third-pass lines and zero overlaps with 25 detected speech intervals. Six holds added 9.79 s across 42.29 s of source footage. The lowest correlations were 0.993 for original speech and 0.858 for synthesized narration. The detector can miss speech, and these measurements cannot establish comprehension or factual accuracy.

The fourth telephone mix was byte-for-byte identical to the third. Its single line began at 5.125 s and lasted 3.184 s. The decoded audio check found zero overlaps with five detected speech intervals. FFmpeg measured the full mix at −27.7 dBFS mean and −10.3 dBFS peak. The isolated narration track, including silence, measured −29.0 dBFS mean and −7.9 dBFS peak. These are signal levels. The previous AI listening check still applies to this identical recording, and no human listener has assessed it.

The [six earlier replays](SOUND.md) retained 19 descriptions and reduced mid-film playback restarts from 13 to 8. Later, a partial hold in the forest test exposed another problem. After the picture resumed, music masked the end of a line. The revised filter applies the existing level check only to the section where the voice and film actually coincide. On a local replay of that 1.26-second section, the decoded voice correlation rose from 0.493 to 0.818. The full line went from 0.717 to 0.932. The original recorded trial was kept unchanged. Better audibility does not correct its factual error.

The [operator notes](../accelerator/README.md) explain the private workflow, retention, ZIP verification and local replay. The [captioned demonstration](demo/README.md) includes the first failed GPU lift. See the [source credits](../../data/sample/gpu/README.md) and [submission checklist](../delivery/CHALLENGE.md).
