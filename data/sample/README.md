# By the fire

*Sintel* (2010), © Blender Foundation, [source](https://archive.org/details/Sintel), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Original filename sintel-2048-stereo.mp4. No endorsement is implied.

The edited excerpt covers 01:46–02:26. All encodes have been trimmed and resized, with adjusted loudness. The described versions add four edited English audio descriptions using Kokoro. Each M4A contains the complete soundtrack. Each VTT contains only the added descriptions. See the [evaluation](../../evaluation/transfer/REPORT.md) for the original timing checks and limitations.

| Voice | Film | Audio | Timed descriptions |
| --- | --- | --- | --- |
| Heart | described.mp4 | narrated.m4a | descriptions.vtt |
| Michael | michael.mp4 | michael.m4a | michael.vtt |

The second track uses the same cue starts. Each end time comes from that voice's measured WAV. The builder checks each line against its pause and the detected dialogue. Run `PYTHONPATH=.deps python -B evaluation/transfer/audio.py michael` or substitute `heart` to check the encoded tracks.
