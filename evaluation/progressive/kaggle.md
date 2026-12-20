# Repeating the progressive benchmark

This measures the shared progressive scene agent on 111 consecutive windows of
[*Sintel*](https://archive.org/details/Sintel) © Blender Foundation 2010,
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). We scaled the video
and extracted JPEGs for the private benchmark. The local speech fit adds
synthesized audio. The source has no user media or manual descriptions.

The feature test uses [*His Girl Friday*](https://archive.org/details/HisGirlFriday)
(1940, Columbia Pictures, directed by Howard Hawks, US public domain). Its
5,291.84 seconds span 662 windows. The final partial window has frames at
5,288 and 5,290 seconds. The remaining 0.192 seconds after the soundtrack
ends are excluded from speech opportunities.

## Inputs and safeguards

Use FFmpeg 7.1.5 and one of these verified inputs.

| Run | Local file | Video | Private GPU samples |
| --- | --- | --- | --- |
| full | `.local/transfer/sintel.mp4` | 2048 × 872, 24 fps | 333, width 448 px |
| feature | `.local/progressive/feature/film.mp4` | 320 × 240, 25 fps | 1,985, width 256 px |

The builder verifies the source SHA-256 and every JPEG. The model gets
samples from +0, +2 and +4 seconds in each complete window. Live extraction
uses the same sample times for these films with a different JPEG encoding.
There is one persistent agent across six telemetry segments. Neither the
independent reference labels nor the original audio go to the GPU worker.

Use the [private accelerator instructions](../accelerator/README.md) for
retention, owner authorization, and recovery. The remote worker checks free
Kaggle quota and refuses paid scaling. The notebook has no account credentials.
Only the local operator sends filtered traces to the development Sentry project.
The raw report and spoken files can contain spoilers. Keep them private.

## Operator steps

Use a clean job directory for each authorized comparison. A build alone cannot
launch compute. Select `full` or `feature` for the job below.

~~~sh
node --test evaluation/progressive/kaggle*.test.mjs
job=full
python -B evaluation/progressive/kaggle.py --job "$job"
folder=.local/progressive-gpu/"$job"
python -B evaluation/accelerator/bridge.py "$folder" submit --wait
~~~

If collection was interrupted, resume the same notebook. This cannot submit a
new notebook. A blocked artifact download uses the verified ZIP recovery in
the accelerator instructions.

~~~sh
python -B evaluation/accelerator/bridge.py "$folder" collect --wait
~~~

Local speech detection can run while the notebook waits. Sampling keeps
completed rows in the private job folder and can resume after interruption.
Keep CPU-heavy tests separate when measuring speed.

~~~sh
node --use-system-ca --env-file=.env.sentry evaluation/progressive/kaggle-media.mjs prepare "$job"
~~~

Once there is a checked report, run the offline continuity audit and the
Kokoro fit. Submit the checked GPU spans exactly once per completed notebook.

~~~sh
report="$folder/unspoiled-results.json"
if test "$job" = feature; then
  node evaluation/progressive/feature-audit.mjs "$report"
else
  node evaluation/progressive/continuity.mjs "$report"
fi
node --use-system-ca --env-file=.env.sentry evaluation/progressive/kaggle-media.mjs render "$job"
node --use-system-ca --env-file=.env.sentry evaluation/progressive/telemetry.mjs "$report" "$folder/run.ipynb"
node evaluation/progressive/summary.mjs "$job"
node evaluation/progressive/brief.mjs
~~~

The brief names both films and contains only fixed text and checked counts.
After a report arrives, rerun **python3 -B submission/package.py** with the
original walkthrough in place. The private report and ZIP will include these
results. The article stays a draft and is never published automatically.

## Reading the results

The GPU report records startup time, per-call timing and token usage, memory,
each decision, and the state after each window. Its unpaced deadline comparison
starts the movie clock after a fixed 16 seconds on a loaded worker. An
unavailable call is a failure. Count withheld proposals separately from lines
that reach the listener. The initial *Sintel* notebook used a 60-second
inference timeout. The feature notebook allows 180 seconds to accommodate cold
CUDA initialization on T4 workers.

The private `spoken/timing.json` combines measured local preparation, GPU
inference, and local speech-fit costs. Each accepted line has its WAV beside
the timing file. The projection waits for the next window to enter a
24-second lookahead. The measured-start clock begins playback once the first
16 seconds of film are processed. The fixed-start clock instead allows 16
seconds of wall time for buffering. A line misses playback only if it finishes
after its proposed speech time. A window can miss its start time and still
deliver a line on time.

These projections omit queueing, notebook and model setup, remote transfers,
browser scheduling and seeks. They assume continuous playback and processing
of every window. They cannot establish live hosted latency or visual accuracy.
Use the separate continuity and listening reviews for the content.
