# Checking the staff, handoff and crouch

The editor cleared “He lowers his staff.” and “She takes the bowl.” It still flagged the invented bow and the reversed handoff. The [original test](../transfer/REPORT.md) measured the separate visual check on the four edited lines. The baseline for the full agent on those four lines starts with this experiment.

| Stage on the original six lines | Correct lines cleared | False warnings | Planted errors caught |
| --- | ---: | ---: | ---: |
| Previous visual check | 2/4 | 2 | 2/2 |
| First pass with object tracking, visual check | 4/4 | 0 | 2/2 |
| First pass with object tracking, agent | 3/4 | 1 | 2/2 |
| Final visual check | 4/4 | 0 | 2/2 |
| Final agent | 4/4 | 0 | 2/2 |

Both stages also cleared two paraphrases and detected all four changes of object or direction specified in the [test plan](PROTOCOL.md). An additional swapped-subject test came after the first pass. Both stages rejected it. In total, each stage cleared six valid lines, flagged seven mistakes and deferred none. The early name and the overlong line triggered REDACT and SHORTEN without inference. Both blocked videos matched the unnarrated originals byte for byte. No override contributed to these scores.

## Evidence and limits

We used the same cut-aware 40-second excerpt of [Sintel](https://archive.org/details/Sintel), © Blender Foundation, 2010, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). These are four familiar shots. The additional lines reuse those shots. This exercise evaluates edited captions, without testing whether the generator would write them unassisted. No blind or low-vision listener has evaluated this revision yet.

* **Object and direction.** The original hand inspection still described a bowstring. For simple English object claims that lack clear support, the reviewer now samples the pause at 4%, 50% and 96%, brightens the frames and asks 4B about the noun and direction separately. A 9B observer names the item and follows its movement. Opposite claims on the same axis produce identical image requests. Conflicting evidence, unreadable frames or an unavailable reviewer leave the choice with the editor.
* **Height.** The 9B description said the staff moved down while giving identical starting and ending heights. A separate two-frame direction probe even answered HIGHER. The revised check requires additional evidence when these labels match. After camera correction a dominant straight edge moved down 48 pixels across 36 of 45 frames. Reversing the sequence produced 46 pixels upward. A freeze, a simulated camera pan and the bowl shot all returned UNCLEAR. A central edge can belong to something else. This measurement cannot establish a prop's identity.
* **Subject.** The first agent followed the seated woman and [rejected the man's crouch](https://chukwuebuka-henry.sentry.io/explore/traces/trace/5b83d43df06b4f82a03a55dbc7d80e9b/). With a simple posture claim and ambiguous subject evidence, both models now describe each visible person before comparing the line. They agreed on who crouched and rejected “She crouches by the fire.” The 4B notes still misreported the woman's posture and invented stirring. Verify the actual clip before approval.

## What ran

Both models ran in llama.cpp on the cloud CPU. We uploaded the original test file, used the same five narration windows and rendered every caption with Kokoro Heart. The first visual checks for the staff and bowl took 126 and 140 seconds. The following agent reviews took 30 and 39 seconds. Those timings precede the motion measurement. The final pass reused this upload and its cached observations and visual comparisons where inputs matched. It re-rendered every line and reran agent tool selection, comparison and policy checks. The repeated agent checks for the two lines took 5.0 and 4.6 seconds. A warm repeat cannot predict performance on a new upload. Two reviewers can share evidence, so their scores are correlated.

Sentry indexed all 41 traces from the first run and all 44 associated with the final run, including the shared upload. The latter cover 338 spans and 43 inference calls. We checked local span parentage, positive token counts for calls, and absence of known media and caption markers. We also inspected hosted [motion](https://chukwuebuka-henry.sentry.io/explore/traces/trace/34dcfc6a552b4b3ab19771d73ff5255b/) and [posture](https://chukwuebuka-henry.sentry.io/explore/traces/trace/552fe871a10d45999f38f00958f4726f/) traces. Project membership is required.

Replaying saved Kaggle responses reproduced the prior 16/16 decisions. No new GPU inference was used for that regression check.

[First pass](first-pass.json) · [Final results](results.json) · [Trace counts](traces.json) · [Offline comparison](../../public/visual-review.html)

## Repeat the test

From the repository root, use the exact [input video](../transfer/PROTOCOL.md), the upload dependencies, Kokoro Heart and both local model servers. Start the hybrid editor on port 4317. Choose new output directories for each run. The CLI needs Sentry access only for hosted trace verification.

```sh
node evaluation/objects/run.mjs .local/transfer/fireside.mp4 .local/cold 4317
node evaluation/objects/score.mjs .local/cold/checks.jsonl .local/cold/scored.json
node evaluation/objects/run.mjs .local/transfer/fireside.mp4 .local/repeat 4317 .local/cold
node evaluation/objects/run.mjs .local/transfer/fireside.mp4 .local/subject 4317 .local/cold swap
cp .local/subject/checks.jsonl .local/repeat/swap.jsonl
node evaluation/objects/score.mjs .local/repeat/checks.jsonl .local/repeat/scored.json .local/repeat/swap.jsonl
PYTHONPATH=.deps:. OPENBLAS_NUM_THREADS=1 python -B evaluation/objects/movement.py .local/cold/upload.json
node evaluation/objects/browser.cjs .local/cold/upload.json 0 1 3 4 6
node --test --test-isolation=none
python -B evaluation/gpu/compare_hybrid.py evaluation/gpu/runs/hybrid.json evaluation/gpu/runs/individual.json .local/replay
```

The scorer exits unsuccessfully on a missed error, false alarm, hold or failed request. To reproduce the original behavior before this work, use the [prior report](../transfer/REPORT.md) and commit `fba9e7c`. A fresh run at the current revision includes both fixes from the start.
