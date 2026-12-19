# Following the action through dialogue

**Decision** · Keep Adaptive as the default for the edited listener demo. Keep a person in control of each line for new films. The two-model agent can now propose useful movements through dialogue. It still misses steps, sometimes guesses the wrong object and often describes an action too late.

## What the agent actually did

We fixed a [reference checklist](PROTOCOL.md) before inference. The experiment used the same 40 seconds of *Sintel* as the earlier fireside test, plus 15 seconds of *Elephants Dream*, new to this suite. We cannot establish whether either model encountered the films in training. After the first pass we inspected mistakes, adjusted the code and reused the same image observations. These are development results on two short clips. They cannot establish general accuracy or listener comprehension.

A motion scan examined 1,320 frames at 24 fps. It identified 12 segments in *Sintel* and six in *Elephants Dream*. The vision model sampled three images per segment, even during speech. The scan does not give the language model every frame. Detected cuts can be wrong and fast actions can fall between samples.

Qwen3-VL 4B observes the scene and chooses whether to draft, stay quiet, defer or request a closer look at hands, posture or continuity. It can use the previous two endings, one additional view and a bounded rewrite. A held shot clears its working memory. Qwen3.5 9B checks proposed lines against images and tries to recover malformed or uncertain observations. We expanded the 9B check to every proposed line after the primary model confirmed errors in its own notes. It still sees the draft while checking it, so agreement can reflect a shared mistake. A separate set of rules checks adjacent objects, protects a supplied name until its release time, and schedules measured Kokoro audio. No unchecked draft reaches a listener.

| Stage | Sintel | Elephants Dream |
| --- | ---: | ---: |
| Shots overlapping detected speech | 12 of 12 | 4 of 6 |
| First director, proposed lines | 0 | 0 |
| Revised 4B director, proposed lines | 7 | 4 |
| After visual review and continuity rules | 5 | 2 |
| Would fit Adaptive using Heart, before editing | 4 | 1 |
| Would fit Standard using Heart, before editing | 0 | 0 |
| Would fit Extended using Heart, before editing | 5 | 1 |

These counts measure how much narration would be scheduled if an editor accepted every draft unchanged. We never published those drafts as the listening sample. A greater number of lines can include more mistakes.

### By the fire

* The original four-line demo included the crouch and the receipt but skipped the lead-up and the man sitting opposite her. In the new experiment a rigid parser initially dropped two valid three-field observations. Accepting reordered fields recovered both while still rejecting missing or duplicated fields.
* The 4B model mistook a prop for a hammer and anvil, then a spear. The 9B reviewer repeated those claims. The final checks held the cosmetic rewrite and conflicting prop labels. They cannot prove every remaining object is correct.
* The 9B reviewer saw the crouch and invented stirring. The supported opening pose survived on its own. Its earliest evidence moved from 12.000 to 9.917 seconds. A second sitting action was retained without the unsupported claim of putting something in his lap.
* The model saw the offering gesture, but said he offered the **ladle**. The next shot supported a **bowl** changing hands. We held the earlier line and retained the receipt, without moving information from the later shot backwards. The agent still needs an editor for preparation and offering. It found the receipt around 20.17 seconds, about 2.5 seconds after the edited onset.
* The automated Adaptive schedule would play the release, crouch, receipt and sitting action. It misses the separate offer, earlier staff movement and last eye opening. The edited mix describes a ladle over a bowl without specifying the liquid or inventing a walk.

### The receiver

* The first model alternately called the phone a microphone and a telephone. It also invented a bloody hand and a reach toward the receiver. The review corrected the direction of the younger man's movement away from the telephone. The automated line is still late and lacks a natural subject.
* The older man's extended receiver was visible in the 4B notes. The second model held that description, losing a useful action. The younger man taking the receiver was never established. We did not narrate acceptance.
* The last close-up was misread as a metallic object with red centers. This draft remains wrong and had no safe space before the clip ended. The editor supplied the description of the eyes. Timing alone would have hidden the visual error.

## Reviewed listening tests

The [edited cues](edited.json) were written against the films after inspection and kept out of inference. Standard only uses natural gaps. Adaptive can extend a gap for a key action. Extended can also extend it for a detail. All three modes skip a line if no safe position is found within two seconds of its proposed onset. A normal gap reserves 200 ms around detected speech. When necessary a hold can use a 120 ms guard at a break. Insertions use whole 24 fps frames. The renderer extends only the missing time plus a short margin and fades the edges. The browser translates between the source clock and the listening clock when changing voices, mode or description state.

