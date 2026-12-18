# Unseen visual pairs · Tears of Steel

All twelve stills are from [*Tears of Steel*](https://www.tearsofsteel.org/) (2012), © Blender Foundation, produced by the Blender Institute. Used under [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). The end credits at 703 seconds and the file's license tag identify the license. The frames were extracted, resized proportionally, padded vertically and encoded as JPEGs at 320 × 180. Preserve this attribution when reusing the frames.

## Reproduce

The [Internet Archive MP4](https://archive.org/download/tears_of_steel_720p/tears_of_steel_720p.mp4) is 862 × 360 at 24 fps. Its SHA-256 is `9a2008b049bed63030d01c966c71b43b26e7902f672c0388075bc6f4ac27b9fc`. Run `python extract.py /path/to/movie.mp4 /path/to/new-folder` with Python 3.11+ and FFmpeg. FFmpeg 7.1.5 produced the originals. Encoder versions may yield different bytes. Run `sha256sum -c frozen.sha256` in this folder to verify the saved test set.

## Protocol

The prior evaluation used *Charade* and *The Great Train Robbery*. This set adds a third film. The curator reviewed the clips, their adjacent half-second samples and the final stills independently before inference. This is one agent's visual annotation, pending independent human validation. Each pair comprises a visible action and its reversal or an unsupported alternative. A seeded shuffle (Python random.Random, 817554) mixes the eight drafts. Inputs have no reference decisions. Supply only each draft, its timing and its three frames in order. Keep the key, rationale and other drafts out of the model context. Score each draft against `labels.json` only after inference. Also report the number of pairs with both decisions correct.

### Reference observations for scoring

All times are seconds from the start of the specified file. The reference covers only the sampled interval, even when a later shot contains the opposite action.

| Scene | Start, middle, end | Surrounding footage checked | Basis of decision |
|---|---|---|---|
| A | 120, 121.25, 122.5 | 119–128.5 | The older man's head starts on a cushion. His shoulders rise and his torso ends upright. |
| B | 146.5, 147.75, 149 | 142–151.5 | The carton starts below the man's chin and his hand raises it until the straw reaches his mouth. He puts it down after the sampled interval. |
| C | 217, 218.75, 220.5 | 211–220.5 | The man's arms begin above his head, pass through shoulder height and end at his sides. The upward motion occurred earlier. |
| D | 271, 273, 275 | 266–275.5 | The young man advances on the path beside the rail. His hands stay down and he never climbs over it. |

## Limits

The two-second speech duration and five-second gap are controlled inputs identical across all drafts. They do not measure speech, real silence or clip length. The scenes contain no identity tests. This deliberately small visual challenge has four independent windows and eight correlated decisions. It cannot establish safety for entire films, ambiguous cuts, audio synchronization or accessibility for listeners. Once results have informed design changes, treat these cases as regressions and reserve new scenes for future blind tests.
