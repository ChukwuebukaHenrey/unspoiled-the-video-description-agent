# Unspoiled on Cloudflare Pages

[Open the demo](https://unspoiled-1sg.pages.dev/) · [Ask at 0:22](https://unspoiled-1sg.pages.dev/watch?at=22) · [Compare the narration](https://unspoiled-1sg.pages.dev/listen)

This static build reuses the home animation, player interface, voice commands, dialogue search, scene history, follow-up memory and spoiler checks from Unspoiled. The sample narration is prerecorded. New film analysis, model inference and hosted tracing require the [full application](../README.md#try-it-locally).

Questions use only lines that have finished by the current playhead. The browser can play a local movie and consult a matching subtitle file on request. Browser speech recognition may send audio to its provider. Speech synthesis and microphone support vary by device. Use the text field and turn off **Speak replies** if you prefer a screen reader.

## Build and test

Use a fresh checkout, Node.js 24, Bash and FFmpeg with libx264 and ffprobe. Run these commands from the repository root.

```sh
bash pages/media.sh
node pages/build.mjs
npm ci --prefix evaluation/accessibility
node pages/smoke.cjs
```

The media step copies the audio tracks and checks the duration of every converted track. The browser loads small sample files as seekable blobs so playback can rewind even when the server returns a whole file for a byte range request.

The smoke test serves only the compiled website on a loopback port. Set `CHROMIUM` if your browser executable is outside `/usr/bin/chromium`. To exercise the public deployment, run `node pages/smoke.cjs https://unspoiled-1sg.pages.dev`.

## Publish

Cloudflare Pages project **unspoiled** uses Direct Upload on the production branch **main**. Publish only the generated **.local/pages-out** directory, including its `_headers` file. Keep the repository root and all other workspace files private to the build. Use a fresh output directory when rebuilding. For a different domain, set `PUBLIC_ORIGIN` to its HTTPS origin before running the build so crawlers receive the correct canonical URL and share image.

[Share artwork](unspoiled-share.jpg) · [Sample credits](../data/sample/README.md) · [Product tour](../docs/TOUR.md)
