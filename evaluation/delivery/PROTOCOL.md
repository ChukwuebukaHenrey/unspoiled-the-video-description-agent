# End-to-end and listening protocol

Compare the final automatic result against observable events. A successful
HTTP response, a matching trace and fluent narration each answer different
questions. Only the last two steps assess the meaning of the result.

## Development material

Use the same three films as the [movement study](../movement/REPORT.md).
Reuse their immutable input and observations as described in [WARM.md](WARM.md).
Do not carry over approvals, a corrected script, generated speech or mix decisions.
Run the director, independent checks, chronological reconciliation, unapproved
audition, encoded video check and soundtrack check. Count only audible events
as successes. An action detected privately but never heard is a miss.

The original audio-only assessor's answers are recorded in [BRIEF.md](BRIEF.md).
Use the following 11 audible events and one separate identification question
for comparison. They describe the development footage. They are never prompts,
rules, labels for model selection or inputs to the writer.

| Scene | Audible events | Counterexamples to report |
| --- | --- | --- |
| By the fire | Crouched posture, pour, bringing the bowl closer, giving the bowl to the woman, sitting | Claimed contents, stirring, footsteps or a handoff before release |
| Telephone | Moving back, lifting the receiver, holding it out | A claimed transfer, dialogue-only commentary or a wrong participant |
| Meadow | Passing flight, falling object, pickup | Landing on the head, reclining, unsupported identification of the object or hand |

Score the telephone participants separately. Does the listener know whether
the person stepping back is the person holding out the receiver? Also report
other descriptions, including uncertain details, and the timing of the action
near the end of the meadow clip. An absence of false statements does not
make a silent clip useful.

## New clip

An independent reference author selected a different film and recorded
the visual sequence before the run. The pinned MP4 has SHA-256
`10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2`.
The reference document has SHA-256
`b8eca55a059de9b3e9d7331e26225cb81694363c4ac9bd55703eacf7772dca16`.
Keep the reference out of the inference environment and away from the
listener. Import the MP4 into an empty project and keep its entire first
result, including holds and any failures. Score later adjustments separately.
“New” refers to this evaluation history. Pretraining exposure is unknown.

## Verification

1. Compare the actual local span IDs, parent relationships, tools, model
   names, cache hits, input and output token counts against Sentry. Check
   for private identifiers, media, prompts and sampled text in telemetry.
2. Check the encoded MP4 at narration onsets against the source frames.
   Compare the waveform with the source and the isolated narrator. Report
   extensions and dropped lines. Speech detection can miss dialogue.
3. Create random numeric filenames for the complete mixes. Use only
   metadata-free mono PCM audio at 16 kHz. Keep pauses, dialogue, effects and
   music. Give an isolated agent no conversation history, title, script,
   event checklist, pictures, transcript, access to the film or other inputs.
   Ask for a chronological account, ambiguous actions, pauses and any problems
   following the voices. Record the answer before revealing the source.
4. Compare each response to the separate visual record. Mark unsupported
   inferences and omitted events explicitly. If a repair changes the audio,
   send it to a fresh listener without the earlier answer. Treat this as a
   diagnostic test. Blind and low-vision viewers still need to evaluate the
   experience, including screen-reader use, comprehension and pacing.
