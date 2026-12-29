# Listener pilot release journal

## Before editing the public player

On 29 December, main a351353 and production 79f7095e-b6b2-4a1f-b206-5e25131aa559 were the two baselines. In mobile Chromium, a local VTT contained “A safe line.” and a future marker. “What did she say about the train?” incorrectly returned the unrelated first subtitle. At 22 seconds the sample gave “Thank you.” At 12 after rewind it withheld that line. One future question was refused. Zero spoiler leaks observed in this small probe. No outbound HTTP requests observed after choosing the file. The old page loaded all six voice and timing combinations.

The old distribution exposed 13 movie files with no enforced layer-by-layer records. 49 cues across the six mixes and 19 more draft instances had no release receipts. The delivery evaluation documents at least one invented detail (goat). No complete count is known. See BACKEND-LOG.md for the first-audio baseline and repeat target. A screen reader and the user's speakers add time outside this measurement.

## Predictions to try to disprove

1. A clean build with pinned original dialogue, the shared direct matcher and an allowlist will decline the train question, answer a real topic and reject a test caption even if embedded in another release file. Any unrelated quotation, stale file or positive test marker in the output refutes this.
2. A new movie or subtitle selection, seek, replay, microphone cancellation or disabled permission must invalidate previous answers including queued speech. Try callbacks after cancellation, repeated jumps and new cuts. Out-of-bounds timing or reported drift must disable dialogue without stopping playback. A later quote, an old callback rendering or stopping the film on drift refutes it. Same-duration retimings cannot be verified from timestamps alone.
3. Using object URLs and device-only speech, with no upload path, should leave zero outgoing requests after local selection. Count all HTTP methods, bodies, sockets and navigations in desktop and mobile Chromium. An outgoing request, even an empty beacon, fails.
4. Serving just the credited original until human sign-off should put every old mix and agent draft out of reach on the active domain. Test each old media path, including direct links. Check accessible controls at small widths, keyboard operation and automated accessibility violations. An accessible old mix, missing credit or inaccessible control fails.
5. Use strict type checks on new release logic, reachable entry points and dependency inspection. A type error, unused export, broken local test or a discrepancy on production blocks the release.

### Review round 1

An independent reviewer got “Thank you” for questions about being on the train and when she missed it. Matching only “about” was too permissive. Predict that requiring a supported speech qualifier and filtering questions by punctuation will withhold these cases without breaking ordinary speaker and topic requests. Refute with an unrelated line for any of the variants or failure to find the blade.

### Browser pass

The 320px run passed all player assertions but the browser logged one 404. The credits page lacked a site icon, and the landing button’s arrow had no glyph. Supply the existing icon and a vector arrow, record the failing resource URL on future runs and retest. Any browser error still fails the smoke test.

### Retired exercises and operations

The legacy studio and command-line smoke checks assumed eleven Charade clips were available. Replace only the unavailable media inputs to unit replays, pin the recorded inputs and continue checking the stored decisions. The default running server should deny upload and return 404 for retired paths while serving byte ranges for the credited film. A 200 on any retired path, a missing historical fingerprint, or a regression on a retained holdout fails. The release test should also request the old voice-only tracks. Check the workflow with local execution of its exact production smoke command.

### Review round 2

“On the train, what did she say?” still fell through to the latest line. Require a supported question opening as well as a known qualifier. Refute with a quote for fronted train conditions or losing polite repeat requests. A silent sample for upload-error testing overflowed the child process buffer. Trim it to two seconds and require the same invalid-audio rejection. Assert all deployable artifacts agree with a locally verified release before executing the production smoke.

### Deployment review

A negative review found that unchanged player.js alone cannot identify a stale deployment and a misspelled verification switch could enter the upload path. Reject unknown arguments before any operation, require an explicit deploy switch, compare all public bytes to a clean local build, and verify the browser sees the release policy. An older module, missing header or unrecognized switch accepted by the check would disprove this. CI uses the runner's Chrome for H.264/AAC playback. Knip's one runtime-only import, /__test-reader.js, is a path fulfilled in evaluation/accessibility/scan.cjs.

## Release candidate findings

- Local browser checks passed at 320 and 1366 pixels. The train question and unsupported conditions give an explicit “I don’t know” with a replay option. A matching user subtitle containing “train” still works. Playback, late callbacks, replay, forward jumps, a wrong cut, removed captions, keyboard and axe were exercised. There were zero observed outgoing HTTP requests or sockets during the monitored local-file interval. These checks cannot establish how every browser, keyboard or operating system handles dictation.
- Twenty public file digests and five player policy headers are compared to the approved build. All 46 retired media and fixture URLs must return 404. The six private mixes were checked separately at desktop and mobile widths. [Narration evidence and limitations](PILOT.md) · [Sample measurement and permission tests](BACKEND-LOG.md) · [Removed assets](RIGHTS.md).
- Independent review found eleven failures when old tests attempted to reopen retired frames. Injected visual observers now consume inert frame slots for these cases. Replay pins historical inputs and outputs. The surviving holdout still checks the original pixels. A historical replay is not a fresh model run. Two legacy GPU notebook builders explicitly decline to package the retired material.
- Strict TypeScript covers the static player, its shared matching, caption, command and scope modules, release and rights logic, transfer policy and private pilot. The legacy research server and old evaluation scripts retain JavaScript and Python tests. This is not a repository-wide type conversion or a claim of exhaustive coverage.
- The real listener outcome remains unknown. The two private scenes test dialogue retrieval versus rewind. They do not validate visual description accuracy. A human must review each retimed or edited cue before any later release. Passing a receipt check alone cannot put audio on the public site.

The deployment before this change was `79f7095e-b6b2-4a1f-b206-5e25131aa559`. See [operator steps](../pages/README.md). Rollback re-exposes the old versions so review the risks first.

## Production cache incident

Deployment b1bdd8b9-be92-4748-8200-91955e5e0ce1 passed both viewport checks and all 20 active file digests. A separate request context needed the environment’s configured HTTPS proxy. The first direct URL sweep found 24 cached 200s among 46 checks. At the same time, a fresh query and the immutable deployment both returned 404, while the exact production MP4 URL was a Cloudflare cache hit with age 1493 seconds. Reverting to the older release would make the removed files primary assets again. The environment denied that rollback.

Prediction before the corrective release: a Pages redirect per retired file is applied before static cache lookup. Enumerate every retired file, including scripts and stills. Only an empty 302 to the local missing resource followed by 404 or a direct 404 is acceptable. A single 200, unexpected host, wrong destination, non-HTML payload or missing policy fails. Check the specific original URLs without cache-busting on production. Validate the complete inventory of old paths during the local build as well. The environment requires its configured HTTPS proxy for the separate Playwright request context.

### Cloudflare response format

On the second deployment, the first parallel fetch during edge propagation still saw two old responses. Repeating the independent sweep returned the expected bytes at all 99 URLs. The Chromium run passed but its separate retirement assertion rejected a 23-byte plain-text 302. Inspection showed the exact body “Redirecting to /retired”. The test had assumed HTML or no body. Require an empty response or precisely that plain-text message, the same-origin Location, and a 404 at the destination. Test the real response locally. No other response body or media is acceptable. This check changes no shipped file.
