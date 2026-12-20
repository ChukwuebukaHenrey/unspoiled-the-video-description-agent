# Unspoiled screen reader testing

**The browser tests and Linux accessibility checks passed.** Windows Narrator, Android TalkBack and iOS VoiceOver still need native verification. We had no access to those operating systems or a connected device lab. No human listener participated in this test.

## Task given to the team

Start with the running app. Using only accessible names, roles, state and navigation, find a described scene and an unedited one. Start, pause, resume, switch tracks and recover from a broken media file. Check which information a listener gets before opening the transcript. Then exercise editing, including errors, retries and the final mix. Keep focus on a useful control, preserve the current film position, avoid competing playback, and keep the recorded narration unchanged. Record the device or simulation used for each result and add a regression test for each fix.

## What the testers found

| Area | Before | Changes and checks |
| --- | --- | --- |
| Home | The first shortcut led to editing. An independent tester found duplicate mobile link names while the menu was closed. The word “movie” suggested a full film. | The first two shortcuts lead to a described scene and unedited clips. Closed menu contents leave the accessibility tree. The visible mobile actions resolve by unique names. The main button fits at nine sizes from 320 × 568 to 1440 × 900. |
| Described scene | Chromium put seven video stops before the app controls. The native Play name gave no context. | The first shortcut moves focus to one button for play, pause, resume, replay or retry. Switching off descriptions removes the explanation of narration pauses. Starting playback clears the ready notice without speaking over the film. |
| Unedited scenes | Four native audio stops preceded custom controls. Failed audio gave no direct way to retry the mix. | All six scene links lead to headings followed by a named play button. Restart becomes available after starting. Voice only retains the playhead. Playback, error recovery, optional timestamps and the transcript work by keyboard and touch. |
| Listening check | Playback depended on browser-specific controls. The simulated reader read fallback text claiming playback failed on a playable file. | Numbered play buttons precede native controls. Failures expose a retry action, status and download. Starting one recording pauses the previous one. Closed notes keep titles out of the initial browser accessibility tree. |
| Editor and studio | Repeated fields had ambiguous names. Shot playback moved focus away. Visible scene numbers were missing from accessible names. | The field name includes the shot and action. Failed validation identifies the field. Shot playback stays in the card. Original clip, reviewed mix and studio preview have separate named controls. A missing mix leaves no stale play button. |

## Test evidence

Seven routes were checked at 1440 × 900 and 320 × 640 in Chromium with reduced motion. At revision `9bc5b10`, axe-core flagged the same 20 elements on each layout across three rules. The baseline used that revision's HTML, styles and scripts against the same local media.

| Route | Findings per layout before | After |
| --- | --- | --- |
| `/` | 2 links outside landmarks and 2 inaccessible scrolling regions | 0 |
| `/agent-listen` | 5 action buttons with mismatched names | 0 |
| `/studio` | 11 scene buttons with mismatched names | 0 |
| `/listen`, `/listen-check`, `/story`, `/visual-review` | 0 | 0 |

The initial movie page had zero axe violations even though reaching its controls was cumbersome. Automated checks cannot establish listening quality or full accessibility. Axe also requested manual review of some contrast, caption and label-in-name cases. The description text download is not a dialogue caption track.

- **Keyboard and touch.** From inside the home document, Tab, Enter, Tab, Enter, Enter started the described clip. The first Tab reached the described shortcut. The next Tab after navigation reached the playback shortcut. Enter moved focus to the play button. The last Enter started playback. This path also passed with Chromium forced colors. Narrow touch navigation used Chromium's Pixel 7 profile and 320-pixel viewports.
- **Virtual reader.** Guidepup traversed actual documents by the simulated utterances. It activated links and buttons, switched descriptions and paused playback. Media time advanced. A failed recording recovered on the same control. Guidepup matches old names after a dynamic rename, so the test uses its keyboard command to refresh the current item and checks focus directly.
- **Linux OS bridge.** A fresh headed Chromium profile on a private display exposed controls through AT-SPI. The test used only AT-SPI actions to navigate from home, operate both players and change the Audio description and Voice only switches. The OS reported checked, unchecked and checked again for Audio description. The test ran muted. It did not evaluate audible speech.
- **Regression checks.** All 252 Node tests passed. The broader browser flow covered invalid uploads, shot changes, mixing failures and recovery with isolated fixtures. Three saved examples played at 320 and 1280 pixels through the local server. The test removed its own copies. The hosted and offline listeners were checked with existing media. No new model or GPU run was needed.

## Repeat the checks

The app uses Node, FFmpeg and Chromium. Run these commands from the project root. Use a second terminal for tests while the demo runs.

```sh
npm ci
PORT=3000 npm run demo
```

```sh
npm ci --prefix evaluation/accessibility --ignore-scripts
export APP_URL=http://127.0.0.1:3000
export CHROMIUM=/usr/bin/chromium
npm run test:accessibility
npm test -- --test-concurrency=1
```

For the Linux OS check, use a system with Python 3, PyGObject, a working Xorg dummy driver, xauth, xdpyinfo, D-Bus and AT-SPI. The script creates a temporary profile and a separate display. It accepts a loopback app URL only.

```sh
/usr/bin/python3 evaluation/accessibility/linux-atspi.py
```

The isolated test package injects Guidepup and axe into test browser contexts only. The running app has no extra screen reader script or third-party speech service. The additional browser checks use Playwright from the test package or the environment.

```sh
export NODE_PATH="$PWD/evaluation/accessibility/node_modules"
PORT=3000 node evaluation/delivery/ux-browser.cjs
PORT=3000 node evaluation/next/editor-browser.cjs
node evaluation/next/listen-browser.cjs
node evaluation/transfer/listen-browser.cjs
PORT=3000 node evaluation/continuity/player.cjs --delivery --rechecks
```

## Native device sign-off

Use a fresh tab with sound on. Start on the home page with no instructions beyond the listening goal. Record device, OS, browser, speech settings, the first confusing announcement, and whether recovery worked without looking. Exact wording varies between readers.

1. On Windows, use Edge with Narrator. Windows + Ctrl + Enter toggles Narrator. Try scan navigation, then repeat with Tab, Shift + Tab, Enter and Space.
2. On Android, enable TalkBack in Accessibility settings and open Chrome. Swipe right and left to move, double-tap to activate, and use touch exploration. Repeat at large text size. On iPhone, repeat in Safari with VoiceOver.
3. Find the described scene. Confirm the app identifies the scene, playback action and switch state. Pause, resume and rewind. Listen for whether screen reader feedback masks narration or dialogue. Check that turning off descriptions leaves the original soundtrack playing.
4. Return to unedited clips. Choose a different scene. Switch between the full mix and voice alone, then interrupt playback and come back. Check that the position, selected mode and focus remain understandable. Test a failed load and retry.
5. Retell the scene before opening the transcript. Record any missed action separately from problems operating the controls. A listening exercise with eyes closed is useful feedback. Native screen reader sign-off and feedback from blind listeners are still outstanding.

[Windows accessibility support](https://support.microsoft.com/en-us/accessibility/windows) · [Google TalkBack guide](https://support.google.com/accessibility/android/answer/6283677?hl=en)
