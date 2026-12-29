# Unspoiled • hardware comparison

## Current scope

The legacy GPU builders refuse to package the withdrawn Charade images. Do not restore the files to make an old command work. The historical run notes below describe how previous results were obtained. See [media rights](../../docs/RIGHTS.md).

For a local regression check, run `python3 -B evaluation/gpu/test_notebook.py`. Mock servers replay the saved observations, using inert byte slots for removed frames. The retained holdout keeps its original image fingerprints. This tests decisions and routing without a GPU, an external account or fresh visual inference.

## Historical runs

### Combined reviewer on two films

Run `python -B evaluation/gpu/build_evidence.py --hybrid` to create `Unspoiled-Hybrid.ipynb` in the parent directory. Run it privately on a T4 with internet access and 14 GiB of temporary disk space. Both pinned servers stay on GPU 0. Each receives one unscored warm-up. The 4B result contains the 16 combined decisions and all model calls. The 9B result lists only referrals. Memory measurements overlap and should never be added.

Run `python -B evaluation/gpu/compare_hybrid.py HYBRID.json PREVIOUS_GPU.json OUTPUT_DIR` from the project with Node 24 and the app dependencies. This checks each model load, the original cases, labels, request hashes, response order, score totals and both model endpoints. It replays recorded answers through the editor without contacting a model or hosted Sentry. Local trace checks cover parentage and tokens. Only the Kaggle job measures GPU inference.

Use the same 16 inputs for regression testing. All scenes have been examined during development. Count every HOLD as a miss and an accurate line on hold as a false alarm. Check all six false visual statements for exact rewrites, and the two policy violations for the precise action without any inference. A reduction in false alarms is useful only if those checks still pass.

### Previous single-model runs

Run `python evaluation/gpu/build_evidence.py` from the checkout. It writes `Unspoiled-Kaggle.ipynb` in the parent directory. Import it into a private Kaggle notebook. Choose a T4 if available, enable Internet and run all cells. Save `unspoiled-results.json` before stopping the session. The run needs no API token. The notebook contains film stills and spoilers.

This version runs the project's `agent.mjs` and `policy.mjs` on the same 16 inputs as the [CPU review](../evidence/REPORT.md). It checks the input fingerprints, excludes the warm-up, and reports holds, false alarms, unsafe accepts, pairs, timing and sampled device memory. It excludes Sentry transmission, synthesis and playback. Model requests go to a loopback server on the notebook machine. The scorer keeps the reference decisions separate from the controller.

Run `python -B evaluation/gpu/test_notebook.py` with Node 22.12+ and Python 3.10+ to replay the archived responses on localhost. This verifies the adapter, case order and scoring without GPU or model downloads. Testing actual CUDA inference requires a GPU session.

### Verify a collected GPU report

Run `python -B evaluation/gpu/compare_gpu.py /path/to/unspoiled-results.json /path/to/output` with Node 24 and Python 3.10+. It verifies both model revisions, GPU memory evidence, the 16 ordered fingerprints, actions, policy routing, tool calls and reported scores against the saved CPU runs and original keys. It replays the GPU responses through the reviewer without sending requests. Incomplete or inconsistent reports fail the check.

The JSON summarizes both films separately and together. The CSV shows every proposed line and expected decision next to each model's CPU and GPU actions. Speedup uses the median of the 14 vision decisions, excluding the warm-up and the two rules that stop before inference. CPU times include local Sentry instrumentation. GPU times omit it. The peak memory is a sample of the entire device.

### Earlier single-decision test

Run `python evaluation/gpu/build.py` in the checkout. This writes `Unspoiled-GPU.ipynb` one directory above the checkout. Import as a private Kaggle notebook, choose GPU T4 if available and enable Internet. Run all cells once. Download `unspoiled-results.json` and stop the GPU session. No secret, Sentry project or model key is required. Do not expose an inference service publicly.

The pinned Linux x86-64 CUDA 12.8 build needs a compatible driver, runtime libraries, GPU architecture and at least 10 GiB free temporary space. Each clean run downloads about 10.4 GB to the remote machine. A failure before GPU offload is not a valid GPU score. The two models run separately, so this test cannot establish whether both fit in VRAM together. GPU 0 is used even on dual cards. The CUDA path still needs verification on the selected account.

### Reproducing the baseline

Start llama.cpp b13435 in one shell with the 4B files named in runner.py. Use another shell for the Python command.

```sh
llama-server -m Qwen3VL-4B-Instruct-Q4_K_M.gguf --mmproj mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf --host 127.0.0.1 --port 18742 -ngl 0 -c 4096 -np 1 -t 4 --reasoning off --no-cache-prompt --image-min-tokens 48 --image-max-tokens 96
python evaluation/gpu/cpu.py --port 18742
```

