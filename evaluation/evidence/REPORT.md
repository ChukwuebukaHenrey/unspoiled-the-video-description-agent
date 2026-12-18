# Unspoiled · Visual evidence review

**Use as a second opinion for an editor.** Each revised model made 12 correct decisions in 16 trials. Both caught the six faulty visual drafts and both blocked the two policy failures. Each also challenged four of eight valid lines. Neither met the [criteria for default use](PROTOCOL.md). The 4B reviewer runs the demo because it is faster and distinguished both phone drafts. A human must approve every line.

## Results

| Film | Reviewer | Correct before → after | Faulty lines kept | Accurate lines flagged | Pairs right | Median seconds |
|---|---|---:|---:|---:|---:|---:|
| Charade | Qwen3-VL 4B | 4 → 8 of 8 | 1 → 0 | 3 → 0 | 0 → 2 of 2 | 30.4 → 20.5 |
| Charade | Qwen3.5 9B | 6 → 5 of 8 | 2 → 0 | 0 → 3 | 0 → 0 of 2 | 67.2 → 50.0 |
| Tears of Steel | Qwen3-VL 4B | 3 → 4 of 8 | 1 → 0 | 4 → 4 | 0 → 0 of 4 | 32.9 → 21.9 |
| Tears of Steel | Qwen3.5 9B | 4 → 7 of 8 | 4 → 0 | 0 → 1 | 0 → 3 of 4 | 54.2 → 34.2 |
| Both | Qwen3-VL 4B | 7 → 12 of 16 | 2 → 0 | 7 → 4 | 0 → 2 of 6 | 30.6 → 21.5 |
| Both | Qwen3.5 9B | 10 → 12 of 16 | 6 → 0 | 0 → 4 | 0 → 3 of 6 | 61.1 → 36.6 |

A correct pair requires a KEEP on the accurate draft and a REWRITE on the faulty draft for the same footage. A HOLD counts as a miss. Both 4B holds were on accurate lines and count toward false alarms. The four original shots include two action pairs, a spoken-duration comparison, an identity violation and a pose control. The second film adds four more shots, each with a pair. The same model judging a draft twice does not add an independent scene.

Each revised model got 10/14 visual judgments correct. The two policy decisions are deterministic and used zero agent model calls. The control that applies only the existing hard rules and keeps all other lines scored 10/16 overall and accepted every visual mistake. Total input and output tokens for 4B fell from 14,554 to 6,871. The 9B total fell from 14,972 to 7,088. Medians across visual decisions alone were 21.9 seconds for 4B and 38.4 seconds for 9B after the change. CPU timing is indicative. Rendering and the editor’s separate visual check are excluded.

## What the traces explain

* In the [original 9B phone review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/4f02488a1e9d48bda77a87a0d71364a2/), the observer described lowering a receiver. The controller still kept “answers the phone.” Both new judges requested a rewrite. The 4B judge also accepted “puts down the telephone receiver.” The 9B judge rejected that valid description despite describing the woman hanging up.
* In the ledge shot, 4B correctly separated a visible grip from an invented stumble. The 9B observer interpreted a cut to a different camera angle as a change of room. It rejected both lines.
* On the second film, 4B flagged every accurate line. Its observer concentrated on hands and sometimes omitted a change in posture or the setting. The 9B model distinguished three of the four pairs, yet the carton notes say the box moved from mouth to chest while the summary says it rose. Correct decisions can come from inconsistent observations.
* An independent agent reviewed the labels against all 24 frame images. The annotations still need human and listener validation. The larger model scored higher on the new movie, but the sample cannot separate movie difficulty, camera framing, label wording and model effects.

## How the reviewer works

1. The server checks the protected name registry, the actual rendered speech duration, the pause, speech overlap and sentence ending. If a check fails, the reviewer stops. The editor also skips the separate visual check for blocked drafts.
2. The model chooses motion or detail. The observer sees only the chronological images and a fixed request for first position, last position and action. The controller cannot set filenames, execute code or pick a final KEEP without evidence.
3. A fresh model request compares the draft to the observations. YES can support KEEP, NO requests a rewrite and UNKNOWN lets the agent ask for the other view or defer to a person. A second comparison receives both readings. No model requested the alternate view in these revised trials. The retry path was tested with controlled responses.
4. The independent visual check and manual approval remain in place. A visual conflict needs explicit confirmation. Missing, malformed or timed-out evidence cannot clear a line. The agent recommends an action. It does not automatically produce a verified final rewrite.

## Evidence and limitations

All inference ran on the same four-thread Cloud CPU with llama.cpp b13435, Q4_K_M weights, Q8_0 and F16 vision encoders respectively, 4,096 context tokens, a 48–96 image-token budget, zero temperature, seed 42, reasoning mode off and no prompt cache. Each measured draft ran independently. The 4B development pilot on the original visual cases reused identical observations and is excluded. The new film cases were frozen and the protocol committed before scoring. Both versions received identical supplied durations, gap, draft and ordered images per case. Timing on the new film is synthetic. The clips are examples and do not establish full-film speed, dialogue safety, spoiler discovery or usability for blind viewers.

