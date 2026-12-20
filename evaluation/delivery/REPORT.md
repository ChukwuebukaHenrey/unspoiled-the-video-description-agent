# Can a listener follow the action?

**The three development excerpts improved from 8 to 10 of 11 selected actions.** A separate film exposed how much story can still be missing from a correctly timed track. The first recording identified the wrong animal and omitted the central exchange. Keep an editor in the loop.

Open **/agent-listen** to compare the mix, voice, transcript and picture. The [listening notes](LISTENING.md) describe what independent agents could reconstruct from each soundtrack. The [test design](PROTOCOL.md) explains why the tally is a development comparison. No blind or low-vision participant took part. The [updated two-minute demo](demo/README.md) shows the initial problem and the later retry.

## Four saved runs

| Recording | Playback | What the listener recovered | What to check |
| --- | --- | --- | --- |
| [Sintel](../../data/sample/agent/bowl.m4a) | 40 → 46.625 s, five pauses | Pouring, bringing the bowl closer, giving it to the woman and sitting | The crouch disappeared. A staff is released but its owner is unclear. The pictures do not prove a walk or the contents of the bowl. |
| [Elephants Dream](../../data/sample/agent/telephone.m4a) | 15 → 21.708 s, two pauses | A light-clothed figure backs away. A bald figure lifts the receiver and holds it out. | The agent cannot link the two voices to the figures. “Away from phone” sounds clipped. |
| [Big Buck Bunny](../../data/sample/agent/meadow.m4a) | 21 → 23.958 s, one pause | The butterfly passes, a red object falls and the rabbit picks it up. | The earlier false landing and reclining claims are gone. The crunch still precedes the description near the mouth. |
| [Llamigos, first pass](../../data/sample/agent/llamigos.m4a) | 21 → 23.917 s, two pauses | A group of penguins with berries and the lighthouse | The llama is called a goat. The chick, the fruit bouncing off the neck and the offer, receipt and eating are missing. |

The first three runs retained the original observation stages and exact image cache entries under the [replay protocol](WARM.md). Each reran the director, review, continuity and audio stages. No one supplied, approved or edited the spoken lines. The [fourth film](RESERVE.md) ran from import in a new project without scene notes or image cache. Its first pass took about 587 seconds including checks. This is an evaluation holdout. Model pretraining exposure is unknown.

All 15 narration starts matched the [encoded frames](sync.json) and stayed within their shots. No spoken description overlapped the 37 intervals marked by speech detection. Some of those intervals are music or animal sounds. A further line in the bowl scene had no usable gap. Timing checks cannot establish that the correct action was spoken or that every word of dialogue was detected.

## Where the models decide

Qwen3-VL 4B selects an action, closer view, previous context, silence or review. Qwen3.5 9B checks uncertain evidence. The agent can revisit objects, compare posture, inspect an earlier portion of a movement and remember a bounded set of visible facts. A possible transfer can prompt a separate look at an extension. A disagreement about release can trigger a check for continued possession. Code enforces the disclosure time, the number of attempts and the requirement for explicit editor approval before a user export. The research player uses a separate audition path.

The trajectory check separates a reliable movement from an unreliable name, color or side of the body. This recovered the falling object and pickup. Allowing short verified actions to finish in an empty gap across a cut reduced interruptions in the meadow clip from four to one. A separate review found that a rejected observation could supply the wording for a later correction. The updated check limits the selection to the fresh pair. Tests also cover uncertain release language, unsupported labels and mixing up two visible holders.

## Sentry evidence

The [stage records](results.json) contain 36 distinct hosted traces, 451 spans, 228 tool calls, 113 model calls and 58 image cache hits. Fifteen of the traces belong to earlier input and observation stages. The other 21 are new. The validator checked identities, parent links, model and tool names, cache hits and 31,351 input and 2,684 output tokens. Sentry links require project membership.

