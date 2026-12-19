#!/usr/bin/env bash
# Run the same production decisions in a research-only, approval-free audition.
set -eu
exec 9>.local/continuity/movement/compute.lock
flock 9
for key in "$@"; do
    case "$key" in a|b|c) ;; *) exit 2 ;; esac
    dest=".local/continuity/movement/$key"
    for stage in review audition; do
        node --env-file-if-exists=.env.sentry "evaluation/continuity/$stage.mjs" "$dest" >"$dest/$stage.log" 2>&1
    done
    OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/continuity/check_audio.py "$dest"
done
