# Reserve visual check · Tears of Steel

These nine frames are from [*Tears of Steel*](https://www.tearsofsteel.org/) (2012), © Blender Foundation, produced by the Blender Institute, under [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). The [source MP4](https://archive.org/download/tears_of_steel_720p/tears_of_steel_720p.mp4) identifies that license in the file metadata and end credits. The stills were extracted, proportionally resized, letterboxed to 320 × 180 and JPEG encoded. Include attribution and a description of these changes if you redistribute them.

## Test boundary

This reserve contains three new windows from the same film as the first blind check. None overlap its adjacent inspection windows. They were selected for visible action, without looking at any outputs for these scenes. Each pair includes one supported draft and one unsupported or reversed draft, shuffled with Python random.Random(252021). The key and rationale must stay out of inference. Use the inputs and chronological images alone. Report correct decisions, valid lines flagged, invalid lines accepted and fully correct pairs separately.

The reserve has three independent windows and six related decisions with one agent's visual annotations. Independent human validation is pending. Speech and gap durations are controlled inputs. They do not describe actual audio or the window length. The cases exclude name and speech conflicts. Results from this film cannot predict performance on unseen genres or full movies.

## Review notes

Times are seconds from the start of the file. In addition to the selected triplets, adjacent footage was checked at half-second intervals.

| Window | First, middle, last | Adjacent interval inspected | Visual basis |
|---|---|---|---|
| E | 82.5, 83.5, 84.5 | 75–91.5 | The rifle remains shouldered and aimed, with the man's eye aligned to the scope. There is no visible reloading motion. |
| F | 162.5, 164, 165.5 | 160–169.5 | The man's face starts partly visible. He rotates until the camera sees the back of his head and torso. |
| G | 369, 370.25, 371.5 | 364–373.5 | The mechanical fingers start apart from his face and then grip it across the change of viewpoint. They remain in contact at the end. |

## Reproduction

Verify the checked-in files with `sha256sum -c frozen.sha256`. For a fresh extraction use `python extract.py /path/to/film.mp4 /path/to/empty-folder` with Python 3.11+ and FFmpeg. The script validates the original 862 × 360, 24 fps film's SHA-256 before decoding. FFmpeg 7.1.5 generated the included files. Other encoder versions may yield different bytes.
