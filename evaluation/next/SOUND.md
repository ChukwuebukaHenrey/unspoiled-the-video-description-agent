# Keeping the soundtrack continuous

Six local Adaptive renders reused the saved agent decisions, detected speech and Kokoro takes. The first four are [development excerpts](../delivery/REPORT.md). The last two revisit the same material. The earlier deliveries and their traces are unchanged. [Film credits and licenses](../delivery/CHALLENGE.md#excerpt-credits) cover the trimmed, resized excerpts with synthetic narration, level changes and holds.

| Recording | Lines | Mid-film restarts before → after | Seconds before → after | Lowest voice correlation after |
| --- | ---: | ---: | ---: | ---: |
| Sintel, bowl | 5 | 5 → 5 | 46.625 → 46.625 | 0.995 |
| Elephants Dream, telephone | 2 | 2 → 2 | 21.708 → 21.708 | 0.997 |
| Big Buck Bunny, meadow | 5 | 1 → 0 | 23.958 → 23.833 | 0.935 |
| Llamigos, first pass | 3 | 2 → 1 | 23.917 → 23.792 | 0.857 |
| Llamigos, possession recheck | 3 | 2 → 0 | 25.250 → 23.167 | 0.806 |
| Telephone, short recheck | 1 | 1 → 0 | 8.583 → 8.458 | 0.997 |

Four mixes still hold the last picture while the voice finishes. Playing the remaining four frames first removes a brief burst of returning sound. A verified main line up to two seconds long may now finish up to 1.75 seconds into the next shot when it begins at least four frames before the cut and leaves room for dialogue and the next line. Lead-ins stay before the outcome.

The penguin line exposed a tradeoff. Correlation of the decoded mix with the isolated voice fell from 0.939 during a pause to 0.232 over full-volume music. Reducing competing sound by up to 14.9 dB with 150 ms ramps brought it to 0.806. The weakest of the three lines improved from 0.611 to 0.806. No music was generated or looped.

All 19 original lines played once and [started in shot](../movement/check_sync.py). [Decoded audio checks](../continuity/check_audio.py) found zero overlaps with 51 detected speech intervals and a minimum source correlation of 0.993. The detector can miss dialogue or flag effects. Correlation measures signal similarity and cannot establish intelligibility. The first-pass animal error remains. Human listening and fresh footage are still needed.

Run `node --test story-sound.test.mjs` for independent timing and encoded audio checks.
