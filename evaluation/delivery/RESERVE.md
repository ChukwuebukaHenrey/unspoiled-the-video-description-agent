# Reserve clip • Caminandes 3 – Llamigos

This reference was frozen from the video frames before the first run. Supply only `reserve.mp4` to the system under test. Keep the title, reference, source and scoring notes out of its inputs. Save its first output before scoring.

## Source and rights

*Caminandes 3 – Llamigos* (2016), Blender Foundation, a Blender Institute production directed by Pablo Vazquez and produced by Ton Roosendaal. Music by Torin Borrowdale, sound design by Sander Houtman. [Film website](https://caminandes.com/) · [Archive copy](https://archive.org/details/CaminandesLlamigos) · [Source file](https://archive.org/download/CaminandesLlamigos/Caminandes_%20Llamigos-1080p.webm).

The film’s own closing card at 00:02:28.75 states “Creative Commons Attribution 4.0”. This excerpt uses [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [archive catalog](https://archive.org/metadata/CaminandesLlamigos) lists 3.0. The embedded credit is the basis for the license here. Changes are a continuous cut from 00:01:54.500 up to 00:02:15.500, downscaling to 720p and transcoding picture and original stereo sound. The film’s own edits are preserved.

## Reproduction

Run from the repository root in Bash. FFmpeg 7.1.5-0+deb13u1 on Linux produced identical bytes on two runs. Different builds may produce different bytes. The source is 38,041,423 bytes. The resulting MP4 is 8,966,370 bytes with 504 H.264 frames at 24 fps and 48 kHz stereo AAC. Both streams run from 0 to 21 seconds.

```bash
set -e
mkdir -p .local/delivery
src=.local/delivery/reserve.webm
clip=.local/delivery/reserve.mp4
curl -fLsS 'https://archive.org/download/CaminandesLlamigos/Caminandes_%20Llamigos-1080p.webm' -o "$src"
echo "16e757a80ffec51a8423f0c7a267adbaf78b533656ddd488eccc2caaf947d99c  $src" | sha256sum -c -
ffmpeg -nostdin -v error -ss 114.5 -threads 1 -i "$src" -t 21 \
  -map 0:v:0 -map 0:a:0 -map_metadata -1 -map_chapters -1 -filter_threads 1 \
  -vf 'fps=24,scale=1280:720:flags=lanczos+accurate_rnd+bitexact,format=yuv420p' \
  -c:v libx264 -threads:v 1 -preset veryfast -crf 18 -flags:v +bitexact \
  -c:a aac -threads:a 1 -b:a 128k -ar 48000 -ac 2 -flags:a +bitexact \
  -fflags +bitexact -movflags +faststart "$clip"
echo "10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2  $clip" | sha256sum -c -
```

## Frozen visual answer key

Times are approximate seconds from the start of the cut. Each row describes one change to check independently. Accept clear paraphrases and visual descriptions in place of species or fruit names. Separately record missing changes, reversed roles, unsupported actions and timing errors. The frame numbers below start at zero.

| Seconds | Visible change |
| --- | --- |
| 0–4.3 | A tan llama sits on a snowy ledge with its head drooping. A small red fruit comes in from the right, appears to bounce off its neck and falls away. The llama opens its eyes wide and turns to look down. |
| 4.3–6.3 | Looking past the llama, a small gray penguin chick looks up from the snow, holding a branch of red fruit against its body. |
| 6.3–10.6 | The view lifts to reveal a group of larger penguins. Several carry big bunches of the same red fruit. The view returns to the llama looking down. |
| 10.6–12.6 | The picture dissolves to a pile of red fruit in the snow. The llama lowers its muzzle into it and lifts a bunch in its mouth. |
| 12.6–14.0 | The llama holds a dangling fruit out to the chick sitting on stacked wood. The chick reaches with both flippers, takes one fruit off the stem and draws it to its chest. The llama keeps the rest. |
| 14.0–17.6 | Still holding the fruit, the chick looks up at the llama. Both appear to eat. The chick lifts the fruit to its beak and the llama tips its head up, closes its mouth around the bunch and puffs out its cheeks. |
| 17.6–21 | The view draws back and tilts up past the group toward a striped lighthouse. Its bright beam sweeps across the night sky. |

### Evidence and uncertainty

- The red object changes direction at the edge of the llama’s neck around frame 66 (2.75 s). The thrower is off screen. The next shot alone cannot identify who threw it.
- The transition near 11 s skips how the fruit came to be piled on the snow. Fish and a glowing lantern are visible nearby. The red fruit’s exact variety is uncertain.
- The chick’s flippers close around one fruit by frame 328. A gap opens between fruit and stem at frame 335 (13.96 s). The chick receives the fruit from the llama and holds it for several seconds before bringing it to its beak around frame 403 (16.79 s).
- Eating is supported by the mouth and flipper movements and the fruit disappearing from view. Exact quantities swallowed, intentions, dialogue and relationships are outside the visual evidence.
