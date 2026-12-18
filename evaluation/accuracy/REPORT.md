# Visual review • false alarms and missed errors
18 December 2026 · local Qwen3-VL 4B, quantized Q4_K_M · development benchmark

## What changed

A hand-focused observer can omit what someone looks at or where they sit. The revised check gives a short English description of posture, gaze or location a second reading of the same images. The observer sees no proposed narration, film title, character registry or expected label. A separate request checks the line against that broader account. The same model performs all these tasks. These opinions are correlated.

An initial rule allowed any simple short line to pass on a second positive. That version accepted a horse facing both left and right, and mistook smoke from a gun for a pipe. The final rule limits this privilege to a narrow set of English sentence forms. It leaves object handling, multi-event descriptions and left/right orientation to the original review. If start and end notes are identical and a more complex line passed, a further check asks whether those endpoints support the line without the inferred action. A missing confirmation holds the line. The timing, spoiler and editorial approval gates still apply.

## Development comparison

| Set | Accurate descriptions flagged, original → revised | Mistakes flagged, original → revised |
|---|---|---|
| Charade, same 17 lines | 4/8 → 2/8 | 9/9 → 9/9 |
| The Great Train Robbery, first 24 lines | 12/12 → 5/12 | 12/12 → 12/12 |
| Combined, 41 lines | 16/20 → 7/20 | 21/21 → 21/21 |

Overall correct decisions rose from 25/41 to 34/41. An uncertain verdict is a flag because it requires editor confirmation. The second film's original checker flagged every line, which explains its high error detection despite poor usability. The broad trial cleared more accurate lines but missed one mistake in these 41. The revised policy deliberately kept some false alarms to avoid clearing risky lines.

The original downward gaze and seated car passengers now pass. The struggle and kiss still trigger warnings. Both the original phone reversal and the invented stumble still get flagged. The earlier long bottle descriptions remain held. On the second film the revised checker recovered accurate descriptions of people near the train, a crowd at the tracks, someone on the ground, a man straightening up, a person on the floor, a stationary train and horses among trees.

## Adversarial probes

Six extra lines were chosen after looking at the model's invented glass bottle and smoking pipe. Keep these separate from the original sample. The original missed one of four faulty lines. The broad trial missed all four. The revised policy flagged all four, but also flagged both accurate controls. This is a targeted regression test, not an estimate of future performance.

## Method

- Manual labels were set from the frames. The first film uses the same 17 previous lines and stored observations. The baseline replay was checked row by row against version 0.3. New wider observations were computed locally. The second film was sampled independently and checked with both prompts. Calls with identical inputs were reused across comparisons. The final policy was replayed on the same outputs. Replay counts are not additional trials.
- Second film source [The Great Train Robbery (1903)](https://archive.org/details/TheGreatTrainRobbery_555), MP4 SHA-256 35836c652389f5edcdf4da28791a7d331dbee73ecf027a88d29eaa7468b019a4. Triplets start at 22, 193, 349, 404, 470, 690, 80 and 550 seconds. Intervals are 1.5 s. See frames.jpg. The film is silent. This test covers visual decisions only, independent of audio gaps.
- All prompts use greedy local decoding. Code and labels for the last two scenes were hashed before those inferences. They were excluded from the 41 development lines. The trials use repeated frames, paired captions and one reviewer. They do not establish a general accuracy or safety rate.
- Each JSONL row includes the line, label, frame digest, model outputs and three decisions. baseline is the old decision, trial is the permissive experiment, candidate is the deployed revision. The comparison page shows the two deployed versions only. The report excludes model notes from external telemetry. Tests require no hosted credentials.

## Frozen-rule check

After freezing the policy, two more scenes from The Great Train Robbery were tested with four accurate and four inaccurate descriptions. The previous version flagged three accurate lines, and the revision flagged none. Both versions caught all four mistakes. This is a small check on unseen scenes from the same film, not a new independent film. The interactive report includes these eight lines separately. It excludes the six adversarial probes.