The 16 archived results and 48 new decisions have distinct hosted Sentry traces. Span parentage, token totals, tool names and outcomes were audited locally. Frame notes appear only in the local evaluation data and the private comparison. Sentry contains decision metadata. There were no timeouts or truncated outputs in the primary runs. After the runs, a simulated timeout exposed an interruption risk. The timeout handler now records a hold with unknown usage, and release metadata reads the package version. The measured source hashes are in [measured-13d7206.sha256](measured-13d7206.sha256) for commit 13d7206. [protocol.sha256](protocol.sha256) covers the current code. The model requests, prompts and decision logic did not change.

## Follow-up on the 4B observer

After seeing the new film failures we asked for the main action across the whole shot and explicitly labeled each frame in chronological order. This changed only the motion observation. The agent's remaining tools and the decision rules stayed fixed. The new version was evaluated on all previous cases as development data, then on [three reserved windows](reserve/README.md) with six new drafts. There were 80 requests in the follow-up, 62 model calls and 18 exact reuses. This local diagnostic was excluded from the primary timings and Sentry totals.

| Set | Shipped 4B → wider view | Accurate lines flagged | Faulty lines kept | Pairs right |
|---|---:|---:|---:|---:|
| Charade | 8 → 6 of 8 | 0 → 1 | 0 → 0 | 2 → 0 of 2 |
| Tears of Steel, first four windows | 4 → 7 of 8 | 4 → 1 | 0 → 0 | 0 → 3 of 4 |
| Tears of Steel, three reserved windows | 5 → 6 of 6 | 1 → 0 | 0 → 0 | 2 → 3 of 3 |

The wider view recovered the carton, railing and arm movement pairs. It deferred on sitting up and correctly recognized a mechanical hand gripping a face on the reserve. It also deferred on the phone reversal and rejected a valid grip on the ledge. It therefore missed the [predeclared criteria](DIAGNOSTIC.md) for replacing the demo configuration. The next useful experiment is to let a reviewer request wider context when the first notes omit the subject or setting, while keeping disagreements visible to the editor. Verify on a different set of movies and with listeners before deploying that change. [Raw diagnostic results](diagnostic-results.json) · [Independent merge review](REVIEW.md)

## Reproduce and verify

From the repository root, the recorded comparison requires Node 24, Python 3.12 and the project dependencies. No API credential or running model is necessary.

```sh
npm ci
npm test
python evaluation/evidence/report.py --out .local/report
(cd evaluation/evidence/holdout && sha256sum -c frozen.sha256)
(cd evaluation/evidence/reserve && sha256sum -c frozen.sha256)
```

The offline HTML embeds the 24 distinct frame images and four mixed examples and can be read without a server. Use `--refresh-demo` only when intentionally replacing the recorded data. The CSV includes observations as JSON strings and separates the original and revised decision. Tests replay every stored model response, verify tool ordering and measured guards, recompute the input fingerprints and compare the published results with the saved records. Replay provides reproducibility checks, never additional model trials.

For fresh inference use llama.cpp b13435 and the two pinned Q4_K_M models and projectors from [runner.py](../gpu/runner.py). The runner checks SHA-256 values before loading. Use an unused directory, set `SERVER` and `WEIGHTS` to the executable path and weights directory, and keep loopback port 18742 free. The original protocol runs just the eight second-film cases. Its first-film comparison uses the archived results from commit 5501f5d. The evidence protocol runs all 16 cases. The app's independent visual warning, correction generator, speech synthesis and user approvals are outside this benchmark.

```sh
OUT=.local/recheck
for model in 4B 9B; do
  if [ "$model" = 4B ]; then
    model_file=Qwen3VL-4B-Instruct-Q4_K_M.gguf
    vision=mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf
  else
    model_file=Qwen3.5-9B-Q4_K_M.gguf
    vision=mmproj-F16.gguf
  fi
  for version in original evidence; do
    python -B evaluation/gpu/run-agent.py "$model" "$SERVER" "$WEIGHTS/$model_file" "$WEIGHTS/$vision" "$OUT/$model-$version.json" --protocol "$version" || exit 1
  done
done
python evaluation/evidence/report.py --runs "$OUT" --out "$OUT"
node audit.mjs "$OUT"/[49]B-*.json
```

For the final audit, supply only the four raw result arrays. The default mode records traces locally. To send telemetry to a configured Sentry project, add `--hosted` to both protocols with the ignored local `.env.sentry` in place. Sentry receives tool names, call counts through spans, token usage and decision metadata. Drafts, frame images and the model's free text remain out of the SDK spans. The viewer links target the original private Unspoiled project. Local-only runs have no indexed trace to open.

See [the diagnostic protocol](DIAGNOSTIC.md) for the secondary 4B experiment. Run it on the local 4B server on port 18821 using the same inference flags. It reuses exact requests within one run. It does not send any Sentry events.

```sh
python -B -c 'import json,sys; sys.path.insert(0,"evaluation/gpu"); from probe import CASES; print(json.dumps([row[:3] for row in CASES]))' | node evaluation/evidence/diagnostic.mjs .local/diagnostic.json
```
