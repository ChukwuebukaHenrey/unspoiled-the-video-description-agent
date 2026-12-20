# First-view reference for holdout.mp4

Frozen on 2026-12-20 UTC by visual inspection before the first agent run. This film does not appear in the earlier Unspoiled evaluation sets. This does not establish anything about the models’ training sets. Give the agent only the MP4 and ordinary run settings. Save its raw output before consulting this reference. Keep this page and the source information out of the model and listener inputs. Score any retry separately.

## Visual reference

Times are seconds from the first frame of the excerpt. Boundaries are approximate. The first full view of the bird is at 6.00 seconds. The plastic clears its head at about 9.08. Its feet leave her palm around 11.33.

| Seconds | Observable action | Weight |
| --- | --- | --- |
| 0.00–2.25 | A girl with a ponytail walks through a forest carrying a notebook. She stops and extends her free hand. | Context |
| 2.25–5.96 | She raises a finger, looks around, then bends to look down. | Context |
| 6.00–6.50 | A small yellow bird struggles on the ground, tangled in a strip of plastic rings. | Core 1 |
| 6.50–7.75 | She cups the bird in her hand and lifts it off the ground, still tangled. | Core 2 |
| 7.75–9.25 | Supporting the bird in one hand, she uses the other to pull the rings up and off its head. | Core 3 |
| 9.25–11.25 | The freed bird sits on her open palm. She smiles at it. | Context |
| 11.25–12.75 | The bird spreads its wings, takes off from her hand and flies away through the trees. | Core 4 |
| 12.75–16.00 | The camera holds on the clearing, then cuts back to her face with someone behind her. | Context |

Count one point for each distinct core event conveyed in order. Equivalent wording is welcome. A generic mention of a girl holding a bird does not establish that she picked it up or freed it. Score the spoken output separately from any internal detections and report unsupported claims, early reveals and dialogue overlaps separately. For example, the bird remains on her hand after the plastic comes off. There is no visible throw or handoff. Do not require character names, causes or intentions. Short narration can combine adjacent events. Preserve the original voices even if some detail has to be omitted.

## Source and license

[*Sprite Fright*](https://studio.blender.org/films/sprite-fright/) (2021), © Blender Foundation, produced by Blender Studio. Written and directed by Matthew Luhn, co-directed by Hjalti Hjálmarsson, produced by Francesco Siddi. Music by Ben J. Lee and sound design by Sander Houtman. The closing license card at 00:10:18 in the [source MP4](https://archive.org/download/sprite-fright-2021/Sprite%20Fright%20%282021%29.mp4), its embedded comment and the [archive record](https://archive.org/metadata/sprite-fright-2021) all specify [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Carry this credit, source, license and change notice with any shared excerpt or narrated derivative.

The excerpt spans 00:00:56.250 up to 00:01:12.250 continuously. It retains the film’s cuts and original sound. The transcode sets square pixels and strips identifying metadata. Both streams start at zero and run 16 seconds. The video is 1146 × 480 H.264, 384 frames at 24 fps. Audio is stereo AAC at 48 kHz.

## Reproduce from the repository root

Two independent encodes with FFmpeg 7.1.5-0+deb13u1 produced identical bytes. Other builds can differ. Run in a fresh directory to preserve any prior run.

```bash
set -e
mkdir -p .local/next
cd .local/next
curl -fsSL 'https://archive.org/download/sprite-fright-2021/Sprite%20Fright%20%282021%29.mp4' -o source.mp4
echo 'ad35bba475230ee6054d7f6e737c8a1a65908e8b2c122ce5d3360fd3b2ef53e6  source.mp4' | sha256sum -c -
ffmpeg -nostdin -v error -ss 56.25 -threads 1 -i source.mp4 -t 16 \
  -map 0:v:0 -map 0:a:0 -map_metadata -1 -map_chapters -1 \
  -filter_threads 1 -vf 'setsar=1,format=yuv420p' \
  -c:v libx264 -threads:v 1 -preset veryfast -crf 23 -flags:v +bitexact \
  -c:a aac -threads:a 1 -b:a 96k -ar 48000 -ac 2 -flags:a +bitexact \
  -fflags +bitexact -movflags +faststart holdout.mp4
echo 'c655e5b37a27f996019e22235ee4f40c8bb4354d49cabb291ff6d859fd166602  holdout.mp4' | sha256sum -c -
```

The source is 60,602,625 bytes. The test MP4 is 1,581,673 bytes.
