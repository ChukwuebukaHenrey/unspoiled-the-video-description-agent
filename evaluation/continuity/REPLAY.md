# Replaying the study

Use the local Qwen servers, Kokoro Heart, FFmpeg and Python dependencies in the [project guide](../../README.md). Allow the servers to finish loading before inference. The study ran on CPU with deterministic decoding, one request at a time. The two normalized source excerpts are private working copies of the licensed material identified in [the protocol](../story/PROTOCOL.md). The export script checks their file hashes. A different encode needs its own verified attribution and hash. Keep the input directories and model observation files out of Git.

For a fresh pair, use a clean work directory under the checkout. Set BOWL and PHONE to the two original MP4 paths. The observer refuses to overwrite an earlier trial. Use the workspace Sentry environment file only if configured.

```bash
set -e
function run_continuity_stage() {
    local stage_name="$1"
    shift
    node --env-file-if-exists=.env.sentry "evaluation/continuity/$stage_name.mjs" "$@"
}
run_continuity_stage observe "$BOWL" .local/continuity/a
run_continuity_stage observe "$PHONE" .local/continuity/b
for stage_name in contacts direct; do
    for film in a b; do
        run_continuity_stage "$stage_name" ".local/continuity/$film"
    done
done
run_continuity_stage recheck .local/continuity/a .local/continuity/b
run_continuity_stage review .local/continuity/a .local/continuity/b
run_continuity_stage audition .local/continuity/a .local/continuity/b
OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/continuity/check_audio.py .local/continuity/a .local/continuity/b
```

The current code runs the latest checks by default. The historical first review ran with the policy in f2c1a2f and the isolated motion review used 689fb92. Only run the following comparisons in an isolated checkout if you want to reproduce the revision study. Each pass records a new review, continuity decision and mix. It uses the original six trace segments and can reuse matching visual requests within the same import. It does not use a prior script or prior audio mix. The unmodified sentence and voice key may reuse the exact measured Kokoro take.

* The first pass writes to .local/continuity/a and b. Use --first with hosted.py and validate.py.
* Run repeat.mjs without arguments to create the followup directory. Re-run review, audition and the audio checks on its a and b directories. Use no flag with hosted.py and validate.py.
* Run repeat.mjs --linked to make the linked directory. Run the same three steps on both subdirectories. Use --linked with hosted.py and validate.py.

After Sentry indexes the traces, use the authenticated CLI as shown below. The validator requires complete span trees and replaces the corresponding **study result JSON** in this checkout. No trace export, private key or access URL belongs in source control.

```bash
python -B evaluation/continuity/hosted.py "$SENTRY_ORG/$SENTRY_PROJECT" --linked
python -B evaluation/continuity/validate.py --linked
node evaluation/continuity/package.mjs /workspace --linked
PORT=3000 node evaluation/continuity/player.cjs /workspace/Unspoiled-linked-listener.html
```

The package step writes the listener assets. It will only use the known public excerpts. The browser test needs Playwright and Chromium and checks the live route and the standalone page with all external requests blocked. The separate upload test in evaluation/story/upload-browser.cjs uses its own temporary clip and tests the human approval workflow. Its simulated edits cannot enter the scene study.
