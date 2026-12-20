# Reviewed player dialogue

The voice player can quote complete character lines from the licensed samples. These selected excerpts were transcribed and checked against the audio. They are independent of the narration cues. A viewer can separately opt into sharing recent completed lines from a local SRT or VTT file. Those lines have no verified speaker labels.

| Player mix | Reviewed lines | Attribution |
| --- | ---: | --- |
| [By the fire](../modes/adaptive-heart.mp4) | 10 | Two distinct voices. Use only the generic speaker references already available in the scene. |
| [The telephone](../agent/telephone.mp4) | 3 | Two voices. The clip does not establish which voice belongs to which figure reliably, so the lines are unattributed. |
| [In the meadow](../agent/meadow.mp4) | 0 | Music, effects and added narration. No verified character speech. |

Times are measured in seconds on the final MP4 timeline, including holds for descriptions. Each end is a conservative point for releasing the words. The first answer from the woman in *By the fire* is withheld through 21.97 seconds and available at 21.98. A later reveal remains withheld through 41.49. Seeking backward filters the evidence again. In *The telephone*, the last excerpt starts after the name spoken in direct address. Punctuation and stutters have been lightly edited for playback.

## Recheck the source

Run the following from the repository root. The test compares each file's SHA-256 digest with its reviewed version, checks for narration overlap, and exercises cutoff boundaries, speaker selection and rewinds.

```sh
node voice-dialogue.test.mjs
```

For an audio spot check, listen to the requested line, then separately listen immediately after its cutoff to check that no word is cut off. These commands require a working audio output.

```sh
ffplay -nodisp -autoexit -ss 21.20 -t 0.78 data/sample/modes/adaptive-heart.mp4
ffplay -nodisp -autoexit -ss 21.98 -t 0.60 data/sample/modes/adaptive-heart.mp4
```

The first pass used the [local Faster Whisper base.en installation](../../../evaluation/voice/asr.md) on 16 kHz mono audio with word timestamps. The candidate transcript confused the narrator with the actors, missed lines under the ringing telephone and misheard “bowl” as “ball”. Each excerpt was checked by listening to the final mix, comparing the corresponding VTT, and replaying the isolated interval. New media needs another timing and speaker review before reusing a track.

## Credits

* [Sintel](https://archive.org/details/Sintel), © Blender Foundation 2010, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
* [Elephants Dream](https://archive.org/details/ElephantsDream), © Blender Foundation and Netherlands Media Art Institute 2006, [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/).
* [Big Buck Bunny](https://archive.org/details/BigBuckBunny), © Blender Foundation 2008, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