| Edited movie and voice | Standard | Adaptive | Extended |
| --- | --- | --- | --- |
| Sintel · Heart | 6 lines, 40.00 s | 9 lines, 43.38 s | 10 lines, 44.46 s |
| Sintel · Michael | 5 lines, 40.00 s | 9 lines, 44.29 s | 10 lines, 45.67 s |
| Elephants Dream · Heart | 3 lines, 15.00 s | 6 lines, 20.67 s | 6 lines, 20.67 s |

The first renderer lost one frame. Separate picture and audio concatenation fixed the mismatch. Extending only the shortfall reduced the extra time in the Heart fireside mix from 4.92 to 3.38 seconds. We checked nine encoded outputs. None of the scheduled lines overlapped detected speech. All 141 comparisons of decoded speech windows against the time-shifted source had waveform correlation above 0.997. The detector can miss speech, music, purposeful silence or effects that carry the story. Adaptive lengthened the second film by 38%. A blind or low-vision listener still needs to judge whether the pauses and level of detail work.

## Tracing and reproducibility

The [shot ledger and trace IDs](results.json) contain the model outputs for these licensed test clips and the separate edited results. Hosted Sentry indexed all 43 selected study traces, including 96 model calls. We checked parent links and token fields locally. We matched hosted span counts and token totals for the revised Sintel director and the Elephants Dream visual review, plus the second continuity trace. The traces we checked contained no movie payloads, dialogue text, prompts or completion bodies. Output text in this repository is from the local evaluation files.

* Sintel · [4B director](https://chukwuebuka-henry.sentry.io/explore/traces/trace/b413623d1169490c81573a510a306cb4/) · [9B check](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8249b708a21d44a98022432b3b167a6b/) · [continuity](https://chukwuebuka-henry.sentry.io/explore/traces/trace/153e169189f946908ceaba9fafe42267/) · [edited mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8b313b73bd2f42af94993b894b08f426/)
* Elephants Dream · [4B director](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8a4b0ed2a3dd43b2b10ce004e82cf646/) · [9B check](https://chukwuebuka-henry.sentry.io/explore/traces/trace/93c267f413cb4b16bdcfcd35a028deed/) · [continuity](https://chukwuebuka-henry.sentry.io/explore/traces/trace/c53528e32d00472ca1de649e0fe0719d/) · [edited mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/521b9205b1dd4ae6977f0d44df54b703/)

Models ran on local CPU servers in the Cloud workspace. The observer, revised director and visual review took about 15 minutes in aggregate for the 40-second film and 8 minutes for the 15-second film. Some stages competed with other tests. This is offline processing. It is too slow for live description or feature-length movies.

For a new development run, set up local models, upload dependencies and Kokoro as described in the [README](../../README.md). Use a fresh private working directory for each film. Obtain the [Sintel source excerpt](../transfer/PROTOCOL.md) and prepare the second excerpt below. Run the two survey commands, then the two director commands, then verify, finalize and render. For evaluation/story/final.mjs only the revised director is required. The historical v1 comparison used commit d0495cd. The validator additionally needs the historical trials, local SDK log and fresh Sentry CLI JSON in the private study folder. No tokens, working files or model weights are packaged.

```sh
ffmpeg -ss 165 -i ed_1024_512kb.mp4 -t 15 -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -movflags +faststart receiver.mp4
node --env-file-if-exists=.env.sentry evaluation/story/survey.mjs fireside.mp4 .local/story/fire
node --env-file-if-exists=.env.sentry evaluation/story/survey.mjs receiver.mp4 .local/story/phone
node --env-file-if-exists=.env.sentry evaluation/story/direct.mjs .local/story/fire v2
node --env-file-if-exists=.env.sentry evaluation/story/direct.mjs .local/story/phone v2
node --env-file-if-exists=.env.sentry evaluation/story/verify.mjs
node --env-file-if-exists=.env.sentry evaluation/story/final.mjs
node --env-file-if-exists=.env.sentry evaluation/story/listener.mjs
OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/story/media.py
node --test --test-isolation=none
```

*Sintel* © 2010 Blender Foundation, [source](https://archive.org/details/Sintel). *Elephants Dream* © 2006 Orange Open Movie Project Studio, [source](https://archive.org/details/ElephantsDream). Both excerpts are used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), trimmed, resized and mixed with new narration and optional pauses. No endorsement is implied.

The next experiment should compare independent descriptions of each object before showing the 9B model a proposed line. Test additional interrupted and refused handoffs on unseen footage, measure timing from the first visible movement, and ask blind listeners what they understood before the next spoken response.
