# What Unspoiled can show

The public player has one film excerpt. It uses the film’s original audio and timed dialogue. No description, demonstration recording, stored voice, speech model or editor project is in the public release. A viewer can open a movie and subtitles from their own device. Selecting a file does not give us permission to collect it, publish it or make it available to anyone else.

## By the fire

* [Sintel](https://durian.blender.org/) (2010) © copyright Blender Foundation | [durian.blender.org](https://durian.blender.org/).
* [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/) applies to the film excerpt. See the [official sharing terms](https://durian.blender.org/sharing/) and the [source copy](https://archive.org/details/Sintel). We use the original stereo soundtrack as part of the film. We claim no rights to separately released songs, studio logos or other third-party material.
* We trimmed 01:46–02:26, resized the picture, adjusted loudness, encoded it for the web and transcribed selected dialogue with timings. The separate review versions add synthetic narration, mix the sound and in some cases insert pauses. Their timestamps differ. The public player uses the 40-second original cut and its own dialogue timings.
* Keep the credit, film link, licence link and changes together. The site displays them at [/credits](https://unspoiled-1sg.pages.dev/credits). A full screening would require the full credits. No endorsement is implied.

## How to check a release

Run these commands from a Git checkout with Node 24 and the project dependencies installed.

    node rights/check.mjs
    node --test rights.test.mjs
    node pages/build.mjs
    node rights/check.mjs .local/pages-out

The first command checks the repository inventory and dependencies. The build also validates the staging directory, writes credits and checks the exact output against the build inputs. The last command rechecks the rights portion in isolation. Use the full build for a release.

1. [files.json](../rights/files.json) binds each media file to a SHA-256 digest and its required layers. [sources.json](../rights/sources.json) gives the owner, source URL, licence, allowed uses, credit and changes for each layer. Example — the public MP4 requires both sintel.picture and sintel.soundtrack. The dialogue file requires sintel.subtitle. The private described versions also need script and voice terms.
2. [check.mjs](../rights/check.mjs) verifies the reviewed inventory, terms, exclusions, package locks and notices against independent digests. It checks tracked and non-ignored files for unregistered media, binaries and embedded media. Missing files, a changed cut and renamed excluded footage fail. Ignored working files and prior Git history are outside that scan. Staging is checked separately, including ignored files.
3. Public media are limited to the original clip, dialogue, project mark and share image, DM Sans with its notice and the Phosphor sprite. Pages source files and generated credits are checked by the release verifier. Files in the research inventory never gain public status just by being listed there. The separate [publication check](../pilot/gate.mjs) enforces narration policy.
4. For a new file, obtain the grant and check the exact edition, audio, dialogue, picture, voice and text. Record changes and proof, add each required layer and test a missing one. After independent review, update the appropriate digests and public list by hand. Do not refresh pins just to make a build green. Human approval of each narration line remains separate. A checksum catches changed bytes. It cannot establish ownership.

## Research and documentation only

These materials remain visible in the source repository. They are excluded from Pages. Do not describe prior experiments as listener-approved narration. Before reusing a track, preserve every applicable source credit and validate timing and outcomes against that cut.

| Source | Evidence and use |
| --- | --- |
| Elephants Dream | © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org. [Official terms](https://orange.blender.org/blog/creative-commons-license-2/) and [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/). Trimmed film, its original embedded audio, timed dialogue and review mixes. Separately distributed soundtrack recordings have different terms and are excluded. |
| Big Buck Bunny | © copyright 2008, Blender Foundation / www.bigbuckbunny.org. [Official terms](https://peach.blender.org/about/) and [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Trimmed, resized and described meadow clip. |
| Caminandes 3 – Llamigos | © 2016 Blender Foundation. A Blender Institute production directed by Pablo Vazquez, produced by Ton Roosendaal. Music by Torin Borrowdale, sound design by Sander Houtman. [The closing card](../evaluation/delivery/RESERVE.md) identifies [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), while the archive says 3.0. We follow the film credit for the trimmed, resized research excerpt with original audio and review mixes. |
| Sprite Fright | © 2021 Blender Foundation, produced by Blender Studio. Directed by Matthew Luhn, co-directed by Hjalti Hjálmarsson. Produced by Francesco Siddi. Music by Ben J. Lee, sound design by Sander Houtman. [Film](https://studio.blender.org/films/sprite-fright/) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Trimmed and re-encoded excerpt and review audio. |
| Tears of Steel | © 2012 Blender Foundation, produced by the Blender Institute. [Source and credit evidence](../evaluation/evidence/holdout/README.md), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Extracted, resized and padded stills for action tests. |
| The Great Train Robbery | Original 1903 US film directed by Edwin S. Porter, Edison Manufacturing Co. [Library of Congress](https://www.loc.gov/item/00694220/) records the original registration. The original US copyright term has expired. Extracted silent frames and a contact sheet from the [recorded source](../evaluation/accuracy/REPORT.md). This finding does not cover a later score or new restoration work. |
| Unspoiled scripts and graphics | Project contributions under [MIT](../LICENSE), including original [listener test dialogue](../pilot/scenes.mjs). The mark identifies this project only. Credits for underlying film stills, transcribed dialogue, fonts and icons still apply. Historical labels and descriptions of removed clips are project text only. |
| Typeface and icons | DM Sans © 2014 The DM Sans Project Authors, [SIL OFL 1.1](../public/home/OFL.txt). Selected [Phosphor paths](../public/home/marks.svg) © 2023 Phosphor Icons, MIT notice included in the sprite. |
| Sentry evidence | Project diagnostic data and dashboard captures document this implementation. Sentry branding belongs to Functional Software, Inc. The [icon source](https://cdn.jsdelivr.net/npm/simple-icons@v14/icons/sentry.svg) grants no trademark rights. Keep use limited to identifying the tool, subject to [brand terms](https://sentry.io/branding/). No partnership claim. |

## Removed or held back

[Excluded file list and fingerprints](../rights/excluded.json) covers 55 earlier files.

* Eleven Charade clips, four rendered examples, 33 frames, five associated gallery images and one studio screenshot lacked complete clearance for this use. We did not rely on a hosting site's public-domain label for the film, its underlying story, score, recording or master.
* The earlier Player.mp4 demonstration lacks a complete recorded grant covering its guide voice. Keep the recording out of distribution pending proof. Text-only project captions are separately listed.
* The old Pages release offered six narrated modes and six agent clips, associated audio, captions and stills. None is in the new release. Repository review fixtures stay available for checking errors. A previously visible mix is not a reviewer signature.
* Exclusion from a new checkout or deployment does not erase earlier commits, copies, external videos or old preview URLs. Check retained copies separately before wider distribution.

## Software, models and voices

The production Pages site runs static code. There are no model weights in the release. Optional processing tools and their libraries belong in the operator's own installation.

| Component | Terms and decision |
| --- | --- |
| JavaScript | Checked all 134 entries in [the main lock](../package-lock.json) and 23 in [accessibility testing](../evaluation/accessibility/package-lock.json), excluding package roots. These are entries, including overlap and platform variants. The Sentry Node SDK, @noble/hashes, canvas and virtual screen reader use MIT. Playwright and TypeScript use Apache-2.0. axe-core uses MPL-2.0. Other recorded terms are ISC, BSD-3-Clause, 0BSD and BlueOak-1.0.0. Keep notices when redistributing. The separate sentry CLI package uses FSL-1.1-Apache-2.0. It is for operating the development tool, never bundled in the player. Review the FSL terms before offering competing functionality. |
| Voice testing | Reviewed the 23 [pinned Python packages](../evaluation/voice/asr-requirements.txt) against installed metadata. MIT, Apache, BSD, PSF, 0BSD, Zlib, CC0 and MPL terms occur, including combined notices for NumPy and tqdm. The ASR environment stays separate. For any binary distribution, inspect native libraries and codecs bundled in wheels as well. |
| Vision and speech models | [Qwen3-VL 4B GGUF](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) and [Qwen3.5 9B GGUF](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF) declare Apache-2.0. [Silero VAD](https://github.com/snakers4/silero-vad/blob/master/LICENSE), [Whisper base.en](https://huggingface.co/Systran/faster-whisper-base.en) and [llama.cpp](https://github.com/ggml-org/llama.cpp) use MIT. Check the exact artifact and notices before changing provider or version. |
| Narration | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) and its [ONNX conversion](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) declare Apache-2.0. Heart and Michael use [af_heart and am_michael](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md). Existing synthetic evaluations only. A model licence alone cannot document a speaker’s permission or authorize an endorsement. No cloned voice is requested or authorized. |
| Runtime | ONNX Runtime uses MIT, OpenCV uses Apache-2.0 with third-party notices, and the [eSpeak NG loader](https://github.com/thewh1teagle/espeakng-loader/blob/main/LICENSE) uses MIT. [eSpeak NG](https://github.com/espeak-ng/espeak-ng) itself is GPL-3.0-or-later. The installed FFmpeg reports GPL-2.0-or-later. Check the actual build, linking and source obligations before shipping binaries. |
| Listener test | Two original scenes. Locally generated dialogue uses the installed SLT and RMS voices via FFmpeg and [CMU Flite](https://github.com/festvox/flite/blob/master/COPYING). Keep original authors, notices and disclaimer, flag changes and avoid endorsement. No generated recording or voice pack ships. The public player instead uses an optional local device voice or the listener's screen reader. |

## Questions for the owner and counsel

1. Which territories, platforms and uses are covered for each edition? Would a separate audio-only export require additional music, performer or recording rights? Confirm the Llamigos version discrepancy before broader reuse.
2. Can we document voice-pack provenance, consent and commercial output terms, including for any third-party demonstration voice used under a free plan? Should any historical recording be withdrawn?
3. Are the retained historical stills, design marks and diagnostic screenshots cleared for each intended distribution? Do prior public or cached copies require removal?
4. If a rights holder supplies film or dialogue data later, what permission is needed to process, store, modify, play and delete it? What additional privacy and retention obligations apply to operator-hosted uploads?

We do not assume an accessibility exception authorizes distribution. There is no streaming-service integration, bypass, film harvesting or partner claim.
