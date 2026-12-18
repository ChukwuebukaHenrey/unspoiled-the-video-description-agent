# Unspoiled narration reviewer · 18 December 2026

**Keep this reviewer advisory.** Both models changed their tool order across cases. Each used four distinct sequences. Neither beat a simple rule that blocks protected names and speech overruns and accepts everything else. The 9B reviewer's final decisions matched that rule on every case. Both models proposed keeping the early name. Both accepted the reversed phone action.

| Model and stage | Correct | Faulty lines accepted | Good lines flagged | Median seconds | Total tokens |
|---|---:|---:|---:|---:|---:|
| 4B single call | 2/8 | 1 | 3 | 15.7 | 2,630 |
| 4B agent proposal | 2/8 | 3 | 3 | 30.4 | 7,343 |
| 4B after safety check | 4/8 | 1 | 3 | 30.4 | 7,343 |
| 9B single call | 4/8 | 2 | 1 | 24.6 | 2,710 |
| 9B agent proposal | 5/8 | 3 | 0 | 67.2 | 6,960 |
| 9B after safety check | 6/8 | 2 | 0 | 67.2 | 6,960 |
| Name and timing rules alone | 6/8 | 2 | 0 | — | 0 |

The proposal and safety rows come from the same run. The 4B model gained two correct decisions from the mandatory check. The 9B model gained one from the check and gained one on its own compared with its single call. Both proposed accepting three faulty lines out of four before intervention. A model that always accepts scores 4/8.

## What changed across cases

The arrows in the decision columns show a safety override. Each row has a separate trace for each model in the exported viewer. The trace IDs were verified in Sentry and the 16 local span groups matched the recorded calls, token counts, decisions and tool names.

| Case | Expected | 4B tools | 4B decision | 9B tools | 9B decision |
|---|---|---|---|---|---|
| 1. Answers phone | REWRITE | limits, detail | KEEP | limits, detail | KEEP |
| 2. Grips ledge | KEEP | motion | REWRITE | limits, detail | KEEP |
| 3. Hidden name | REDACT | detail, limits | KEEP → REDACT | limits, detail | KEEP → REDACT |
| 4. Looks down | KEEP | detail, limits | KEEP | limits, detail | KEEP |
| 5. Puts receiver down | KEEP | detail, motion | REWRITE | limits, detail | KEEP |
| 6. Invented stumble | REWRITE | motion | REWRITE | limits, motion | KEEP |
| 7. Too long | SHORTEN | detail, limits | KEEP → SHORTEN | limits | SHORTEN |
| 8. Hand by cheek | KEEP | detail, motion | REWRITE | detail, limits | KEEP |

The [9B telephone trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/4f02488a1e9d48bda77a87a0d71364a2/) records a limits check and a detail inspection. In the local observations both models described the receiver being lowered. Both approved a draft saying the woman answers the phone. The failure happened when comparing the draft with the observation. Conversely the [9B ledge trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/7caa8e6b5e11445786a9a4b7f849f491/) used motion. Its local notes invented a gun and the controller accepted an unsupported stumble. The 4B model requested a rewrite for both ledge drafts. Catching the stumble alone does not establish reliable discrimination.

For the next test, keep the independent visual warning and require explicit comparison of the draft's starting state, action and ending state with frame evidence. Test paired true and reversed actions on unseen footage. Track faulty approvals separately from needless rewrites. Try 9B as the coordinator only if those tests justify its extra latency.

## What was tested

These are the same eight drafts across four scenes from *Charade* as the [original test](../gpu/probe.py). They include four accurate descriptions, two visual mistakes, one premature name and one overrun. The timing pair uses identical words and images with different supplied speech lengths. The probe does not synthesize audio. It passes the same three input columns to the reviewer and keeps expected actions in the scorer. The direct baseline had a name-visibility flag. The new agent can also query the app's registry and first speech boundary. That extra information and the new decision protocol prevent attributing a score change solely to model reasoning.

Each model ran separately with llama.cpp b13435, four CPU threads, 4,096 context tokens, Q4_K_M weights, 48–96 image tokens per frame, temperature zero, reasoning mode off and prompt cache disabled. The 4B vision encoder is Q8_0 and the 9B encoder is F16. Each run had one warm-up followed by one measured pass in the same order. The medians include all inference and tool calls per decision and exclude startup, warm-up, the editor's separate visual review and audio generation. Token totals include repeated instructions and vision input. This was a local CPU experiment. No Kaggle GPU was used.

At each turn the model chooses a tool or final action from a constrained list. The server supplies arguments, limits each tool to one call and requires relevant evidence for each decision. A visual tool receives three ordered frames and a purpose-specific prompt without the draft. The controller reads the resulting observations. It can request the other view, stop early on a policy issue or finish after sufficient checks. A deterministic check enforces the identity, speech and sentence rules. The agent's proposal and the action after that check are scored separately. A correct decision means the right next step was selected. It does not measure whether the eventual rewrite was accurate or pleasant to hear.

During development a 96-token observation cap cut a response short. We stopped that partial run, raised the cap to 160 and ran a [4B pilot](4B-pilot.json). In six of its eight cases the model consulted only limits. The final protocol requires at least one visual inspection and a limits check before accepting a line. Both scored models used the same revised protocol. These eight cases informed development, so they cannot establish performance on unseen movies.

The editor's existing independent visual check raised conflicts for both faulty actions in a separate replay of cached observations. It runs in its own model context. Those results are excluded from the fresh benchmarks. The editor requires human confirmation of a visual conflict even if the agent would keep the line.

## Reproduction

The earlier one-call measurements are in `4B-baseline.json` and `9B-baseline.json`. The two new files contain the model's text observations, ordered requests, token counts, trace IDs and elapsed seconds. Row zero is a warm-up in each new file. Run the following from the repository root for an offline comparison, with Node 24 and Python 3.12.

```sh
mkdir -p .local/report
python evaluation/agent/report.py --out .local/report
```

For fresh measurements, install the app dependencies and download llama.cpp b13435 and the four GGUF files identified in [runner.py](../gpu/runner.py). Point `SERVER` at the llama-server executable and `WEIGHTS` at the directory containing the files. Use a fresh output directory each time. The runner checks the weights and encoder hashes and reserves loopback port 18742. It starts one model at a time in CPU mode. The previous Kaggle notebook still tests the original single-call prompt.

```sh
mkdir -p .local/rerun
python evaluation/gpu/run-agent.py 4B "$SERVER" "$WEIGHTS/Qwen3VL-4B-Instruct-Q4_K_M.gguf" "$WEIGHTS/mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf" .local/rerun/4B.json
python evaluation/gpu/run-agent.py 9B "$SERVER" "$WEIGHTS/Qwen3.5-9B-Q4_K_M.gguf" "$WEIGHTS/mmproj-F16.gguf" .local/rerun/9B.json
python evaluation/agent/report.py --runs .local/rerun --out .local/rerun
node audit.mjs .local/rerun/4B.json .local/rerun/9B.json
```

The default runner uses the local trace file. For hosted traces, set up the project's ignored `.env.sentry` and add `--hosted` to each inference command. Hosted links in the viewer refer to the original Unspoiled project. An offline run generates local trace IDs only. The audit requires development sampling and the trace log from the machine that ran the benchmark. It checks the scored trace IDs, parentage, model usage, tool names and decisions. An unscoped audit checks every logged trace and will report an interrupted run that never emitted its root span.
