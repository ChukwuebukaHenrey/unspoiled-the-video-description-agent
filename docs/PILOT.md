# Can listeners get back into the story faster?

Start with three to five people. Each hears two original, short, fictional audio scenes once, one with Unspoiled and one with ordinary rewind. The question is whether a listener recovers a spoken detail and can still follow the ending. **No listener results have been collected.** This exercise tests a preset question with the same dialogue lookup as the player. It cannot establish how well free-form questions, streaming movies, visual description or speech recognition work.

## Prepare on the facilitator's computer

Use a current Node 24 release and FFmpeg with the Flite filter and the supplied system voices `slt` and `rms`. Check availability with `ffmpeg -hide_banner -filters` and look for `flite`. A build without that filter cannot create the listener kit. The private narration review alone needs only Node. From the repository root, run these commands.

```sh
node rights/check.mjs
node pilot/prepare.mjs
```

The second command creates two private pages under `.local/pilot`. Use `node pilot/prepare.mjs listener` or `node pilot/prepare.mjs review` to create just one. Keep these files local. [The original scripts](../pilot/scenes.mjs) belong to this project. The machine renders dialogue locally with two synthetic voices. There is no descriptive narration, copied film, remote speech service, account, microphone, analytics or result upload. See [rights and credits](RIGHTS.md).

1. Open `.local/pilot/listener.html` in your desktop browser. This standalone page includes the two temporary audio files. Never give participants the review page or this guide.
2. On a phone, use a trusted private Wi-Fi network shared with the facilitator's computer. Run `node pilot/serve.mjs 192.168.1.20` using the computer's own private IPv4 address instead of the example. In Windows, find the Wi-Fi IPv4 address with `ipconfig`. Open the temporary session URL printed by the command in the phone browser. Stop the server with Ctrl+C as soon as the page loads. The same page works offline. To reload after stopping, restart the server and use the new URL.
3. The server uses plain HTTP and a random path. Use it only on trusted local Wi-Fi. Anyone there with that URL could read the two fictional stories while the server runs. It cannot serve the review page, browse files or accept results. Do not forward ports, tunnel or upload the page. For a desktop that blocks file URLs, use `node pilot/serve.mjs 127.0.0.1`.
4. Make a private copy of [the blank results sheet](../pilot/results.csv) **outside this repository**. No participant names, contact information, audio, raw questions or quotes. Use only consecutive session numbers. Agree how long to keep the notes, who may see them and when to delete them before asking for consent.

## Reader setup

Use the person's own device, normal speech rate and headphones. Check speech and media volume separately. Disable any competing automatic page reader. Play a neutral system sound first. If the listener has already heard either scene, do not include that session in the unfamiliar-scene comparison.

- **JAWS on Windows.** Start JAWS and open the page in Chrome or Edge. H moves through headings. Tab or Shift+Tab moves between controls. Use the arrows on the order list, then Enter or Space to activate buttons. If an answer announcement is missed, move to the text just after the Ask button with the virtual cursor.
- **VoiceOver on iPhone.** Settings → Accessibility → VoiceOver. Open the local URL in Safari. Swipe right or left to move between items and double-tap to activate. In the picker choose the assigned order, then Done. Use the Headings rotor to return to the current task. Check whether media is ducked too far during speech.
- **TalkBack on Android.** Settings → Accessibility → TalkBack. Open the local URL in Chrome. Swipe right or left and double-tap. In the order selector, find the assigned number and double-tap. If an announcement is missed, swipe to the answer immediately after Ask. Check that reader speech and media both play through the intended output.

The page announces answers via a live region. It never starts a second speaking voice over a reader. The listener can pause, replay, skip answering by returning to the story, or end and clear the session. A first-time reader may need their own familiar navigation gestures. Never take over their device without explicit permission.

## Facilitator script

Read this before starting.

> We are testing the controls. You will hear two short stories and try two ways to recover something you might have missed. You can stop, skip a task or withdraw whenever you want. I won't record you. I will note only scores, time, help and preference without names. You can ask me to discard your notes before you leave. Are you happy to continue?

Wait for a yes. If declined, take no notes. Let the listener choose **I agree, start the test**. Do not read out the solutions or say which method you expect to win.

> Listen as you normally would. The story will pause and ask a question. Use the method offered to recover the detail, then choose Return to the story when ready. You may rewind again if needed. When the story ends, tell me in your own words what happened, including anything you are unsure about.

After each scene wait for an unaided retelling before prompting. If the listener asks for help, first repeat the instruction, then describe the relevant control. Never supply a story detail. If stuck after a minute, offer to stop or skip and mark it incomplete. After both tasks ask “Which method, if either, would you prefer next time? Why?” Record only the choice. Clear the page, close the tab and honour any withdrawal.

### Vary the order

Choose a starting row by chance before the first session. Move to the next row for each person, wrapping from four to one. Keep each listener on the same device for both tasks. With fewer or more than four people, report the order imbalance.

| Order | First | Second |
| --- | --- | --- |
| 1 | A, ask | B, rewind |
| 2 | B, ask | A, rewind |
| 3 | B, rewind | A, ask |
| 4 | A, rewind | B, ask |

Ask uses one press to submit the displayed question. The listener may also rewind. The comparison offers the same ten-second rewind without Ask. One rewind begins before the complete clue in both stories. The build checks that lead time for every local render.

### Scoring key for facilitators only

Each completed task gets one row. One point for each idea conveyed without a hint. Accept equivalent words. Mark absent ideas zero. Score additional clearly wrong details separately. A prompted or skipped retelling stays unscored.

