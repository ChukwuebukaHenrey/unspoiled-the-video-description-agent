# Earlier submission materials

[Open the current demo and terminal captures](launch/README.md). The recording plan and production tools below document the first walkthrough.

[Recording plan](RECORDING.md) · [Sentry CLI reports](evidence/)

The **Sentry Agent Tracing Challenge** closes **Sunday, December 27, 2026 at 11:59 PM PST**, which is **Monday, December 28 at 7:59 AM UTC or 8:59 AM WAT**. It opened December 9 at 9 AM PST. Winners are scheduled for January 7, 2027. The sponsor's clock controls receipt.

I checked the [challenge and submission template](https://dev.to/challenges/sentry-2026-12-02), [contest terms](https://dev.to/page/sentry-2026-12-02-contest-rules) and [general rules](https://dev.to/page/official-hackathon-rules) directly on December 20, 2026. Read the current rules before entering.

The optional packaging scripts `package.py` and `link-draft.py` read a local `submission/DEV.md`. Drafts stay outside the public repository. The demo and test suite run without them.

## Before publication

- [ ] **Entrant confirmation.** Each human entrant needs to be at least 18, legally able to contract, have an eligible active DEV account in good standing, internet and email access, and meet residency, sanctions, employer and sponsor-affiliation restrictions. Confirm rights to the work, licensed material and permission to grant the stated promotional rights. Check the [AI assistance guidelines](https://dev.to/guidelines-for-ai-assisted-articles-on-dev) and select an accurate editor disclosure.
- [ ] **Start date.** The rules require development to have begun within the entry period. The earliest visible commit, `52c121c`, dates to December 18, 2026 at 07:00:30 UTC. The entrant must confirm the work's actual start and originality. Credit substantial prior work.
- [ ] **One entry.** Confirm nobody has already entered. If entering as a team, choose one publisher and list the DEV handles of all human members (maximum four) in the article. Only the first submission counts. Each person can be part of one entry.
- [ ] **Demo.** Replace `REPLACE_DEMO_URL` with the judge-accessible captioned video or a working link showing the agent. A login-gated app needs test instructions or suitable test access. Never include personal credentials. A private workspace preview cannot stand in for the public demo. Verify the final footage matches the post, including narration edits and film credits.
- [ ] **Sentry screenshots.** Embed images *inside the article*, retain the alt text and replace `REPLACE_01_URL` through `REPLACE_04_URL` and `REPLACE_06_URL` using their matching filenames. The attached PNGs reproduce the actual hosted Sentry CLI trees and selected fields. They are rendered trace reports. The rules expressly require screenshots from Sentry and do not settle whether CLI renders alone qualify. To remove that uncertainty, include the matching Sentry web screenshots as well. Open the trace IDs below in the Unspoiled project, expand **AI Spans** or the waterfall, and capture 01's failed child, 02's lookup and 03's token usage. Crop out personal details and unrelated projects. Private trace URLs alone won't let judges see these.
- [ ] **Publish only with approval.** Open the official template, copy the article in English, keep the `devchallenge` and required `sentrychallenge` tags, check that no `REPLACE_` markers remain and preview the formatting. When using DEV's rich editor, enter title and tags separately. The file's `published: false` keeps it a draft. Check the video, captions and images when signed out. After authorized publication, verify the live post and [tag listing](https://dev.to/t/sentrychallenge).

No public repository is required. The three judging criteria are meaningful use of Sentry Agent Tracing, clarity in explaining the traces, and originality and creativity. Positive DEV reactions break ties. Three winners receive $1,000 each, DEV++ membership and a winner badge. The template's optional **Bonus** invites a finding about Conversations, broken tools or wasted tokens. The challenge lists no separate bonus prize.

## Evidence attached

The voice checks are for the companion at commit `cb28b50`. Keep any later movie processing benchmarks separate. Each trace was retrieved directly from hosted Sentry using the official CLI on December 20. The identifiers let a project member find the original. The questions and replies come from the local harness, outside the trace fields.

| Report and accessible span tree | Hosted trace ID | Verified result |
| --- | --- | --- |
| [01 Failure](evidence/01-timeout.png) · [Text](evidence/01-timeout.txt) | `c6b80d0e1b04417ca46a9d9c4989e7ab` | Agent OK, answer unknown. Qwen failed at 60,292.90 ms, consistent with the 60 s timeout. No usage returned. |
| [02 Lookup](evidence/02-lookup.png) · [Text](evidence/02-lookup.txt) | `5e8b28a6f03349b28756e98aec261ebf` | Same question and playhead. Search answered from dialogue in a 4.24 ms agent span. HTTP round trip 98 ms. |
| [03 Paraphrase](evidence/03-paraphrase.png) · [Text](evidence/03-paraphrase.txt) | `6b2a674109ea495b90c126117f9aaef8` | Evidence selection called Qwen. 256 input + 11 output tokens. Agent span 33.31 s. |
| [04 Avoidable call](evidence/04-tokens.png) · [Text](evidence/04-tokens.txt) | `fbfbd4988cde44f08b0fd4b1d9d8c5ce` | Earlier successful travel question used 252 input + 11 output tokens. The model took 26.78 s. |
| [05 Spoken follow-up](evidence/05-follow-up.png) · [Text](evidence/05-follow-up.txt) | `22b3b56b282540d7a0fc002e80e7be25` | Synthetic “Why?” with speech transcription and synthesis. 5.62 s agent span. The full trace including playback spans 10.46 s. |
| [06 Progressive](evidence/06-progressive.png) · [Text](evidence/06-progressive.txt) | `70621bad46c64d0b85781b63856080d7` | The separate shot-aware browser trial generated “A person takes a bowl.” The 4B model used 515 input and 19 output tokens in 129.99 seconds. |

See the [request set](../evaluation/voice/requests.mjs), [evidence probes](../evaluation/voice/grounding.mjs) and [verification report](../evaluation/voice/COMPANION.md). The 27 requests are regressions, including correct refusals. Physical Windows and Android devices, native assistive technology and sessions with blind listeners remain separate checks. The numbers in the article are individual CPU samples, with different background loads. The 4.24 ms value excludes speech and playback.

## Regenerate the reports privately

With the Sentry CLI already authenticated to the project, set `SENTRY_ORG` to the organization slug. From the repository root run the following. Rendering needs Pillow and the DejaVu Sans fonts on Linux.

```sh
sh submission/fetch.sh
python3 submission/render.py
```

The fetch is read-only. Raw files remain in ignored `submission/.local/`. Keep that directory private. The renderer validates trace IDs, span IDs, tool and model names, outcome values and token totals. It preserves the CLI span tree and separately labels selected JSON fields with two-decimal durations. Share only the rendered evidence and approved article or demo. No publication, uploads or account changes are performed by these scripts.
