# Pre-change notes · 29 December 2026

Based on a351353 and the 28 December brief. Before changing code, the generated Pages directory exposed 12 VTTs containing 68 narration occurrences. Six fireside variants account for 49 occurrences across 10 distinct statements. The other six research tracks account for 19. No per-line record of a person's decision with evidence and an edition fingerprint exists. Prior edited or machine-checked status cannot establish that decision. Invented details across all 68 are unknown, not zero. The old listener guide provides no two-scene counterbalanced rewind comparison. The originally unseen forest trial reported 0 of 4 core actions and a false frog. The later notebook error and fruit omission are known regression cases.

Predictions and falsifiers, recorded before implementation:

1. The publication check will reject the old output, swapped media, orphan tracks and draft text while accepting the original un-narrated sample. Any such draft that passes, or any clean build blocked, falsifies this.
2. The private preparation check will withhold every mix until every line is individually attested against the same bytes. A forged edit using a stale decision, early disclosure, a detected speech overlap, or an untouched draft passing is a failure. Labels alone cannot prove a human's identity or catch an unannotated visual error.
3. Two new, dialogue-only radio scenes can compare the existing dialogue lookup with ordinary rewind on a single device. Any future line exposed, a name or question retained, hidden content announced early, missing order combination, inaccessible control or unexpected network transfer fails the exercise. Test with keyboard and narrow touch layouts, then leave listener measures blank for people.
4. Separating required events from invented claims should expose both silence and unsupported detail, including a missed fruit exchange, four missed rescue actions and the notebook error. Score first exposure separately from repeats. A silence earning a perfect score, or a repeat represented as a blind holdout, is a failure.

## Second timing source

The first test found no overlaps using Silero alone. Comparing the human-checked character dialogue intervals in data/sample/dialogue/lines.json exposed additional conservative boundaries. Predict three Michael mixes with "She looks down." possibly entering a protected interval by 55 ms. Test with both sources, splitting intervals around inserted pauses so a held frame cannot falsely appear to contain speech. Reject flagged editions in the receipt check but make them reviewable. A held interval incorrectly scored as dialogue, or a flagged edition eligible for release, falsifies this change.

The mapping that shifted both ends by the start's offset falsely extended the fourth dialogue window through the hold beginning at 17.208 s. Invert each boundary independently and clamp times inside a hold to its source frame. Expect zero flags on the source adaptive-heart edition and five conservative conflicts elsewhere, including two extended reflection lines overlapping the next reply even after the hold.

## Rewind parity

Independent review and a check of the WAV durations both found a bias. One 10 second rewind missed the answer by 340 ms in A and 85 ms in B. Shorten both by two turns and require both clues to start at least one second after that single rewind. Fail preparation if the measured timings do not meet this, including the gap before the task. Check the generated pages in both orders and link the review licence.

## Delivery and independent checks

Desktop playback should work from file URLs with no network at all. For mobile devices that cannot run JavaScript from Files, an explicit private IPv4 listener-only server should return a single offline document. Any access to review, adjacent files or submission of answers would be a failure. Put the audio element in the DOM to verify actual playback and focus progression, including fast seeking in tests, without substituting fake audio. Measure run times instead of assuming the controls are usable.

This managed Chromium refuses all file URL navigation (ERR_BLOCKED_BY_ADMINISTRATOR). Run the generated documents via intercepted loopback URLs in Playwright, serving only named documents and six local MP4s. Abort and fail every other request. Expect the same replay and ordering results through this origin. Direct local file navigation and actual screen readers need device tests.

## Content-only leaks

A release can carry raw narration in a differently named text file even without a VTT. Detect verbatim lines from private tracks in release text, require the one original clip, and exercise renames and changed bytes. Release allowlist and rights checks remain necessary since text matching cannot detect paraphrases.

## Historical scoring

The first row selector picked the fourth run's rejected example instead of the fifth run's spoken line. Bind to the exact fifth-run trace, assert that the archived number of spoken lines agrees, and refuse any changed wording. Use only the two first exposures for holdout estimates. A fixture with one supported event and one invented detail should retain both signals.

## Reproduction

Root dependencies now pin Playwright and axe. Resolve these from the root and rerun without a second dependency tree. A first test on the generated pages passed both widths. Expect the same 16 scene plays and 12 private mixes, zero unexpected requests or axe violations, with root tools. Preserve unit tests for HTTP restrictions, receipt failures and stored evidence.

## Outcome

The fresh candidate accepted the single pinned undescribed cut. All 49 decisions remain pending. Five timing risks suppressed the approval choice. Both historical first-exposure examples missed all six selected actions, with two documented false animal identities. The later two cases still missed six, with an unsupported notebook switch. Independent review found the initial rewind disadvantage. Shortened dialogue gave one rewind a 1.97 s lead in A and 1.51 s in B.

The eight unit checks passed, including an isolated loopback server test. Strict TypeScript and knip passed. Root Playwright ran four orders on desktop with keyboard and four at 320 CSS pixels with touch, covering 16 plays and 12 mix openings, without unexpected requests, browser errors or reported axe violations at the checked states. The private review test downloaded only a pending record. No speaker listened on behalf of a participant. Browser tests seek to transition points. File URL playback, actual hearing, understanding and speed with personal screen readers remain unverified.
