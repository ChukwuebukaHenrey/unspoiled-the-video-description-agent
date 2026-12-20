# Private GPU walkthrough

`Unspoiled-GPU-walkthrough.mp4` keeps the first twelve chapters of the [earlier walkthrough](../../delivery/demo/README.md) through 01:52.708. The new 57.083 seconds compare an initial miss and a later recovery on two fresh private Kaggle T4 runs. The preceding CPU walkthrough stays intact. [English captions](walkthrough.vtt) accompany the 2m49.79s edition. No video or article has been published.

| Start | Chapter |
| --- | --- |
| 01:52.708 | The same five-second input ran from scratch. The notebook took 366.658 seconds, including 233.717 seconds for setup and shutdown. Local import and voice rendering are separate. |
| 02:01.250 | [Sentry's scene observer trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/35c356dc2ca745c4a0d9e5c77dace1e8/) shows two Qwen3-VL 4B calls, 107.39 and 1.62 seconds. Both used 378 input tokens. They returned 58 and 57 tokens. The chart reads the hosted record verified in the [audit](../hosted.json). These calls cover two different shots. Their durations cannot establish the cause of the difference. |
| 02:08.083 | The first suggestion had no safe gap. The second fit with an automatic pause. |
| 02:10.833 | The full 8.333-second adaptive audition plays at unity gain with its original narration, timing and soundtrack. The test path takes only unedited proposals. None are approved for export. |
| 02:19.167 | The actual primary draft says “raises object.” The reviewer changed that to “holds black object.” The spoken description loses the lift. Both lines are from the saved agent output. Sentry receives timing and decision fields. The text stays in the private project. |
| 02:24.458 | On a fresh rerun, one model tags the action as lifting. The other sees an extension. The item fields say “telephone” and “telephone receiver.” Both descriptions independently name the receiver. The agent rechecks three frames. Both readings now confirm the lift in the [review trace](https://chukwuebuka-henry.sentry.io/explore/traces/trace/3d10cb9939bc4325949460e82a928fa7/). |
| 02:32.917 | The full 8.458-second [new audition](https://chukwuebuka-henry.sentry.io/explore/traces/trace/668a774336d84ee496c602f06d4b21ac/) uses the identical normalized movie. At 02:38.042 the unedited narration says “The bald figure lifts and holds out the telephone receiver.” |
| 02:41.375 | A separate film still exposes a factual error. The agent described a cage in [the new scene](../HOLDOUT.md), where the bird was tangled in plastic rings. An editor must approve each line before export. The film credit, license and adaptation notice remain visible. |

The source is *Elephants Dream* © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org, [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/). The excerpt is trimmed and resized with added pauses, captions and synthetic audio description. Kokoro Michael reads the guide. Kokoro Heart reads the agent text.

## Verification

The file contains 4,075 full-HD frames at 24 fps. All 2,705 retained video packets matched their earlier hashes in order. The first twelve chapters retained their audio and the GPU auditions correlated at 0.99994 and 0.99978 with their respective sources. The full recording measured −24.1 LUFS integrated and −4.9 dBTP. All 56 timed captions match the optional English track. The picture also includes open captions. I checked the new cards, the final movie frame during narration and the sound of the entire new chapter. Both private telephone project keys were absent from the movie and captions.

SHA-256 `988b4c9a8b3ff77f1571245dd691bcfcdfc2bc761fe936e890d6ff832fc28513`.

## Reproduce locally

Use the original private recording workspace with the [demo dependencies](../../delivery/demo/README.md), saved twelve chapter files, font weights and the saved GPU short and structured reruns. Run these commands from the repo root. They require no online services and write a new edition to the parent directory.

```sh
PYTHONPATH=.deps OPENBLAS_NUM_THREADS=1 python -B evaluation/next/demo/speak.py
node evaluation/next/demo/cards.cjs
python -B evaluation/next/demo/compose.py
PYTHONPATH=.deps OPENBLAS_NUM_THREADS=1 python -B evaluation/next/demo/verify.py
```
