# Unspoiled • hardware comparison

Run `python evaluation/gpu/build.py` in the checkout. This writes `Unspoiled-GPU.ipynb` one directory above the checkout. Import as a private Kaggle notebook, choose GPU T4 if available and enable Internet. Run all cells once. Download `unspoiled-results.json` and stop the GPU session. No secret, Sentry project or model key is required. Do not expose an inference service publicly.

The pinned Linux x86-64 CUDA 12.8 build needs a compatible driver, runtime libraries, GPU architecture and at least 10 GiB free temporary space. Each clean run downloads about 10.4 GB to the remote machine. A failure before GPU offload is not a valid GPU score. The two models run separately, so this test cannot establish whether both fit in VRAM together. GPU 0 is used even on dual cards. The CUDA path still needs verification on the selected account.

## Reproducing the baseline

Start llama.cpp b13435 in one shell with the 4B files named in runner.py. Use another shell for the Python command.

```sh
llama-server -m Qwen3VL-4B-Instruct-Q4_K_M.gguf --mmproj mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf --host 127.0.0.1 --port 18742 -ngl 0 -c 4096 -np 1 -t 4 --reasoning off --no-cache-prompt --image-min-tokens 48 --image-max-tokens 96
python evaluation/gpu/cpu.py --port 18742
```

The source is three ordered frames each from four [Charade excerpts](https://archive.org/details/charade-1963-4k). Human-defined gaps and name visibility come from data/windows.json. Spoken durations are controlled inputs. The timing pair intentionally keeps both the line and frames identical. KEEP means the line may proceed to human review. REDACT removes a premature name, REWRITE addresses unsupported action and SHORTEN addresses a time overrun. Only the scorer sees the target decision. A model that flags every line fails all four valid controls.

Repeat on the same runtime to compare speed. Do not multiply the effective sample size when repeating prompts. Preserve an untouched set of new scenes before tuning. The image token budget matches the current app and may be too low for fine visual details. Exact decision accuracy is a different task from the existing visual review benchmark.

For a second-stage test, time an uninterrupted 30–60 second rights-cleared excerpt from upload through speech detection, agent tool calls, measured voice generation, safety checks and final playback. Report the elapsed time divided by clip length, actual spoiler leaks, false holds, speech overlaps and tool failures. Keep load time separate and match each attempted repair to a hosted Sentry trace. A small decision test alone cannot validate this end-to-end path.
