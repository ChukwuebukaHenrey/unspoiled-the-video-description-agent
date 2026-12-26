# What can the agent tell you at this second?

At 22 seconds the man hands her a bowl. At 12 seconds he’s still crouching. Rewind and ask the same question again. The trace needs to remember which playback session this is, while the answer must forget what happened later.

![Three linked traces for “What just happened?” at 22, 12 and 22 seconds. The bowl handoff disappears when the viewer rewinds, then returns on replay.](results/rewind.png)

*The chart pairs local test replies with three Sentry trace IDs. The hosted traces share a conversation ID. The benchmark assigned an opaque ID per scenario. The full player uses a separate pseudonymous playback ID. The text comes from the local test harness. No conversation ID or memory credential appears in the public exports.*

[Open the player at 22 seconds](https://unspoiled-1sg.pages.dev/watch?at=22) · [Read every turn](results/turns.csv) · [Check the totals](results/summary.json) · [View five original dashboard captures](../../submission/launch/evidence/)

## What improved on December 26

| Scenario | Before | First fix | Last run |
| --- | ---: | ---: | ---: |
| Direct questions | 6/6 | 6/6 | 6/6 |
| Alternate phrasing | 4/8 | 7/8 | 8/8 |
| Unsupported or ambiguous requests | 4/6 | 5/6 | 6/6 |
| Rewinds, boundaries and spoilers | 5/6 | 5/6 | 6/6 |
| Controlled failures and disconnects | 4/6 | 6/6 | 6/6 |
| Local subtitles and permission | 2/4 | 4/4 | 4/4 |
| **Total** | **25/36** | **33/36** | **36/36** |

The original handoff guard already worked. At 21.036 seconds the agent withheld the handoff. At 21.037 seconds the receipt cue finished and the answer became eligible. The original temporal miss was a safe but unhelpful “unknown” where an explicit refusal was expected.

The first fix passed all 28 development scenarios. **Five of eight independently written questions passed both before and after that fix.** Once we examined those three misses, we improved place-name matching, questions about a character’s belongings and requests for a later event. The next run passed 36/36.

A separate [six-question check](fresh.json) first scored **4/6**. Two misses concerned the same butterfly event at seven and 10.5 seconds. The agent could neither recognize “goes by” as a passing event nor match “red thing” to the red object. After the correction, the agent withheld the later action at seven seconds and reported the fall at 10.5 seconds. The six cases then passed together with a fresh replay of the 36. These are now regression tests. No unseen-film accuracy estimate follows from them.

## What the trace caught

![Controlled malformed response. Before validation the model, both tools and agent reported ok. After validation each reports error and the outcome is unavailable.](results/failure.png)

The chart above uses the [Sentry CLI fields](results/traces.json). The [hosted status counts](results/hosted-status.json) come from a separate Sentry API query. A valid UNKNOWN decision means there is no supporting evidence. A broken selection means the system failed. Previously, either one could produce the same answer. The model response now has to contain a single allowed choice. Invalid output marks the model, both dependent tools and the agent as failed. A spoiler refusal remains healthy.

| Example | What the trace shows |
| --- | --- |
| F4 · [Before](https://chukwuebuka-henry.sentry.io/explore/traces/trace/8bc3417eb5764da29780baa7a96502fd/) and [after](https://chukwuebuka-henry.sentry.io/explore/traces/trace/7162827f6e2f4e7b9673cad1bf54215b/) | Injected malformed JSON changes from an apparently healthy unknown to an explicit service failure. |
| D5 · [Telephone](https://chukwuebuka-henry.sentry.io/explore/traces/trace/07d852c3731f43da87e9606798c63e6d/) | An unattributed line about answering the phone takes 1.86 ms round trip instead of 3,780 ms. No model call. |
| P4 · [Rephrased warning](https://chukwuebuka-henry.sentry.io/explore/traces/trace/80b57ffdfada4cd28925c8ca9aa0d562/) | A real Qwen call uses 256 input and 11 output tokens. Queue wait is 0.28 ms and model time is 6.53 s. |
| T6 · [Safe refusal](https://chukwuebuka-henry.sentry.io/explore/traces/trace/593adc310ee8482f97b2631407f43f09/) | The viewer asked about an action beyond the current evidence. The agent reported spoiler with a healthy status. |

Hosted links require project access and depend on retention. The public [eight trace extracts](results/traces.json) were filtered with [trace.jq](trace.jq). Sentry records timings, categories and reported token counts. Questions and replies in the CSV came from the local fixtures and harness. The original [minute-long timeout](../../README.md#the-missing-minute) predates this benchmark. F4 is a separate controlled failure.

## How to read the numbers

The CSV labels are chronological. **before**, **after**, **final** and **release** are four passes of the same 36 scenarios, each with 39 turns because two scenarios have multiple steps. **fresh** and **retest** each add six turns. All 168 measured trace IDs were retrieved from hosted Sentry and matched to local span counts. The first six extra questions ran on the **final** build. The last two runs, **release** and **retest**, used identical source.

Compared with [the baseline](https://github.com/ChukwuebukaHenrey/unspoiled-the-video-description-agent/commit/cd2eb5c4b31584c243aa21328a81eb14d7f8d735), [the tested changes](https://github.com/ChukwuebukaHenrey/unspoiled-the-video-description-agent/commit/731743b13f63166df176ee526e5befcf40e63e1c) reduced real calls from six to four and model-reported tokens from 1,313 to 852. Median round trip across the 33 non-injected turns was 3.89 ms before and 3.91 ms after. The four remaining live calls took 4–7 seconds each. Local inference had no per-token API charge. Hardware and electricity cost were not measured.

Each build ran once on a shared CPU with typed requests, speech off, a fixed seed and temperature zero. The first candidate overlapped other tests. The benchmark uses three short clips, including the edited fireside mix, and synthetic captions. It measures neither full-film performance nor the time until a listener hears a reply. Separate checks passed 553 automated tests, 52 typed Chromium requests and ten live grounding checks. One supplemental trace was incomplete at shutdown. All ten were repeated with an explicit SDK flush. Those extra checks are excluded from the 168.

## Check the evidence without an account

Run `python3 evaluation/sentry-voice/check-results.py` from the repository root. It checks the frozen manifest hashes and recomputes scores, tokens and median timings from the published turn records. It also compares selected CLI spans to the hosted status counts. It does not contact Sentry. The recorded HEAD is the baseline because the candidate code was tested before committing. The source hash distinguishes builds. Local log offsets were removed from the published summary.

## Run your own checks

Run from the project root with Node 24, the repo dependencies, the three bundled tracks and the local Qwen3-VL-4B-Instruct-Q4_K_M service on 127.0.0.1:18821. A run name must be unused. The harness starts a loopback server using the real voice HTTP handler. By default the SDK uses the repo’s local transport. For an authorized hosted run with the project DSN in the ignored .env.sentry file, use the commands below. The verification script needs the authenticated Sentry CLI and queries the Unspoiled project. Allow time for indexing before verifying.

```sh
node --use-system-ca --env-file=.env.sentry evaluation/sentry-voice/run.mjs myrun
node --use-system-ca --env-file=.env.sentry evaluation/sentry-voice/fresh-run.mjs myextra
node evaluation/sentry-voice/verify.mjs myrun
node evaluation/sentry-voice/verify.mjs myextra
python3 evaluation/sentry-voice/summarize.py myrun myextra
```

The two small runners are frozen as executed to preserve the SHA-256 hashes. Each hash covers its manifests and runner. Source hashes additionally cover the tracked JS modules, public scripts, fixture tracks and lockfile selected in the runner at measurement time. Results stay in .local/sentry-voice. Run the summary on the machine holding the matching SDK logs. The hosted check retrieves trace IDs and span counts. The summarizer joins those counts to local SDK spans, validates timing and statuses for the release runs and checks for fixture content in the telemetry.

Each case passes only if every step meets its required outcome, wording and exclusion checks. A scenario with multiple turns counts once. Unspecified fixtures default to By the fire at 22 seconds, except L cases which use synthetic device subtitles. F cases exercise the P4 model path with controlled timeout, HTTP 503, truncation, malformed JSON, invalid selection and client disconnection. These simulations have no model token cost and are excluded from live-call and latency metrics. Each run begins with one unscored direct warm-up. No automatic retries. The original 36 and separate 6 should now be treated as regression fixtures. Use new independently labeled scenes for generalization claims.
