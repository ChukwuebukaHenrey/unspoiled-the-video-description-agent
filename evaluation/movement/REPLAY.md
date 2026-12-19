# Reproduce the movement study

Use a clean work directory under the project, following the [model and voice setup](../../README.md) and the [earlier import guide](../continuity/REPLAY.md). The Linux study needs FFmpeg, OpenCV, NumPy, the local Qwen services, Kokoro Heart and the Sentry CLI. For hosted verification the ignored SDK environment file needs a working project DSN. The signed-in Sentry CLI needs permission to read this project. Set SENTRY_ORG and SENTRY_PROJECT in the shell. No model weights, secrets, editable projects or raw Sentry envelopes are included in the source archive.

## Inputs

The first two files are the exact originals of the earlier [action study](../actions/REPLAY.md) at `.local/transfer/fireside.mp4` and `.local/story/receiver.mp4`. Place the third licensed source in the study directory, [Big Buck Bunny](https://archive.org/download/BigBuckBunny/big_buck_bunny_480p_h264.mov). The study used the archive's 480p H.264 file. Its SHA-1 in archive metadata was `53e13b41de67996c2a073e1fd14c4993e0412e5c`. Cut the continuous excerpt as follows.

```bash
mkdir -p .local/continuity/movement
(
    cd .local/continuity/movement
    ffmpeg -nostdin -v error -ss 75 -i big_buck_bunny_480p_h264.mov -t 21 \
        -map 0:v:0 -map 0:a:0 -map_metadata -1 -vf scale=854:480 \
        -c:v libx264 -preset veryfast -crf 17 -threads 2 -pix_fmt yuv420p \
        -c:a aac -b:a 160k -movflags +faststart new.mp4
    sha256sum new.mp4
)
```

A different encoder can produce different bytes. The raw export and listener scripts restrict attribution and packaging to the three recorded digests. They do not open access to arbitrary uploads.

## Run

Use a fresh study directory. Each script obtains a local file lock to serialize CPU inference across evaluation processes. In the actual trial the first two workloads briefly overlapped, slowing inference substantially. The replay scripts now run them in sequence. Either way the stage traces include scheduling and contention and should not be used to compare model speed.

```bash
set -e
for scene in a b c; do
    bash evaluation/movement/prepare.sh "$scene"
    bash evaluation/movement/listen.sh "$scene"
done
python -B evaluation/continuity/hosted.py "$SENTRY_ORG/$SENTRY_PROJECT" --movement
python -B evaluation/continuity/validate.py --movement
python -B evaluation/movement/compare.py
OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/movement/check_sync.py
node evaluation/continuity/package.mjs /workspace --movement
PORT=3000 node evaluation/continuity/player.cjs /workspace/Unspoiled-movement-listener.html --movement
```

The source-hash comparison of previous projects in the validator needs the local earlier import records. A repeat study can omit warming by keeping the old observation cache outside the checkout. The cached requests use a digest of the model name, complete request with image bytes, and inference code. A mismatched frame sets the entire clip on the cold path. The new movie always starts without prior observations. If Sentry has not finished indexing, repeat the fetch and validation. The package step replaces the three listener samples. Playback checks require Playwright, Chromium and the demo server listening on the specified port.

During the study the running preparation shell script was changed to serialize later trials. The first shell reported a parse error after writing both complete recheck records. All six input stages per film were individually verified in Sentry. The final script passed a shell syntax check and subsequently processed the third film from a fresh import.

The first bowl attempt at revision `1e9837e` used wide views alone. Its [record](wide.json) includes the full transcript and the reason for dropping the sitting line. Its private artifacts were saved under `.local/continuity/movement-wide/a`. The subsequent closer view used the same frames and shared the six input stages. It reran the review, continuity and mix. No frame, decision or timestamp was manually injected.

The first telephone review was at revision `c85a44c`. Its private artifacts were saved in the parallel `b` directory. Run `node --env-file=.env.sentry evaluation/movement/diagnose.mjs .local/continuity/movement/b` at that revision to repeat only the failed writer calls. The diagnostic takes its input from the verified motion record and writes a separate trace. It never writes to the approved timeline. The validator can audit both archived runs with `--movement --wide`. Revision `d451d22` reran the phone review and mix, then processed the new film. The only change to agent behavior after the bowl rerun was the syntax check for a lift paired with extension.

## Tests without model inference

```bash
node --test --test-isolation=none
OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/actions/test_motion.py
OPENBLAS_NUM_THREADS=1 PYTHONPATH=.deps python -B evaluation/movement/test_views.py
```
