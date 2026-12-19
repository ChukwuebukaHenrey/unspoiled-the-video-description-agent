#!/usr/bin/env bash
# Fresh imports and observations. Only exact visual requests on familiar
# clips are eligible for reuse after a completed survey.
set -eu
mkdir -p .local/continuity/movement
exec 8>.local/continuity/movement/compute.lock
flock 8
run_stage() {
    local name=$1
    shift
    node --env-file-if-exists=.env.sentry "evaluation/continuity/$name.mjs" "$@"
}
for key in "$@"; do
    case "$key" in
        a) film=.local/transfer/fireside.mp4 ;;
        b) film=.local/story/receiver.mp4 ;;
        c) film=.local/continuity/movement/new.mp4 ;;
        *) exit 2 ;;
    esac
    dest=".local/continuity/movement/$key"
    test ! -e "$dest"
    run_stage observe "$film" ".local/continuity/move-$key"
    mv ".local/continuity/move-$key" "$dest"
    if [ "$key" != c ] && [ -e ".local/continuity/actions/$key/observed.json" ]; then
        python -B evaluation/movement/reuse.py "$key"
    fi
    for part in contacts direct recheck; do
        run_stage "$part" "$dest"
    done
done
