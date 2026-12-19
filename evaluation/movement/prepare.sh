#!/usr/bin/env bash
# Fresh imports and observations. No old observation cache or script.
set -eu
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
    mkdir -p .local/continuity/movement
    run_stage observe "$film" ".local/continuity/move-$key"
    mv ".local/continuity/move-$key" "$dest"
    for part in contacts direct recheck; do
        run_stage "$part" "$dest"
    done
done
