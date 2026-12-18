# Unspoiled

A single-editor prototype for writing and auditioning audio descriptions against real footage. Read [the implementation plan](PLAN.md) for the delivery schedule and release criteria.

## Run locally

Tested on Linux x64 with Node 24, Python 3.12 and FFmpeg with AAC support. Run from the repository root. The server binds to loopback only.

```sh
npm ci
python -m pip install --target .deps espeakng-loader==0.2.4
npm test
npm start
```

Open http://127.0.0.1:4317. In the first cue, choose Full record to hear the early name. Choose Identity restricted to remove the name while retaining the overrun. Choose Short rewrite or edit the text and render again. Watch the entire action before approving. Export VTT writes approved descriptions with absolute film timestamps. The clips are previews starting at each cue and include extra footage. A long draft can run beyond the end of its preview. Trust the duration reported from the full WAV.

Source selection and typing invalidate the selected approval. Decisions live in localStorage in this browser. Avoid simultaneous tabs. An unapproved edit is lost on navigation. The exported file is a timed text description track. It does not contain audio. This editor displays spoilers to the reviewer.

## Optional live inference

Saved model examples work without a model server. Generate live calls a local OpenAI-compatible llama.cpp server. Use [llama.cpp b13435](https://github.com/ggml-org/llama.cpp/releases/tag/b13435) and [Qwen3-VL-4B-Instruct GGUF](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) with its vision encoder. Weights are separate. In a second shell from the model directory run

```sh
llama-server -m Qwen3VL-4B-Instruct-Q4_K_M.gguf --mmproj mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf --host 127.0.0.1 --port 18821 -ngl 0 -c 2048 -t 4 -np 1 --no-warmup --image-min-tokens 48 --image-max-tokens 96
```

The model sees three frames, a human-supplied appearance, the available time and an eligible name. It receives no reference action. An overlong line without early names gets one text-only rewrite. The app synthesizes each attempt with eSpeak NG and checks the measured duration, first possible speech onset, name tokens and final punctuation. Speech data was precomputed with Silero VAD. Terminal punctuation cannot prove sentence completeness. No automatic visual fact checking is implemented. The telephone and ledge examples demonstrate why human review matters.

## Diagnostics and tests

- With the app running, run `node smoke.mjs` to mix 33 example previews and verify time checks, unique trace IDs, static routes and media ranges. Run `node audit.mjs` after the SDK flushes to check local trace relationships and selected content markers.
- Local Sentry SDK spans go to .local/traces.jsonl. To opt into hosted delivery set SENTRY_DSN in the server environment and restart. Only new runs go to that project. Check transport status in the console and verify the run ID from Run details in Sentry. The UI indicates configuration only. No prompt, media or raw narration fields are deliberately attached to spans.
- Previews and traces accumulate under .local. Delete generated previews when no longer needed. This prototype has no authentication, production retention or multiuser isolation. Keep it local.

## Material

Eleven short excerpts from [Charade (1963), Internet Archive](https://archive.org/details/charade-1963-4k), matching film frames, editorial timestamps and recorded Qwen outputs from the December 18 experiment. The original film, model weights and installed dependencies are excluded. Check distribution rights before publishing. Use original or cleared footage for the public demo. The sample contains repeated identities and has not been evaluated by blind or low-vision listeners.