| Scene | Action review | Audition |
| --- | --- | --- |
| Bowl | [Review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/cde869fe46ba47e9b66ca1f1073629dd/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/678487469d404b1ea3bf98f5005818af/) |
| Telephone | [Review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/088ececcc0e9498c9673b201971ec50b/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/b2a34a59abb84905821810d728f31ae3/) |
| Meadow | [Review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/13c1cafea05d413ca38879fedf40b8ef/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/420723cc45bb4402b9587eabb52dbede/) |
| Llamigos | [Review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/e39ddc9bc59b465ea9121d7c6d0fb0b0/) | [Mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/70bd4eceb0d74ab68cbed60df896efe5/) |

The [recorded upload](demo/README.md) uses a shorter cut of the telephone scene. It has its own seven traces. The [reruns](rechecks.json) record separate attempts on the short cut and the fourth film. None is included in the four-run totals.

## What changed on replay

- [Short telephone replay](../../data/sample/agent/short.m4a). The original upload and first replay left both lines empty. On the second, both models described the same receiver moving forward, even though their labels differed. Independent movement reads confirmed the lift. The agent says “The bald figure lifts and holds out the telephone receiver.” The first action is still withheld. The [review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3aaf2a4f88b14f99932eb52bee48a0cf/) took 764.6 seconds with other CPU work running. It made eleven model calls and reused three image reads. The 5.292-second input became [8.583 seconds](https://chukwuebuka-henry.sentry.io/explore/traces/trace/5e4e2bfcd5714416bd7eb132bfbbfad8/) with a single inserted pause.
- [Llamigos replay](../../data/sample/agent/grip.m4a). The [two close-up reads](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3a0089b5a4d54ba080d653ff7702724e/) agreed on a penguin with a red object. The [last review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/bd8b1b86daf6419abf0fd1725dc7b8c2/) reused those and four other exact image responses. A correction to the subject check preserved the group shot and removed the unverified goat. The [new mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/27e9eb401aee489fb93863c9d26f6849/) runs 25.25 seconds. The listener still missed the fruit exchange and heard two abrupt interruptions. Neither experimental audio treatment resolved them.

The two final replays add four [verified starts](recheck-sync.json), all within the source shots, and no overlaps with 14 detected speech intervals. All six follow-up attempts together account for 18 hosted traces and 151 spans. Counting the four saved runs, recorded upload and six attempts once each gives 61 traces and 638 spans. That total excludes the historical writer investigation. The trace readback checks the hosted span tree against local records. It does not assess the meaning of narration.

## Reproduce the checks

From the repository root, use the [application setup](../../README.md) and run `npm test`. Use `PYTHONPATH=.deps OPENBLAS_NUM_THREADS=1 python -B -m unittest discover -s evaluation/delivery` for the motion tests. The licensed recordings, caption files, results and screenshots are included. Private projects, raw Sentry responses, model weights and tokens stay out of the repository.

With those private project inputs and hosted records available, use `python -B evaluation/continuity/validate.py --delivery` and `python -B evaluation/delivery/rechecks.py`. Repeat the picture comparison with `PYTHONPATH=.deps python -B evaluation/movement/check_sync.py --delivery` and again with `--rechecks`. The [browser instructions](UX.md) describe the two player builds. The original and replayed listening-test inputs were kept separate. Replay commands require unused destination names.

## Release scope

This is a private single-editor prototype for short MP4s. CPU processing can take minutes per scene. Anyone with a private project link can access that project until deletion. Neither long-film reliability, live screen-reader behavior nor accessibility for blind audiences has been established. Use the [workflow tests](QA.md), [browser checks](UX.md), [demo checks](demo/QA.md), [challenge checklist](CHALLENGE.md) and [unpublished submission](SUBMISSION.md) when evaluating the build. The recordings and the report can be reviewed without access to a Sentry account.

Film credits and license links accompany the [player](../../data/sample/agent/listen.html). The excerpts are resized, trimmed and mixed with synthetic narration and measured pauses.
