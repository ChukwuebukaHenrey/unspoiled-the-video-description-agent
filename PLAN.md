# Unspoiled • implementation plan
18 December 2026 · Proposed schedule in WAT

Build for an audio-description editor who wants to hear what a viewer would hear at a particular moment. The editor signs off on the action, even when automated checks pass. The first deliverable is a local, single-editor workspace. Every cue uses absolute movie time for export and relative time for audition.

## Milestones and exit checks

| Target | Work | How we know it works |
|---|---|---|
| Dec 18 • first slice | Import the eleven Charade excerpts, ordered frames, human reveal markers, speech detections and three recorded drafts per cue. Build the scene picker, edit box, voice synthesis, soundtrack mix and approval list. | Reproduce the early name and overrun on V0. Restrict identity, shorten, audition, approve and export a timed description. Invalidate review after a change. |
| Dec 19 • agent | Supply three ordered frames and only the permitted character description to a local vision model. Measure synthesized audio. Allow one text rewrite for an overrun. Reject early names, incomplete sentences, remaining overruns and speech risk. Retain the first attempt for diagnosis. | Inspect the actual request on both sides of a reveal boundary. Simulate an unavailable model and malformed responses. Recorded takes remain usable with the model offline. |
| Dec 20 • project ingestion | Add a bounded local MP4 + SRT importer with ffprobe duration checks, UTF-8 subtitle validation and editable cue boundaries. Extract three frames and 16 kHz mono audio with FFmpeg. Run Silero VAD across the entire cue plus padding. | A second rights-cleared clip can be imported without changing code. Reject corrupt files, negative times and missing audio. Keep files local and clean up on deletion. |
| Dec 21 • continuity | Replace the fixture registry with an editor-managed timeline of characters, aliases and first safe timestamps. Default uncertain reveals to hidden. Support multiple subjects. Invalidate affected takes when timestamps move. | Test a repeated character, two aliases, a scene crossing a reveal and an absent reveal. Future metadata never enters either prompt. |
| Dec 22 • accuracy | Show frame evidence beside suspect actions, collect correction reasons and allow a skip. Add an independent check for reversed actions and unsupported objects. Treat disagreement as a hold. | Use V7 and V9 as regression cases. Score unsupported actions separately from name leaks. Never release on a model vote alone. |
| Dec 23 • delivery | Move approvals from browser storage to versioned SQLite records with hashes for source, text, policy and voice settings. Render approved speech onto a separate synchronized audio track. Include a WebVTT description sidecar and a review report. | Reopening preserves exact approved audio. A changed source invalidates the approval. No rejected cue reaches the exported track. Test playback in two players. |
| Dec 24 • accessibility | Test keyboard navigation, focus order, zoom, high contrast, screen reader announcements and voice clarity. Seek feedback from blind and low-vision listeners on unseen excerpts with consent. | Document tasks completed, confusing descriptions and untested claims. No claim of accessibility validation without listener evidence. |
| Dec 25–26 • release | Freeze dependencies, repeat the benchmark, record a short failure → trace → correction demo, verify rights before publishing, document setup and limitations. Recheck the challenge submission requirements. | Fresh clone works. Demo distinguishes live and saved runs. Submit by Dec 26 with Dec 27 for contingency. |

## Sentry integration as soon as the DSN arrives

1. Keep SDK output local by default. Start a fresh trace per evaluation. Distinguish imported examples, manual edits and live model calls. Record model, token usage, stage timing, retry count, measured duration, window length and reason codes. Exclude prompts, names, text, images, filenames, user identifiers and audio.
2. Configure the public client DSN server-side. Trigger one intentionally flawed saved example and one fresh restricted generation. Verify accepted delivery and find the same trace IDs in the Unspoiled project. Check that tools and model calls share a parent, then inspect the actual payload for sensitive data.
3. Group failures by policy version and cause. Graph premature names per pre-reveal attempt, timing failures before and after rewrite, speech conflicts, model latency and editor rejection rate. Separate local fixtures from real user traffic. Test transport failure without blocking playback.
4. Before submission, capture a real trace waterfall and explain which change reduced which failure. Do not present local records as hosted telemetry.

## Decision rules

- Keep generated speech off the approved track until an editor confirms the action. If any required check is missing, hold the cue. Leave intentional silence when a useful description cannot fit.
- Test with the original eight pre-reveal and three post-reveal windows, then a separate film. Seven pre-reveal windows share one identity. Report counts by film and character. A lexical test cannot prove absence of plot spoilers.
- Prioritize a reliable review loop, a second clip and hosted trace evidence over accounts, automatic face identification, collaboration and public hosting. If CPU inference is too slow for a stage demo, label recorded examples clearly and show one fresh call separately.

[Contest rules](https://dev.to/page/sentry-2026-12-02-contest-rules) · [General rules](https://dev.to/page/official-hackathon-rules)
