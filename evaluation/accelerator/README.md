# Private GPU processing

Use this only on the owner's private machine or personal preview. A publicly reachable editor would let someone else use the account's quota. The web server can play saved GPU examples without a GitHub account. CPU processing remains the default for new clips.

## What runs where

1. The workspace decodes the upload, detects likely speech and cuts, normalizes the video and applies the editor's name disclosure policy. The GPU option accepts a normalized movie up to 11 MiB. The usual input ceiling is 40 MiB and 60 seconds.
2. With explicit consent, the builder packages the application files on a fixed allowlist plus the processed film, sound, timing data and protection settings. A notebook has no editor access key, Sentry credentials, Kaggle token, GitHub credentials or manual corrections.
3. The owner-only workflow on the default branch of the private [compute repository](https://github.com/ChukwuebukaHenrey/unspoiled-gpu) uses the existing Kaggle Actions secret. The notebook travels through a private Git blob. For larger jobs the workflow separates out a private Kaggle dataset and verifies its visibility. The notebook checks the media hashes before running either model. Each submission requires a free hour of remaining GPU quota and disabled paid scaling. The requested notebook timeout is one hour.
4. One T4 runs both quantized models, with simultaneous weight downloads and separate GPU load measurements. The notebook runs the same six analysis stages as a CPU upload. The 4B model directs the investigation. The 9B model reviews the evidence. Each model can defer uncertain cases.
5. The application validates media and policy hashes, GPU records, trace parents, clocks, tool and model names, token counters, shot timing and the disclosure rule. Only sanitized SDK spans are forwarded to Sentry. No prompt, audio, screenshot, film title, project key or draft text is included in the forwarded attributes. The app retains the remote stage clocks. Local import and rendering have their own traces.
6. The editor checks the proposed text and timing. Kokoro and FFmpeg run in the workspace. The private offline evaluation command has a separate audition path that never grants approval.

**Retention.** Local deletion removes the project and interrupts local processing. Already dispatched jobs can still run. Copies may remain in GitHub object storage, Kaggle notebooks, datasets and backups. GitHub Actions report artifacts expire after one day. Delete remote datasets and notebooks separately under the owning account if required. Use only footage that may be shared with both services.

## Operator setup

Use the [local dependencies](../../README.md), GitHub CLI and an owner account authorized on the private compute repository. Without the repository or its secret, use the saved examples or CPU mode. Never provide the browser or uploaded media with an API token.

In an owner session with the existing GitHub connection, run the worker in the foreground.

~~~sh
node evaluation/accelerator/operator.mjs
~~~

In a separate private web process, start the editor.

~~~sh
UNSPOILED_PRIVATE_GPU=1 npm run demo
~~~

The worker listens on an owner-only Unix socket. It accepts a random local project ID for a new, explicitly selected job. It has no TCP listener. The GPU checkbox disappears after a worker is stopped and the page is refreshed. Restart the worker if the environment sleeps. A private server with its own authorized GitHub CLI environment can dispatch directly without the extra process.

**Result recovery.** The bridge normally downloads the matching Actions artifact and installs the checked report. Some networks block GitHub's temporary storage URL. In that case a verified receipt identifies one specific run and artifact. Use the editor's private download link and supply the original ZIP. An operator can also use the connected GitHub app and the command below. A different ZIP, an expanded archive or a file for a different run will be rejected.

~~~sh
python -B evaluation/accelerator/receive.py <private-folder> <original-zip>
~~~

For a browser upload, use the editor's recovery control so validation and rendering continue automatically. The command above is for offline batches. A collect request cannot launch a new job. Never resubmit just to retrieve a completed result.

## Repeating an offline comparison

Use licensed files, a fresh output directory, a configured development Sentry project and the same normalized inputs. Replace the illustrative paths below. The three-film audition and publication scripts accept only the registered source hashes.

~~~sh
node --env-file=.env.sentry evaluation/accelerator/prepare.mjs .local/my-run film1.mp4 film2.mp4 film3.mp4
python -B evaluation/accelerator/build.py --detached .local/my-run/0 .local/my-run/1 .local/my-run/2 --output .local/my-run/run.ipynb
python -B evaluation/accelerator/bridge.py .local/my-run submit --wait
python -B evaluation/accelerator/bridge.py .local/my-run collect --wait
node --env-file=.env.sentry evaluation/accelerator/audition.mjs .local/my-run
~~~

The extra collect command is only needed to resume an interrupted wait. A return code of 3 means an exact ZIP is needed. For matched follow-ups, pass the baseline folder to the prepare command with the --match option before the fresh output directory. The comparison records any fresh H.264 encode that differed and uses the exact baseline bytes after checking source and policy.

The [experiment record](../next/REPORT.md) distinguishes the initial pass and the follow-ups. Use the audit script with the corresponding --repeat, --structured, --independent or --targeted flag. An --offline run checks an existing private cache. The first audit uses the authenticated Sentry CLI. Shared reports contain no raw frames or private project keys.

The commands below install all three reviews, build the neutral listening page, and prepare an offline volunteer pack. Replace --targeted with --structured for the third pass shown in the video or --independent for the fourth. These commands require the operator's matching private artifacts. They never start a new notebook.

~~~sh
python -B evaluation/accelerator/audit.py --targeted --offline
node evaluation/accelerator/examples.mjs --targeted
node evaluation/next/listen.mjs --targeted --site
node evaluation/next/listen.mjs --targeted
~~~

To check the listener and the editor on a running private preview at port 3000, install Playwright with a local Chromium, then run these browser tests. The editor test creates isolated sample projects and removes only those copies. The listener test also checks the standalone file when present.

~~~sh
APP_URL=http://127.0.0.1:3000 node evaluation/next/listen-browser.cjs
PORT=3000 node evaluation/next/editor-browser.cjs
node evaluation/accelerator/compute-browser.cjs
~~~
