# Reproducing the connected action comparison

Run in an isolated checkout with the inputs from the [continuity study](../continuity/REPLAY.md). The action study uses the original licensed MP4s, fresh imports and the same local model servers. Start the servers using the project guide. Set SENTRY_ORG and SENTRY_PROJECT for the signed-in Sentry CLI. Store only the configured SDK settings in the ignored environment file.

The import runner compares the original MP4 hashes with the earlier trial. It copies only content-addressed model response files, which are reusable only for identical models, image requests and completion code. It runs the motion scan again. It never reads a prior editor script or loads a past schedule. A normalized intermediate encode can vary. The final comparator requires byte-identical JPEGs at all sampled frame positions on both films.

Use a fresh study directory. The packaging and validation commands write the published samples and evaluation JSON in this checkout.

```bash
set -e
root=.local/continuity/actions
function run_action_stage() {
    local stage_name="$1"
    shift
    node --env-file-if-exists=.env.sentry "evaluation/continuity/$stage_name.mjs" "$@"
}
node --env-file-if-exists=.env.sentry evaluation/actions/import.mjs
for stage_name in contacts direct; do
    for film in a b; do
        run_action_stage "$stage_name" "$root/$film"
    done
done
for stage_name in recheck review audition; do
    run_action_stage "$stage_name" "$root/a" "$root/b"
done
OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/continuity/check_audio.py "$root/a" "$root/b"
python -B evaluation/continuity/hosted.py "$SENTRY_ORG/$SENTRY_PROJECT" --actions
python -B evaluation/continuity/validate.py --actions
python -B evaluation/actions/compare.py
node evaluation/continuity/package.mjs /workspace --actions
PORT=3000 node evaluation/continuity/player.cjs /workspace/Unspoiled-actions-listener.html
```

If Sentry is still indexing the final segments, repeat the hosted fetch and validation. No missing segment can pass validation. The listener checks require a local server on the selected port, Chromium and Playwright. They also test the standalone HTML with all external requests blocked.

Run `node --test --test-isolation=none` and `OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/actions/test_motion.py` to check the decision policy and optical motion tool without rendering new speech.

The latest checkout runs the corrected policy directly. The archived first review used revision 3eae3f1 and the next used 468423e. For the comparisons we preserved each complete pass, re-used the identical six input stages and ran review, audition, decoded audio checks, hosted verification and comparison again on both excerpts. Visual calls key on the precise input, so only new requests need fresh inference on a repeat review. The writer runs fresh for each pass. The initial and second decision records are initial.json and roles.json here. The final recordings match results.json.
