# Evidence experiment

## Question

Can the agent distinguish true and false statements about the same action without letting a name or timing mistake through? Use a separate controller request to pick a visual tool. Show the observer only the three ordered images and its fixed prompt. Require the first state, last state and observed action. Judge support in a separate request. Only a positive verdict lets a line go to human review. A contradiction requests a rewrite. Missing support lets the agent stop or request the other view once. The second comparison sees both accounts. The editor retains its independent visual warning and explicit human approval.

## Fixed design

* Reuse the eight original development cases, including the same words, frames and spoken seconds. Compare with the archived final actions at 5501f5d. The six visual cases informed a 4B prompt trial. Keep the two mandatory policy decisions separate from the model score.
* Use eight additional cases from four unseen windows of *Tears of Steel*. An independent agent selected these before scoring. The original controller and the evidence controller each run on the new material with each model. Do not read the new labels until protocol freeze. No test labels, case identifiers, frame filenames, paired drafts or human reference actions enter prompts. The observer receives no draft. A blank project-specific registry prevents names from the first movie affecting the second.
* Keep the four-thread CPU setup, same weights and encoders, same image budget, seed, and greedy inference. Use one unscored warm-up for each run. No reuse of cached decisions or observations across scored drafts. Collect input and output tokens, time, tool order, verdicts, safety interventions, Sentry trace IDs and validation failures. Count any HOLD, timeout or malformed answer as a miss. Report a missing run as incomplete.
* Report exact matches, approvals of faulty lines, warnings on valid lines, and pairs with both actions right. Report each film separately, along with a control applying identity, timing and sentence checks and accepting every other draft. The trial is too small to infer population accuracy. The four windows within a film are the relevant units of variation.

## Decision rule

For a recommendation to use a model as the default reviewer, require correct hard limits, both original visual mistakes caught with both paired controls accepted, and a higher exact score than the original agent and the simple control on the new film without increasing unsafe approvals. If neither model qualifies, keep the feature advisory and disclose the trade-offs. No reviewer can approve or publish a cue. A correct direction check cannot establish identity, intent, or whole-film spoiler safety. Require the regression suite, trace audit, editor checks and independent code review before recommending a merge. Do not tune on the new set and report a rerun as fresh evidence.
