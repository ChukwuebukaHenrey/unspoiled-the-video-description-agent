# Listening and editor checks

## Entry points

The first Tab on the home page still reaches the studio shortcut. The second reaches **Hear the agent’s unedited scenes**. Keyboard focus skips the animated introduction. The visible **Hear the agent** button opens the same recordings. **Listen** opens the edited sample and **Describe a clip** opens the review workflow.

On `/agent-listen`, choose a scene, play the full soundtrack with narration, or use **Voice only**. The switch keeps the playback position, volume, mute state and speed. Pauses between lines remain. **Play from first line** skips the opening silence. Expand **Read or replay each line** to play from a particular sentence. The sample uses automatic suggestions and can contain errors. The edited sample on `/listen` is a separate recording.

## Browser results

Headless Chromium passed the following checks through Playwright on a loopback server with hosted telemetry disabled.

| Area | What the check establishes |
| --- | --- |
| Navigation | Tested the home page from 320 × 568 through 1440 × 900, including the 810 px breakpoint. The primary button stays clear of the animated columns at rest. The phone menu opens with Enter and returns focus on Escape. The studio shortcut, direct agent link and edited sample are keyboard reachable. |
| Playback | Checked accessible names in Chromium’s accessibility tree, switch states, keyboard playback and transcript replay. Only one scene played at a time. Switching modes or narrators in the edited player kept focus on the select. |
| Recovery | A failed timing request left Standard descriptions and voice selection available. A failed video could be retried. An unavailable soundtrack could be replaced with narration alone. A missing project returned the upload form and a message, with the file input next in the tab order. |
| Editor | Tested the form at 1280 × 820 and 320 × 568. Empty files and a reveal time without a name were caught before upload. A rejected upload could be retried. The shot button regained focus after playback. Editing cleared approval. Unchecked drafts with invalid times did not block approved lines. |
| Mixing | Checked approach and handoff tags separately from manually added actions. A failed progress request could be retried without losing edits. The original clip and mixed preview paused one another. A result without any spoken lines stopped the previous preview and removed its download targets. |

The browser checks use real sample media. They intercept requests that would upload, render or delete a clip, and simulate progress and media failures. The missing-project check uses a real server response. See [Story workflow QA](QA.md) for the separate server and media tests.

## Run locally

From the repository root, start a loopback server without loading the hosted tracing configuration.

```sh
env -u SENTRY_DSN HOST=127.0.0.1 PORT=4329 node server.mjs
```

With Playwright and Chromium installed, run these commands in another terminal. The edited player check also accepts a portable listener file as an argument.

```sh
PORT=4329 node evaluation/delivery/ux-browser.cjs
APP_URL=http://127.0.0.1:4329 node evaluation/transfer/listen-browser.cjs
```

## Limits

Keyboard operation and the browser accessibility tree were checked. This run did not include live screen reader speech, physical mobile devices, other browser engines or a study with blind listeners. The tests cannot establish narration accuracy or listener comprehension. Reloading a private project restores the agent’s suggestions. Unsubmitted edits remain in the current tab only.
