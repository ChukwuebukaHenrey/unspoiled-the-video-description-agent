# Private Modal playback benchmark

The agent runs on the operator machine. It sends a single request to a
temporary private L4 over Modal's authenticated SDK for each actual model
decision. Qwen3-VL 4B observes first and Qwen3.5 9B reviews uncertainty.
The player continues to use its local models. There is no public GPU
endpoint or forwarding of viewer uploads.

## Cost and access

[Starter pricing](https://modal.com/pricing) includes monthly credits and
can charge for overages. [GPU access](https://modal.com/docs/guide/gpu)
requires a valid payment method even when credits cover the compute.
Check available credits, other workspace jobs and
the [workspace spend limit](https://modal.com/docs/guide/budgets#spend-limits)
in [Usage & Billing](https://modal.com/settings/usage). Run only after
the owner confirms enough remaining credits and a **$0 out-of-pocket
limit**. The CLI flag records that manual check. It cannot set the limit
or read the balance. A short-lived CLI token still has account permissions.
Authorize only for the intended workspace and revoke it after the run.

The benchmark requests one L4, two CPU cores and 16 GiB. It limits new
requests to the first 90 minutes, including startup. One last request and
container shutdown can take longer. This timer cannot enforce a dollar cap.
The app exits with the operator process. No persistent deployment is created.

## Run

From the repository root, use Node 24 and Python 3.12. Prepare both
private benchmark notebooks using [the original guide](kaggle.md) if
missing. No Kaggle sign-in or submission is needed. The runner reads only
the embedded image data and checks each SHA-256 against a constant. It
never evaluates notebook code. The two sources are [Sintel](https://archive.org/details/Sintel)
© Blender Foundation 2010, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/),
and [His Girl Friday](https://archive.org/details/HisGirlFriday) (1940,
US public domain). Only resized JPEGs, the constrained prompt and recent
context go to the models. No soundtrack, labels or Sentry keys are sent.

~~~sh
umask 077
uv venv .local/modal-sdk --python 3.12
uv pip install --python .local/modal-sdk/bin/python 'modal[api-proxy-support]==1.7.1'
export MODAL_CONFIG_PATH="$PWD/.local/modal-sdk/profile.toml"
export MODAL_EXTRA_CA_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
.local/modal-sdk/bin/python -B evaluation/progressive/modal_gpu.py check
python3 -B -m unittest discover -s evaluation/progressive
.local/modal-sdk/bin/modal token new --expires-in 12h
~~~

The following command allocates real compute. It refuses existing results.
If only one film needs a run, add `--job full` or `--job feature`.

~~~sh
.local/modal-sdk/bin/python -B evaluation/progressive/modal_gpu.py run --confirmed-zero-spend-limit
~~~

Cold setup is recorded separately. If both films run together, the second
uses the already loaded models. A changed container invalidates the run.
The 16-second prebuffer clock includes per-request network latency. A
missed deadline matters even when total time beats the movie length.
Measured speech fitting and projected playback still exclude browser
transfer, client scheduling, user seeks and listening comprehension.

## Audit and trace

Use the existing development Sentry configuration only on the operator
machine. Each film has six trace segments. The replay records accepted
batches separately for each run. Reconcile pending batches before retrying.
Raw reports can contain plot details and must stay private.

~~~sh
set -e
for job in full feature
do
  folder=".local/progressive-modal/$job"
  original=".local/progressive-gpu/$job"
  test -s "$folder/unspoiled-results.json"
  node evaluation/progressive/summary.mjs "$job" modal
  node --use-system-ca --env-file=.env.sentry evaluation/progressive/telemetry.mjs "$folder/unspoiled-results.json" "$original/run.ipynb" modal
  node --use-system-ca --env-file=.env.sentry evaluation/progressive/kaggle-media.mjs render "$job" modal
  node evaluation/progressive/summary.mjs "$job" modal
done
node evaluation/progressive/brief.mjs modal
~~~
