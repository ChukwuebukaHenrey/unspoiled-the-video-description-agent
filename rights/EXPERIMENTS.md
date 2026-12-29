# Release rights checks — 29 December 2026 UTC

## Baseline before changes

Main at a351353. The published asset list in pages/assets.mjs plus the matching Pages output directory includes 65 media files (13 MP4, 18 M4A, 12 VTT, 22 visual/font files). The 13 movie files represent four films across different cuts and mixes. No build-enforced rights record exists for any of them. Existing credits in prose are useful evidence but do not resolve each layer. The tracked tree has 201 files with common media extensions, plus inline stills in public/visual-review.html and transcript data. The site includes Charade images. GUIDE.md explicitly leaves clearance open. These counts describe the release files, not playback frequency or permission conclusions.

## Changes to test

1. Excluding the eleven Charade videos, four rendered examples, 33 frames, five gallery assets, studio screenshot and the recording with unverified guide voice should leave zero of those originals in the candidate or fresh checkout. A retained file or renamed copy disproves that. Check tracked paths and file digests. Never publish the quarantine.
2. A fixed content manifest bound to each file and its required layers should reject any missing owner, source, licence, allowed use, attribution or transformation. Missing dialogue, missing soundtrack, substituted content, renamed media or leftover output from earlier builds must fail even where a nearby record is valid. Test each failure against a clean output. A script must not imply a clearance for its accompanying music.
3. Dependence on unreviewed packages should break the licence inventory check. Test altered and absent licence fields in lock entries. Optional tool and voice files should remain outside the shipped directory regardless of attribution.
4. A credits page should retain Blender Foundation attribution, the official credit link, a licence link and a description of our changes even without JavaScript. Inspect the release page and fail tests if any are missing.

## Checks and follow-up

Repository check passed on 161 assets. Using inherited stderr avoided a local subprocess pipe error. The Pages CSP requires external styles, so the credits page will use the release stylesheets. Test that no inline style is left. The release now includes the icon sprite, so require that asset as well. Test omission. Strict type checks cover the validator and its tests.

The two internal test scripts have been shortened for the listener study. Before reviewing them, expect the changed script to fail its file pin. After verifying only these two dialogues changed and checking no external material was added, update the script and inventory digests and rerun the check.

Independent review caught a gap in future layer edits. The digest pin catches an altered public transcript record, but a direct call to the schema checker accepted a script alone for that path. Add explicit dialogue checks for both files and tests dropping each subtitle. Record the SLT and RMS synthesizers as distinct pilot dependencies, even though no voice files are bundled. Reject removal of either dependency. The shortened test script changed the digest as expected and passed after review.

The new browser test dependencies stopped the build on package-lock.json as expected. The updated lock lists 134 packages with no new licence types. After updating that single pin, expect no licence errors.

Release browser test requested an absent /favicon.ico when viewing credits. Specify the same approved SVG favicon as the rest of the player. Verify the credits document includes that link and require a fresh build to replace any older credits document.

## Retired media and regression tests

The first combined suite failed nine context/replay tests because they read the removed Charade frames. Hypothesis — the decisions depend on recorded observer responses, not original pixel bytes during an offline replay. Use opaque frame identifiers only for retired cases and pin historical observations, fingerprints and cue inputs separately. Keep live image fingerprint checks where permitted. Require all old judgments, stage sequences, safety decisions, expected counts and failure cases to hold. A changed answer, new inference, changed recorded fingerprint or request for removed media fails the experiment. This tests decision replay only. It cannot reproduce visual inference on withdrawn clips.

## Results

* The manifest covers 161 file records, including 147 files with media extensions. Seven public asset files are pinned. Only one is a movie. The rest are the timed dialogue, font, font licence, icons and two project graphics. The public film has no added voice.
* All three rights suites passed. The unchanged release, credits, independent terms, digest substitutions, missing notices, altered lock metadata, extra media, inline media, symlink and unapproved transcript cases were exercised. Missing rights blocked the build. These are software checks, not proof of a legal right.
* All 16 offline context and decision replay tests passed after switching the removed frame inputs to inert identifiers. The recorded decisions still include the earlier misses. This does not reproduce inference on the removed footage.

The offline agent and GPU audition pages also contain duplicate timed narration in their HTML. Add file-level records so these copies stay bound to their credited films and scripts if a page changes. Expect the inventory to grow from 161 to 163, the public payload and its credit text to stay identical and all checks to pass.

Final inventory count is 163. The public directory passed the same content checks. All 34 combined decision, dialogue, build-fixture and rights checks passed with the final records.

## GPU notebook regression

Two notebook replay tests fail on missing Charade JPEGs. Predict that a builder which refuses withdrawn images, plus synthetic byte slots and independently computed test-only digests, will preserve prior 4B/9B mock decisions, routing, token counts and film-specific scores. Reject if an ordinary build can package any Charade still or a retained Tears of Steel fingerprint changes. No GPU or remote job is needed.

The notebook's C1 digest disagreed because Python emitted the four-second gap as 4.0 and JavaScript emitted 4. Normalize integer-valued gaps in the test derivation, preserving the normal assertion. Require both routing modes to pass.

The older single-decision notebook also reads Charade JPEGs directly. Route it through the same check and test that it refuses assembly by design, even with restored files. Describe retired workflows in the notebook README so an operator does not mistake a policy rejection for a missing download.

Both retired launchers stop without touching the withdrawn frame paths. All four notebook tests passed with loopback-only mock services. No GPU or remote compute was used.

## Hybrid comparison

The separate hybrid report tests depended on the retired notebook for input assembly. Separate the report's recorded case ledger from the notebook. Keep the original SHA-256 for every retained input and all text requests. Pin the ordered historical withdrawn-frame request digests and compare test-only position identifiers against a separate digest for prompt and order drift. Predict all six GPU regression tests pass without accessing withdrawn files or launching a model. Any altered input, request fingerprint, score, route or HTML mismatch rejects the change.

Full GPU suite passed all six tests on loopback, including 16 combined decisions, both warm-ups and 16 local traces. An additional mutation replacing the first recorded visual request digest was rejected. The report renders no withdrawn frames in either mode.