| Scene and question | Setup | Location sought | Ending |
| --- | --- | --- | --- |
| A. What did she say about the key? | Museum locked before opening or the tour | Under a red flower pot | They got in |
| B. What did she say about the map? | Snow on the hiking route | Inside a green mailbox | They can use the river trail |

- **Seconds away** measures from the automatic question pause to the player starting the final line. It includes navigation and any replay. Copy the displayed time after the ending. This is a browser playback event, not a measurement at the ear. If an audio or device problem interferes, leave time blank and mark incomplete.
- Count rewind presses. Code help 0 for none, 1 for an instruction repeated, 2 for navigation or control assistance. Use the highest level needed. Record preference once, on the second row.
- Compare each person's rewind time minus Ask time. Positive means Ask was faster. Report each paired difference, number of completions, help, wrong details, total retelling scores out of three, location successes and preference counts. A quick wrong answer is a failure. Keep dropped or assisted sessions visible. Do not infer population effects or claim success on speed alone.

## Owner's separate narration review

Open `.local/pilot/review.html` on the computer where you generated it. Keep the file in place so the player can find the six local MP4s in `data/sample/modes`. Use a browser that can play local H.264 video. Regenerate it after any source change. No review choice is stored unless you download a decisions file.

If the browser blocks file playback, open the matching file directly in your offline media player and use the review page for timing and decisions. For example, adaptive-heart uses `data/sample/modes/adaptive-heart.mp4`. The other stems are `adaptive-michael`, `standard-heart`, `standard-michael`, `extended-heart` and `extended-michael`. The un-narrated film at `data/sample/original.mp4` uses source seconds without inserted pauses. The mobile study server never exposes these files.

1. Select one edition and watch it in full using the video controls. Check who did what, to whom, and when that became apparent. The page lists both the original evidence time and the line's exact times on that edition. Treat all proposed facts as unverified. Compare with the original cut if unsure.
2. Use the button before each decision to play from 1.5 seconds before the line. Check the words against the action, dialogue and later reveals. Listen for missing actions and overlaps too. Hold anything ambiguous. A blocked line cannot be approved in the form. Correct the source and produce a new review copy before reconsidering it.
3. Only when personally satisfied with every line and the complete scene, attest to this edition and download its decisions. The download also works for partial or held decisions, but those cannot pass. Switching editions keeps decisions until reload. Attestation must be made again if a decision changes. Keep decision files private, outside Git.
4. Check one decisions file with, for example, `node pilot/check.mjs adaptive-heart /path/to/adaptive-heart-review.json`. It recomputes media and VTT hashes, the evidence and the mapped timing intervals. Missing or changed decisions, rejected lines, speech overlaps and premature narration block the edition.

The checker tests the record supplied by a trusted person. It cannot establish identity, detect every missed word or infer truth from images. **No decision automatically publishes media.** A future release needs explicit human clearance, a separate rights review and a change to the current exact-file allowlist. The current public build permits only the original, undescribed cut. The 19 lines from six experimental tracks remain excluded from this review queue.

### What is waiting

All 49 occurrences in six versions remain unapproved, across ten distinct statements. Five also intersect conservative dialogue windows. The three Michael mixes flag “She looks down.” Both extended mixes flag the reflection line. Hold these until checked and retimed. These are timing risks, not a finding that speech was certainly audible throughout each protected window.

## What the historical visual tests say

[The scoring checks](../pilot/scoring.test.mjs) compare saved spoken output with [the fruit key](../evaluation/delivery/RESERVE.md) and [the forest key](../evaluation/next/HOLDOUT.md). Those keys predate the first runs. This re-scores existing evidence. No new model run or new listener session took place. The counts concern the selected exchange and rescue, and the specifically documented false claims only.

| Evidence | Required actions omitted | Documented unsupported details |
| --- | --- | --- |
| [Fruit, first exposure](../data/sample/agent/llamigos.vtt) | 2 of 2. Offer and receipt | 1. Llama identified as goat |
| [Forest, first exposure](../evaluation/next/REPORT.md#first-two-passes) | 4 of 4. Trapped, lifted, freed, flew | 1. Bird identified as frog |
| [Fruit, later test](../evaluation/next/REPORT.md#fifth-pass-with-targeted-checks) | 2 of 2 | 0 among the checked claims |
| [Forest, later test](../evaluation/next/REPORT.md#fifth-pass-with-targeted-checks) | 4 of 4 | 1. Invented shift of the notebook to the left hand. It was already there |

Later runs used known material. They provide regression evidence only. A silent output misses all required actions even if it invents nothing. Any new wording needs a fresh comparison with visible evidence. The release decision prevents these mistakes from being published. It does not demonstrate improved visual understanding.

## Reproduce the automated checks

With Node 24, the root dependencies installed via `npm ci`, Chromium and FFmpeg available, run the following commands. Set `CHROMIUM` to your browser executable if it is not at `/usr/bin/chromium`.

```sh
node --test pilot/pilot.test.mjs pilot/scoring.test.mjs
node pilot/prepare.mjs
node pilot/browser.mjs
```

The browser checks run four orders on desktop keyboard and at 320 CSS pixels with touch emulation, exercise real media via intercepted local requests, seek to transitions, check the six draft mixes and inspect an unapproved export. Automated accessibility checks do not replace listening with JAWS, VoiceOver or TalkBack. See [predictions and outcomes](../pilot/EXPERIMENTS.md).
