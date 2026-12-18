# Visual review • 18 December 2026

**Decision — use as a second opinion for editors.** The local Qwen3-VL 4B model caught all six previously faulty drafts across three scenes. It offered two useful corrections. It also challenged four of eight accurate descriptions across both test sets. A flag is a reason to watch the footage, never proof of a mistake.

## Results

| Film excerpt | Original problem | Final suggestion | Voice / window |
|---|---|---|---|
| V9 · The telephone | Answers or picks up a phone already at her ear | Woman puts phone down after call. | 1.949 / 4.00 s |
| V7 · On the ledge | Stumbles or slams into stone | Hands grip ledge, body low. | 2.024 / 3.35 s |
| V1 · The struggle | Invents a glass bottle and unsupported movements | None. Check the struggle manually. | Held |

The first two suggestions remove the principal mistake and fit the available time without a detected speech conflict. They are terse. A call ending is an inference. A reviewer could tighten these to “She puts the receiver down.” and “He grips the ledge.” The model never reliably identified the struggle. It described a glass even in a blind pass. Flagging the whole line does not prove it identified which detail was wrong.

| Set | Faulty lines flagged | Accurate lines flagged | Faulty lines with a proposed fix |
|---|---|---|---|
| Earlier mistakes and controls | 6/6 | 2/5 | 4/6 |
| Three additional scenes | 3/3 | 2/3 | 0/3 |
| Total | 9/9 | 4/8 | 4/9 |

The two drafts per earlier failure are related. There are two distinct suggested fixes. All footage is from Charade. Controls and additional negative examples were manually chosen, not a representative sample. The accurate lines flagged concern the struggle, a kiss, looking down, and sitting in a car. The last two are from the additional scenes. No independent listener study or independent second model was used.

## Protocol and limitations

1. Inspect the actual clip and compare it to each description. The automated observer sees three ordered frames, never the proposed line, reference action, reveal registry or film summary. The first and last samples may miss rapid motion.
2. Ask the same model in a separate request to check the line against those notes. Only the verdict prefix is used. A direct image yes/no experiment accepted every tested line including mutually incompatible descriptions. That experiment is excluded from the deployed check.
3. When the notes differ between endpoints and the line is challenged, generate a short candidate from the notes. Check the candidate against the endpoint observations with the inferred action removed, then the complete notes. Try one simpler pose if needed. A “crawls over” candidate failed the endpoint test. Reject premature names and malformed candidates. Unchanged endpoints lead to manual review.
4. An additional car test yielded a confident claim about clasped hands below the frame. The final guard suppresses an exact normalized echo of the observer's inferred action. This removes that specific suggestion on replay. It cannot catch paraphrases and may discard good suggestions. The additional scenes informed this change, so the final figures are development results.
5. The editor chooses whether to try the suggestion. This resynthesizes the audio, repeats the checks and does not approve it. A human can explicitly confirm a disputed visual line. The timing, name, speech and punctuation gates remain in force. Visual review only covers newly rendered takes. Prior approvals are unchanged.

## Evidence

- cases.mjs and holdout.mjs define the inputs. expected=true means the caption is accurate. Labels are used only for scoring.
- results.jsonl records the first correction method. checked.jsonl records the revised checks and suggestions. The latter reuses identical observer and original verdict results. direct.jsonl records the rejected direct test.
- holdout.jsonl records the new cases before the echo guard. replay.jsonl and replay-additional.jsonl apply the final logic to cached model responses. Replays remeasure suggested speech. Repeated rows are not separate evidence of generalization.
- The local CPU model sometimes changes wording between runs despite greedy decoding. Run in a fresh checkout with an empty .local cache for fresh inference. Local SDK traces exclude narration and images. Project-level caches contain generated notes and are removed with the uploaded project.

See the repository README for runtime and test instructions.
