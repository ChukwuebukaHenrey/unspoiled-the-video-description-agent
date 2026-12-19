# Unspoiled delivery brief

Build an agent that lets a listener follow physical actions in film, preserving dialogue and suspense. Use local Qwen3-VL 4B to direct, Qwen3.5 9B to check uncertainty, Kokoro for voice and Sentry to trace decisions. Keep the system usable on a small laptop through the browser.

1. Assign independent engineering, QA, accessibility, film reference, compliance and listening roles. Keep the listeners isolated from all video, captions, prompts, code and prior answers. Compare the full soundtrack plus narration to a reference recorded independently from the source. Record specific misses, false claims, timing and uncertainty.
2. Fix verified failures through general mechanisms. Separate the action, actor, object, contact, color, direction and uncertain details. Require direct evidence before describing a transfer, landing or completed action. Never write a scene-specific script, insert a reveal early or restore a disputed sentence just because two drafts match.
3. Test the known clips against their unedited baseline. Count supported actions, unsupported claims and missed events separately. Run an unused film on fixed code with no previous observations and record the complete first pass. If a mechanism fails, preserve that pass and distinguish subsequent development trials from the unseen score.
4. Test the real player, editor, upload and export paths, permissions, timing, small screens and keyboard navigation. Verify hosted traces from the project. Keep media, prompts and access keys out of telemetry and public documentation. Save exact generated audio and timestamps. Report outstanding errors and avoid claiming universal coverage.
5. Prepare an original, rules-compliant demonstration and a submission draft. Do not publish, enter the competition, spend money or send media to other people. Escalate only genuine access or decision blockers after independent work is exhausted.

## Baseline audio-only assessment

The first evaluator ran in a fresh session with just three PCM audio files, random numeric IDs and a request for a chronological reconstruction. It received neither a list of target actions nor a transcript. It heard the film and the generated voice together. This is a machine comprehension check. No conclusion about blind viewers follows from that check alone.

* 53. The pour, approach, transfer to a woman and sitting were understood. The identity of the earlier crouching figure, staff holder and target of the approach were unclear.
* 14. The evaluator heard the withdrawal and the receiver lifted and held out. It could not tell which character did either or whether they were the same. It noticed a garbled sound before the last description.
* 27. The evaluator believed the erroneous landing and reclining narration. It heard the thump but could not tell what happened or how the rabbit got the red object before a crunch.
