# Paired Colab run

This notebook measures visual inference within a single Google Colab T4
session. It is a benchmark. It does not host the app or test the network
between a viewer and a remote model. Free GPU availability varies.
See [Colab resource limits](https://research.google.com/colaboratory/faq.html#resource-limits).

## Build locally

From the repository root, prepare the two pinned film fixtures as described
in [the sampling guide](kaggle.md) if needed. No Kaggle job is required.
Use a fresh output directory. The builder never overwrites a notebook.

~~~sh
python3 -B evaluation/progressive/colab_gpu.py
~~~

The notebook under `.local/progressive-colab/` contains the agent code,
333 Sintel frames and 1,985 His Girl Friday frames. See the introductory
cell for credits. It contains no personal movie, account key, reference
answer or audio. Keep inputs and outputs private. Its only model downloads
are the pinned 4B and 9B weights and their vision encoders. The runtime
checks SHA-256 hashes on binaries, models and both sample sets.

## Run in an authorized free account

Check the account and runtime allocation before execution. Select the
free T4 under **Runtime → Change runtime type**. Decline upgrades and
paid compute. Choosing a T4 alone does not verify the billing plan.
Run all cells in order and keep the session open. Each movie receives
a fresh agent and six trace segments. The second film reuses the warm
models. Save the notebook with cell outputs. Disconnect and delete
the temporary runtime after confirming the save. The agent never
mounts a Google Drive or transmits Sentry credentials.

## Collect and inspect

Use a local copy of the saved notebook. The collector reads only report
data from output cells, never notebook code. A report is saved separately
for each completed film. The first can be retrieved if the second stops.
Treat the returned data as untrusted and check the aggregate results before
sending the allowlisted trace fields to the development Sentry project.

~~~sh
python3 -B evaluation/progressive/colab_gpu.py --collect "$SAVED_NOTEBOOK"
node evaluation/progressive/summary.mjs full colab
node evaluation/progressive/summary.mjs feature colab
~~~

For each completed, verified job, set `job` to `full` or `feature`.

~~~sh
set -e
report=".local/progressive-colab/$job/unspoiled-results.json"
original=".local/progressive-gpu/$job/run.ipynb"
test -s "$report"
node evaluation/progressive/summary.mjs "$job" colab
node --use-system-ca --env-file=.env.sentry evaluation/progressive/telemetry.mjs "$report" "$original" colab
node --use-system-ca --env-file=.env.sentry evaluation/progressive/kaggle-media.mjs render "$job" colab
node evaluation/progressive/summary.mjs "$job" colab
node evaluation/progressive/brief.mjs colab
~~~

Report unavailable windows, misses after a 16-second prebuffer and quality
against the independent labels. Separate GPU setup from inference. Speech
and playback projections combine local stage measurements with GPU timings.
Only an end-to-end live playback test can establish real-time delivery.
