# Story workflow QA

## Final run

On December 20, 2026, `npm test -- --test-concurrency=1` passed 184 checks, with zero skipped or cancelled. The Python suites passed 18 tests across action tracking, movement, delivery and saved GPU notebook responses. The notebook builder now includes the inference queue that the agent imports. Both model replays passed after adding that dependency. The GPU tests replay previously saved responses without starting a new Kaggle job.

The [separate movie checks](REPORT.md) used the real models and voice. They verify 19 audible cue starts across the six recordings in the updated player. [The browser results](UX.md) distinguish the keyboard and simulated phone checks from a live screen-reader evaluation.

```sh
npm test -- --test-concurrency=1
for suite in evaluation/actions evaluation/movement evaluation/delivery evaluation/gpu
do
  PYTHONPATH=.deps OPENBLAS_NUM_THREADS=1 python -B -m unittest discover -s "$suite" -p 'test_*.py'
done
```

## Result

The isolated HTTP and media test passed on Linux with Node 24.22.3, Python 3.12.14 and FFmpeg / FFprobe 7.1.5. Six focused regression tests also passed. A separate seeded sweep exercised 50,000 source timelines in each of the three modes. No narration overlapped a simulated speech interval, began before the selected action, crossed a prior narration line or ran past the end of the output. The checked-in fast test uses the first 300 timelines from that sweep, with seed 42.

These checks exercise the actual server, upload normalization, shot review workflow, timing code, muxer, download routes and deletion. A child process runs in a temporary directory on an ephemeral loopback port. Its frame scan, speech detector, model responses and voice generator are fixtures. The generated three-second clip has two 220 Hz bursts at known speech boundaries. The mock narrator writes a 24 kHz PCM wave with an 880 Hz tone. All application traces stay in the temporary workspace.

## What was verified

| Area | Evidence |
| --- | --- |
| Import and privacy | Invalid MP4 data, a missing audio stream, malformed protection settings and an inverted speech interval are rejected. Failed uploads leave no project folder. Successful imports remove the original upload and strip the test title and audio handler metadata. A protected name entered with an accent still blocks an early unaccented spelling. |
| Review | A suggestion carries no approval. Blank, unchecked, duplicate, out-of-range and prematurely named lines fail. Editing a verified movement preserves its shot boundary. Reversing an approach and handoff fails regardless of submission order. Moving the handoff earlier also tightens the approach deadline. |
| Standard | A 400 ms voice fits at 0.708 seconds. The exported MP4 and M4A stay at three seconds. WebVTT ends the line at 1.108 seconds and escapes the ampersand. A longer take with no gap returns a skipped line and no download key. |
| Adaptive | A 900 ms voice begins at 0.833 seconds and ends at 1.733 seconds. Decoded audio edges match within 10 ms. The first source burst ends at the original time. The second shifts by the inserted hold and keeps its duration. Video frame count and both stream lengths agree with the listening timeline. |
| Extended | Two checked lines in one shot, including a detail, produce two scheduled cues and a longer export than the single key action. |
| Downloads | MP4, M4A and WebVTT support byte ranges and return the expected media types, no-store caching and no-referrer policy. Stored metadata, sampled frames and source documents are unavailable through the media route. Replacing a mix retires its previous links and files. |
| Recovery | A voice process that writes a partial file then fails leaves no temporary take. A deliberate mismatch after muxing leaves no orphaned video. Both failures preserve the prior mix. An unreadable status file denies export access and returns a failed state that keeps deletion available. |
| Deletion | Deleting an idle or actively processing clip removes the project directory and revokes the private URL. The test waits for a model request to start, then observes its cancellation signal on deletion. The next upload reaches review with a suggestion. |
| Telemetry | After a local SDK flush, the test checks for a narration trace and rejects matches for the fixture's project ID, sampled export keys, protected name, script, image marker and private error message. |

## Reproduce

Run from the project root after installing the Node dependencies. The media test needs Python, FFmpeg with libx264 and AAC, FFprobe and permission to open a loopback listener. It requires no model servers, weights or hosted credentials.

```sh
node story-guards.test.mjs
node story-delivery.test.mjs
node --test --test-isolation=none actions.test.mjs contact.test.mjs movement.test.mjs story.test.mjs policy.test.mjs name-protection.test.mjs uploads.test.mjs
```

Run the media test directly and check for a pass. If loopback access or a required executable is unavailable, it reports a skip. The restricted workspace denied loopback binding. The full media test passed in the permitted local execution environment.

## Limits

The synthetic tests establish behavior for controlled inputs. They cannot establish real speech detection accuracy, natural voice quality, model grounding, blind listener comprehension, browser accessibility or hosted trace contents. A private project link grants access to its holder. The application has no account-level isolation. Deletion revokes access and aborts the pending model request. An external model server or a local media encoder may take additional time to stop computing.
