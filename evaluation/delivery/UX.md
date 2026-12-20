# Listening and editor checks

## Entry points

The first Tab on the home page still reaches the studio shortcut. The second reaches **Hear the agent’s unedited scenes**. Keyboard focus skips the animated introduction. The visible **Hear the agent** button opens the same recordings. **Listen** opens the edited sample and **Describe a clip** opens the review workflow.

On `/agent-listen`, choose a scene, play the full soundtrack with narration, or use **Voice only**. The switch keeps the playback position, volume, mute state and speed. Pauses between lines remain. **Play from first line** skips the opening silence. Expand **Read or replay each line** to play from a particular sentence. The sample uses automatic suggestions and can contain errors. The edited sample on `/listen` is a separate recording.

## Four-scene recording

The first four scenes of the hosted player and `Unspoiled-delivery-listener.html` contain the same 15 unedited lines. The first three clips were used during development. **Llamigos is an inaccurate first pass on a new film.** The agent misidentifies an animal and misses several actions. Both versions mark the scene in navigation and show a warning before playback. The heading and both audio tracks reference the warning for assistive technology. The [frozen visual reference](RESERVE.md) contains spoilers.

| Scene | Spoken lines | Listening time | Added pauses |
| --- | ---: | ---: | ---: |
| By the fire | 5 | 46.6 s | 6.6 s |
| The telephone | 2 | 21.7 s | 6.7 s |
| In the meadow | 5 | 24.0 s | 3.0 s |
| Llamigos | 3 | 23.9 s | 2.9 s |

Each scene offers the mixed audio, narration alone, described video and WebVTT descriptions. All 16 exported files and their hosted copies matched the SHA-256 values recorded during the auditions. The package checks the transcript and timestamps against the mix plan before copying any files.

## Two unedited retries

The hosted player and `Unspoiled-delivery-rechecks-listener.html` add two cards after the original four. Each retry reused observations from an earlier run on the same clip. The cards label that reuse before the playback controls. Their results describe repeat runs and should be scored separately from the first pass.

| Scene | Source | Spoken lines | Listening time | Added pauses |
| --- | --- | ---: | ---: | ---: |
| Short clip replay | Shorter excerpt from *Elephants Dream* | 1 | 8.6 s | 3.3 s |
| Llamigos replay | Same excerpt as the fourth scene | 3 | 25.3 s | 4.3 s |

The original four cards remained byte-for-byte identical, including the warning. The eight additional files matched their recorded SHA-256 values. Packaging produced four cards when no retry was available and five with either retry alone. Substituting another clip’s source record or mixed audio stopped the build before it wrote a file.

## Browser results

The following checks passed in headless Chromium 156 with Playwright 1.62.1. The loopback server ran with hosted telemetry disabled.

| Area | What the check establishes |
| --- | --- |
| Navigation | Tested the home page from 320 × 568 through 1440 × 900, including the 810 px breakpoint. The primary button stays clear of the animated columns at rest. The phone menu opens with Enter and returns focus on Escape. The studio shortcut, direct agent link and edited sample are keyboard reachable. |
| Playback | Checked accessible names in Chromium’s accessibility tree, switch states, keyboard playback and transcript replay. Only one scene played at a time. Switching modes or narrators in the edited player kept focus on the select. |
| Portable and hosted recordings | Checked the four-scene and six-scene versions at six widths from 320 to 1360 px. Chromium’s accessibility tree included the warning for the fourth player and reuse notices for the two retries. Tests covered chapter focus, all 19 transcript jumps, toggling narration, the embedded file bytes and hosted byte-range responses. |
| Recovery | A failed timing request left Standard descriptions and voice selection available. A failed video could be retried. An unavailable soundtrack could be replaced with narration alone. A missing project returned the upload form and a message, with the file input next in the tab order. |
| Editor | Tested the form at 1280 × 820 and 320 × 568. Empty files and a reveal time without a name were caught before upload. A rejected upload could be retried. The shot button regained focus after playback. Editing cleared approval. Unchecked drafts with invalid times did not block approved lines. With no suggested lines, the page explained how to add a description. The steps for a shot were initially collapsed and could be opened with Enter. |
| Mixing | Checked approach and handoff tags separately from manually added actions. A failed progress request could be retried without losing edits. The original clip and mixed preview paused one another. A result without any spoken lines stopped the previous preview and removed its download targets. |

The browser checks use real sample media. They intercept requests that would upload, render or delete a clip, and simulate progress and media failures. The missing-project check uses a real server response. See [Story workflow QA](QA.md) for the separate server and media tests.

A separate check of the original four scenes waited for the browser’s `seeked` event after every transcript jump on each track. All 60 jumps completed. The largest observed difference between the playback clock and the requested start was about 21 ms on the hosted player and 18 ms on the portable player. The requested start includes a 200 ms lead-in before the line. Audible latency was outside the scope of this measurement.

## Run locally

From the repository root, start a loopback server without loading the hosted tracing configuration.

```sh
env -u SENTRY_DSN HOST=127.0.0.1 PORT=4329 node server.mjs
```

With Playwright and Chromium installed, run these commands in another terminal. The edited player check also accepts a portable listener file as an argument.

```sh
PORT=4329 node evaluation/delivery/ux-browser.cjs
APP_URL=http://127.0.0.1:4329 node evaluation/transfer/listen-browser.cjs
PORT=4329 node evaluation/continuity/player.cjs --delivery /workspace/Unspoiled-delivery-listener.html
PORT=4329 node evaluation/continuity/player.cjs --delivery --rechecks /workspace/Unspoiled-delivery-rechecks-listener.html
```

The last two commands check the server and a portable file. Omit the file path to test only the hosted scenes. To rebuild the original listener and replace the hosted samples from the four completed audition folders, run `node evaluation/continuity/package.mjs /workspace --delivery` from the repository root. Add `--rechecks` to include available retries in the hosted player and write the combined listener under its separate filename.

## Limits

Managed Chromium blocks direct `file://` navigation. The offline test reads the exported HTML into a blank page and blocks HTTP and HTTPS requests. This exercises the embedded player without testing how the operating system launches the file.

Keyboard operation and the browser accessibility tree were checked. This run did not include live screen reader speech, physical mobile devices, other browser engines or a study with blind listeners. The tests cannot establish narration accuracy or listener comprehension. Reloading a private project restores the agent’s suggestions. Unsubmitted edits remain in the current tab only.
