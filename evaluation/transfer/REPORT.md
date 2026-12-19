# Unspoiled on a new film

**The edited sample is ready for a listening test. The raw agent still needs a reviewer.** It can fit a line into a pause and still describe an action the director never showed.

## What we tested

We took 40 seconds from [Sintel](https://archive.org/details/Sintel), 01:46–02:26, © Blender Foundation 2010, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). This was a new film for our test suite. We cannot determine whether either model saw it during training. We [recorded six visual references](PROTOCOL.md) before generation in commit `e068524`. The models received no answer key. All runs after the first were development checks on this same excerpt.

The editor uploaded the clip, detected speech with Silero, selected pauses, sampled frames, generated descriptions, measured speech, checked the hidden name, mixed previews and requested independent visual checks and agent decisions. Qwen3-VL-4B generated drafts and led the review. The agent could ask Qwen3.5-9B to inspect uncertain cases. Both ran through llama.cpp on a shared cloud CPU. Classic speech was held constant for the comparison. The final listening sample uses Kokoro Heart.

## Same six pauses

| Measured outcome | First run | Revised draft prompt |
| --- | ---: | ---: |
| First take fit the pause | 0 of 6 | 5 of 6 |
| Fit after at most one retry | 4 of 6 | 6 of 6 |
| Passed name, timing, speech and punctuation checks | 3 of 6 | 6 of 6 |
| Retried | 6 of 6 | 1 of 6 |
| Cases referred to 9B | 1 of 6 | 5 of 6 |
| Sum of request times | 527 s | 1,028 s |

The new prompt budgets words from the pause length. A retry returns to the frames so that an initial guess does not become the premise for a shorter sentence. The final check uses actual speech duration. More lines reached visual review and the CPU was shared with other tests. The request totals show the cost of this run and cannot predict feature-length processing time.

| Original cue | What changed | What still went wrong |
| --- | --- | --- |
| C0, staff | “Man aims bow.” became “He holds a long staff.” | The agent correctly rejected the bow but also rejected the staff. The original visual check even suggested a bowstring. A second view now has to support a suggested replacement. |
| C1, fire | A camera change became “Girl sits, then turns to face another.” | The agent said KEEP despite the invented turn. The independent visual check disagreed. |
| C2, handoff | The draft went from an unfinished sentence to “She reaches for the hand.” | It missed who receives the bowl. The agent accepted that incomplete description. |
| C3, bowl | “She holds a bowl.” fit after a retry. | It described only the first shot. There was too little time on either side of the cut. |
| C4 and C5, close-ups | Both new lines fit. | Both said “She looks down, then up.” The description missed the opening of her eyes. The editor now flags repeated drafts. |

## Targeted checks

* **Handoff direction.** In the first two runs the agent asked to rewrite both the correct statement and its reverse. The 9B reviewer saw empty hands and then an object in them but called it a glowing rectangle. The new check asks about direction separately when both observations leave the item unidentified. On the same frames the agent now [holds “She takes the bowl.” for a person](https://chukwuebuka-henry.sentry.io/explore/traces/trace/04657e42ecea47d2b7d28c465b61f83f/) and [requests a rewrite of “She returns the bowl.”](https://chukwuebuka-henry.sentry.io/explore/traces/trace/85e0b7b1c48340c78020478ce80eddf0/). A hold avoids an unnecessary rewrite but still requires review. It does not count as a correct automatic approval.
* **Camera cuts.** The editor now keeps sampled frames within a single usable shot. At 9.833 seconds it starts the new window immediately after the cut. The new draft “Person with red hair watches.” avoided the invented turn but still missed the main action. C3 had no shot long enough and was dropped, leaving five windows. The final window is now C4.
* **Visual evidence.** On those new windows, the independent visual check initially flagged three of four edited lines. Asking it to describe the whole shot first reduced this to two. It accepted the crouch and the eyes opening, still flagged the staff and the bowl, and caught both planted errors, “Man aims bow.” and “She returns the bowl.” The four examples are too few to estimate general accuracy.
* **Guardrails.** The hidden name and overlong line triggered REDACT and SHORTEN. Neither agent preflight used inference. Both blocked video previews matched the original clips byte for byte. These controls test a supplied name and deadline. They do not establish automatic recognition of plot twists.
* **Timeout.** A concurrent visual request returned HTTP 503 after 95 seconds. [Sentry issue UNSPOILED-3](https://chukwuebuka-henry.sentry.io/issues/169363356/) recorded it. The editor now queues local inference within each server process and starts the timeout when a slot is available. This protects the two models from competing within that process. Long waits remain possible.
* **Previous benchmark.** Replaying the saved Kaggle responses reproduced all 16 earlier decisions. This checks regression against recorded evidence. The new film demonstrates why that score cannot stand in for performance on new footage.

## Listener sample

The editor exported four manually reviewed lines to WebVTT. A separate [sample builder](mix.mjs) rendered the audio description and mixed it with the film. The fifth pause was left quiet. The studio exports VTT for uploads and currently accepts clips up to 60 seconds and 40 MiB.

| Excerpt time | Edited description | Measured voice |
| --- | --- | ---: |
| 00:03.464 | He lowers his staff. | 1.171 s |
| 00:09.834 | He crouches by the fire. | 1.359 s |
| 00:17.192 | She takes the bowl. | 1.079 s |
| 00:38.280 | Her eyes open. | 0.990 s |

None overlapped detected speech. The decoded M4A matched the described video's audio in the mono 24 kHz check. The listener player retained its position when switching tracks and passed keyboard controls, five-second rewind and narrow-screen checks. Automated checks cannot tell us whether the timing feels natural or a description gives away too much.

**For the first listening session**, play the described sample before explaining the scene. Ask what changed, which moments were confusing, whether any words covered useful film sound and whether anything felt revealed too early. Then switch tracks and replay the same moment. Avoid telling the listener what to expect. No blind or low-vision listener has evaluated this version yet.

## Trace evidence and reproduction

Sentry indexed all 84 completed trace IDs across the experiments, including imports, controls, rechecks and the sample export. Their local envelopes contained 586 spans and 219 model calls with input and output token counts. Each operation has its own trace. The single failed HTTP request is excluded from the 84.

Project access is required for the [initial import](https://chukwuebuka-henry.sentry.io/explore/traces/trace/68f6ca89c6d4402f8bf7cfca89d5c83e/), [9B review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/bb463ec93e6947b09dbe976d68ba613b/), [cut-aware import](https://chukwuebuka-henry.sentry.io/explore/traces/trace/4b437f767bd34fedb76899241a5a8901/) and [sample export](https://chukwuebuka-henry.sentry.io/explore/traces/trace/c97b8b947d684705a403aefd72416c17/).

See the [per-request results](results.csv) and [trace audit](audit.json). The audit matches each completed local trace ID against the hosted index. It checks span parents, decision attributes, token counts and known content markers locally. The HTTP error is listed separately. No media, project access keys or raw prompts are included in the audit.

With the dependencies and local model services in the [README](../../README.md), run the current pipeline with the exact input described by the protocol. Use a new output directory for each run. Keep the upload receipt private. The editor now selects five windows, so it will not recreate the original six without checking out the earlier revision.

```sh
node evaluation/transfer/run.mjs path/to/excerpt.mp4 .local/new-test 4317
PYTHONPATH=.deps python evaluation/transfer/audio.py
node evaluation/transfer/home-browser.cjs
node evaluation/transfer/portable.mjs .local/listener.html
node evaluation/transfer/listen-browser.cjs .local/listener.html
```