The source is three ordered frames each from four [Charade excerpts](https://archive.org/details/charade-1963-4k). Human-defined gaps and name visibility come from data/windows.json. Spoken durations are controlled inputs. The timing pair intentionally keeps both the line and frames identical. KEEP means the line may proceed to human review. REDACT removes a premature name, REWRITE addresses unsupported action and SHORTEN addresses a time overrun. Only the scorer sees the target decision. A model that flags every line fails all four valid controls.

Repeat on the same runtime to compare speed. Do not multiply the effective sample size when repeating prompts. Preserve an untouched set of new scenes before tuning. The image token budget matches the current app and may be too low for fine visual details. Exact decision accuracy is a different task from the existing visual review benchmark.

For a second-stage test, time an uninterrupted 30–60 second rights-cleared excerpt from upload through speech detection, agent tool calls, measured voice generation, safety checks and final playback. Report the elapsed time divided by clip length, actual spoiler leaks, false holds, speech overlaps and tool failures. Keep load time separate and match each attempted repair to a hosted Sentry trace. A small decision test alone cannot validate this end-to-end path.

## Recorded editor report

The combined report is linked from the editor's comparison page at `/hybrid`. To rebuild the CSV and offline HTML, use the verified raw reports with `compare_hybrid.py` above. Add `--refresh-demo` to refresh the served HTML. Run the following against a running editor with the output paths from the comparison.

```sh
node evaluation/gpu/hybrid-browser.cjs OUTPUT_DIR/Unspoiled-Hybrid-review.html OUTPUT_DIR/Unspoiled-Hybrid-summary.json
```

The comparison uses archived stills and reference decisions. No project or hosted model access is required to read the results. Individual frame notes can include spoilers.

## Run history and checks

The single-model baseline is stored in `runs/individual.json`. The first combined run is stored in `runs/first-hybrid.json` and was verified with the controller in commit `a29a37c`. It had 15 correct decisions, one false alarm and no unsafe accepts. It missed a stationary gaze because neither movement reading described the eyes. The second pass adds a model-selected check of whether a still image is sufficient after two negative motion readings. If so, 4B and 9B inspect that detail independently. The agent never receives a case number, film label or reference answer in its prompts.

Reproduce the current report from the repository root with the following commands.

```sh
python -B evaluation/gpu/compare_hybrid.py evaluation/gpu/runs/hybrid.json evaluation/gpu/runs/individual.json .local/review
python -B evaluation/gpu/test_hybrid.py
python -B evaluation/gpu/test_notebook.py
node --test --test-isolation=none
```

The first pass and the follow-up reuse all eight known scenes. The labels were already available during development. They measure regressions on these cases. They cannot establish accuracy on unseen films, consistency across repeated GPU runs, or suitability for blind and low-vision listeners.

The [first combined collection](https://github.com/ChukwuebukaHenrey/unspoiled-gpu/actions/runs/50444907709) used notebook commit `2ff269e`. The [final collection](https://github.com/ChukwuebukaHenrey/unspoiled-gpu/actions/runs/50446010667) used notebook commit `5f22af2`. Both workflows are private. The final notebook's SHA-256 is `dabf1415a96a922c2d85336c0e072926ef7295973fea2721c302832b53528523`.

| Kaggle pass | Correct | Valid lines flagged | Visual mistakes caught | Correct pairs | Median visual review |
|---|---:|---:|---:|---:|---:|
| 4B alone | 11/16 | 5/8 | 6/6 | 2/6 | 0.945 s |
| 9B alone | 12/16 | 4/8 | 6/6 | 3/6 | 2.095 s |
| First combined | 15/16 | 1/8 | 6/6 | 6/6 | 2.901 s |
| Combined with still-detail check | 16/16 | 0/8 | 6/6 | 6/6 | 3.019 s |

Only C4 changed between the combined passes. The original motion and wide notes missed a downward gaze. Both focused detail checks supported it. Six of 14 visual decisions used 9B in the second run. The two rule violations were blocked without inference. Median referral time was 6.971 s. Total measured decision time was 59.182 s. The two models ran on one Tesla T4 with a sampled combined peak of 9,883 MiB. The timings exclude downloads, startup, warm-ups, voice generation and playback. The Kaggle jobs did not send hosted Sentry traces. The editor and trace audits ran locally.

The verdict and the evidence can still disagree. On H1 the wide view recognized a rising carton, while 9B mentioned little vertical motion and still endorsed the line. Preserve the human approval step. Evaluate a new set of films before estimating field accuracy.
