# Unspoiled and the Sentry Agent Tracing Challenge

Checked December 20, 2026 against the [DEV challenge, template and FAQ](https://dev.to/challenges/sentry-2026-12-02), [contest announcement](https://dev.to/page/sentry-2026-12-02-contest-rules) and [general rules](https://dev.to/page/official-hackathon-rules) updated December 16. The general rules govern any conflict.

**Status on December 20, 2026 — local draft only.** The entry window is open. The [2m49.79s video notes](../next/demo/README.md), [draft article](SUBMISSION.md) and [third GPU pass](../next/structured.json) are ready for review. The demo needs a judge-accessible URL, the post needs hosted images and participants must complete the eligibility checks before publication. No submission was made.

| Milestone | Pacific time | West Africa time |
| --- | --- | --- |
| Opens | December 9, 2026 at 9:00 AM PST | December 9 at 6:00 PM WAT |
| Closes | December 27, 2026 at 11:59 PM PST | December 28 at 8:59 AM WAT |
| Winners announced | January 7, 2027 | Time unspecified |

The closing time is December 28 at 07:59 UTC. The sponsor's clock controls receipt.

**Which version to show.** The video compares the first and third GPU attempts. Two later tests addressed the invented cage. The editor and listening pack contain the [fifth pass](../next/targeted.json). Its four spoken lines preserved the telephone lift and omitted the exchange and rescue. The remaining notebook claim was wrong. Keep the [results and limitations](../next/REPORT.md) with the submission materials. The 120 verified traces cover all five passes.

## Entry checklist

- [x] **Instrument an AI agent.** The [Node SDK configuration](../../pipeline.mjs) and [agent, tool and chat spans](../../story-tools.mjs) send real model calls, tool calls and token usage to Sentry with a project DSN. The challenge allows open weights and custom orchestration. It requires no paid plan, public repository or particular model provider.
- [x] **Show a failure and fix.** The [draft](SUBMISSION.md) distinguishes two causes of a missing action. The [writer diagnostic](../movement/writer-checks.json) and [original trace trees](evidence/traces.json) document the grammar fix. The [fresh GPU results](../next/structured.json) show the agent returning to the frames to resolve an ambiguous movement. The article separates token use, cache reuse, review latency and total notebook time.
- [ ] **Put traces and Sentry screenshots in the post.** Upload the four CLI captures and the clearly labeled derived summary. Replace local image paths with the URLs DEV provides. The rules specify screenshots from Sentry and leave the interface unspecified. These captures show Sentry CLI output. Acceptance of CLI screenshots alone is unconfirmed. For stronger evidence, add a screenshot of the [fresh GPU review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3d10cb9939bc4325949460e82a928fa7/) in Sentry. Expand `inspect_lift` and its two chat spans to show the model names, times and token counts. Crop account details. Private links alone leave judges unable to inspect the evidence.
- [x] **Record the agent running.** The [final walkthrough](../next/demo/README.md) contains 4,075 frames at 24 fps. Its [56 captions](../next/demo/walkthrough.vtt) match the selectable English track. The opening CPU upload and cached retry precede two unedited GPU auditions at 02:10.833 and 02:32.917. The silent second GPU pass is documented in the article.
- [ ] **Make the demo accessible to judges.** Replace the placeholder in the draft with a working URL for the captioned `Unspoiled-GPU-walkthrough.mp4`. Check video, sound, captions and credits while signed out. Use the 169.792-second edition, SHA-256 `988b4c9a8b3ff77f1571245dd691bcfcdfc2bc761fe936e890d6ff832fc28513`. A working app link is also accepted. Include test credentials or instructions if login is necessary. Keep project keys, DSNs, tokens and private footage off screen.
- [ ] **Publish one English post using the official template.** Keep `devchallenge` and the required `sentrychallenge` tag. English is required for prizes. Other languages can earn the participation badge. Check image descriptions, playback and links signed out before publication. Confirm the published post appears on [the challenge tag](https://dev.to/t/sentrychallenge) before the deadline.

Judges assess meaningful use of Sentry Agent Tracing, clarity of the trace explanation and originality. Positive DEV reactions break ties. Conversations, broken tool calls and wasted tokens are optional bonus topics. Three winning entries receive $1,000 each, DEV++ membership and a badge.

## Participant and rights checks

- [ ] Each participant must be 18+ and able to contract, have an active DEV account in good standing, email and internet access, and satisfy the residency, sanctions, employer and sponsor-affiliation restrictions in the [general rules](https://dev.to/page/official-hackathon-rules). Nigeria is outside the listed residency exclusions. Individual eligibility remains unverified.
- [ ] Each person can enter once, solo or in a team of up to four. One member publishes and lists all team members’ DEV handles. Only the first entry counts. Every member must accept the rules. Teams divide prizes themselves.
- [ ] Confirm development began during the entry period. The first visible commit `52c121c` is dated December 18, 2026. That supports the date without establishing when all work began. Confirm originality, rights and compliance with any employer policies. Credit substantial prior work. Entrants keep ownership and grant the sponsor broad, perpetual promotional rights. Review [DEV terms](https://dev.to/terms) before publication.
- [ ] AI assistance is allowed. Fact-check the draft, retain an accurate [AI disclosure](https://dev.to/guidelines-for-ai-assisted-articles-on-dev) and choose the [editor disclosure level](https://dev.to/devteam/introducing-ai-disclosure-on-dev-tools-for-nuance-clarity-and-better-feeds-34mk) that reflects the final authorship.

### Excerpt credits

Use the relevant credits in the public demo and post. Describe trimming, resizing, added pauses and synthetic narration. Avoid uncleared footage and standalone music tracks.

| Excerpt and primary source | Requested credit | License |
| --- | --- | --- |
| [Elephants Dream](https://orange.blender.org/blog/creative-commons-license-2/) | © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) |
| [Sintel](https://durian.blender.org/sharing/) | © copyright Blender Foundation \| durian.blender.org | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [Big Buck Bunny](https://peach.blender.org/about/) | © copyright 2008, Blender Foundation / www.bigbuckbunny.org | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [Caminandes 3 – Llamigos](RESERVE.md) | © 2016 Blender Foundation, [film source](https://archive.org/details/CaminandesLlamigos) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Sprite Fright](../next/HOLDOUT.md) | © 2021 Blender Foundation, produced by Blender Studio, [film source](https://studio.blender.org/films/sprite-fright/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The [Elephants Dream catalog](https://archive.org/details/ElephantsDream) lists CC BY 3.0 US. The filmmakers link CC BY 2.5 for excerpts. The *Llamigos* closing card specifies CC BY 4.0 despite a 3.0 archive listing. The credits above follow the creators.

## Verify the evidence

The walkthrough compares historical CPU work with two fresh GPU auditions of the same five seconds of film. Each row identifies the input and evidence. The middle GPU pass is included here to account for the failed attempt between those auditions.

| Video position | Evidence | What a judge can verify |
| --- | --- | --- |
| 0:00 | [Fresh upload](demo/traces.json) | Seven hosted traces, 36 spans, 14 tool calls and 11 model calls with no cached results. The action review recorded `not_confirmed` and `missing_observer`. The five-second upload produced no approved audio. |
| 0:36 | [Earlier telephone investigation](evidence/traces.json) | Three traces and 46 spans cover the missed lift, isolated writer diagnostic and grammar fix. The [movement study](../movement/REPORT.md) records the earlier 20.58-second mix. |
| 1:14 | [Later listening test](results.json) | The 15-second excerpt became a 21.71-second adaptive mix with two unedited lines. The subject changed from “person” to “bald figure” after an appearance check. The timing trace is `b2a34a59abb84905821810d728f31ae3`. |
| 1:36 | [Retry on the same five seconds](rechecks.json) | The first replay still returned two empty lines. The second replay recovered a lift and extension. The 8.58-second unedited mix starts at 1:44. The timing trace is `5e4e2bfcd5714416bd7eb132bfbbfad8`. |
| 01:52.708 | [First GPU run](../next/hosted.json) | The first two 4B visual calls in [the observer trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/35c356dc2ca745c4a0d9e5c77dace1e8/) used 378 input tokens each. They took 107.39 s and 1.62 s. The single-clip notebook took 366.66 s, excluding queueing and local audio work. |
| 02:10.833 | [First GPU action review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/7e8e23bfdae646ccad859c1c961111d9/) | Two calls compared the drafts to the film. The local records show that the review replaced “raises” with “holds.” The agent describes a black object in the 8.333 s audition. |
| Article only | [Second GPU pass](../next/repeat.json) | The [object recheck](https://chukwuebuka-henry.sentry.io/explore/traces/trace/df0dc1a82a0d4a348bb07bf0d2b96c6b/) returned conflicting action labels. The [review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/ad8151edcefd42349a69a6db4923298a/) never reached `inspect_lift`. No telephone narration was produced. |
| 02:24.458 | [Third GPU pass](../next/structured.json) | The [recheck](https://chukwuebuka-henry.sentry.io/explore/traces/trace/6f64dafa2bc44ee4b78bb356b9c6fe83/) and [action review](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3d10cb9939bc4325949460e82a928fa7/) ran on the same normalized input. The review took 17.03 s and included 11 tools, 15 model calls and 8,853 input and 174 output tokens. Inside that review, `inspect_lift` used 1,621 input and 22 output tokens over two calls in 2.83 s. |
| 02:32.917 | [Third GPU mix](https://chukwuebuka-henry.sentry.io/explore/traces/trace/668a774336d84ee496c602f06d4b21ac/) | The 8.458 s unedited audition includes the lift and extension at 02:38.042. Neither a release nor a transfer is asserted. The first shot still had no safe narration gap. |
| 02:41.375 | [Independent scene reference](../next/HOLDOUT.md) | The third pass called plastic rings a cage. It also missed the fruit exchange in [Llamigos](RESERVE.md). Human listening and testing with blind or low-vision viewers remain outstanding. |

The three clips in the third GPU batch account for 24 verified stage traces, 223 spans, 113 tool calls and 74 model calls. They used 40,160 input and 1,412 output tokens with zero cache hits. The batch took 367.234 seconds on a T4. This includes 164.676 seconds for setup and shutdown. It excludes GitHub scheduling, the Kaggle queue and local import and rendering. The timing chart comes from hosted Sentry data. The draft text, action labels and observed upward movement come from private agent records. Keep those two sources distinct.

The later telephone test is one of four clips in [the delivery evaluation](PROTOCOL.md). Its [results](results.json) cover 36 distinct hosted stage traces, 451 spans, 228 tool calls and 113 model calls. Fifteen stages were carried forward from development. The fourth clip used a fresh project. The [listening notes](LISTENING.md) and [visual reference](RESERVE.md) give context for the errors despite zero overlaps with the detected speech intervals. Keep these numbers separate from the fresh upload and grammar study.

Read-only CLI fetches on December 19 returned all 46 spans for the historical investigation. The [before](evidence/before.png), [diagnostic](evidence/diagnostic.png) and [after](evidence/after.png) images are screenshots of the CLI terminal output replayed in xterm.js, with progress, warnings and the organization footer omitted. Every displayed text row was checked against the captured output.

The [GPU review tree](evidence/gpu-review.png) shows all 27 rows returned by the Sentry CLI on December 20. The [capture script](../next/trace-picture.cjs) displays the original text in an offline browser after checking each span ID, operation and description against the hosted JSON. It excludes the table above the tree and the footer. To reproduce with authorized CLI access, run from the repository root after the structured audit.

~~~sh
mkdir -p .local/gpu-tests/screens
NO_COLOR=1 COLUMNS=132 sentry trace view chukwuebuka-henry/unspoiled/3d10cb9939bc4325949460e82a928fa7 --full --fresh --spans all > .local/gpu-tests/screens/structured.txt
node evaluation/next/trace-picture.cjs
~~~

[Selected fields](evidence/traces.json) preserve the CLI tree, IDs, duration in milliseconds and relevant attributes. [The comparison](evidence/fields.png) is a separate jq calculation. A null writer represents an absent attribute. The local diagnostic confirms the rejection. From this directory, reproduce the summary offline with `jq -C -f evidence/summary.jq evidence/traces.json`.

Project members can fetch the originals from Sentry using the signed-in CLI. Keep the full JSON private.

```sh
for id in $(jq -r '.[].traceId' evidence/traces.json) $(jq -r '.clips.telephone.traces | .recheck.trace, .review.trace, .mix.trace' ../next/structured.json)
do
  sentry trace view "$SENTRY_ORG/$SENTRY_PROJECT/$id" --full --fresh --spans all
  sentry trace view "$SENTRY_ORG/$SENTRY_PROJECT/$id" --full --fresh --json
done
```
