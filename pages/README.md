# Cloudflare Pages

[Open the player at 22 seconds](https://unspoiled-1sg.pages.dev/watch?at=22). Type “What did she say?” Rewind ten seconds and ask again. Play a local movie with optional matching SRT or VTT captions. Check the timing before enabling answers. Turn the checkbox off when dialogue drifts. Two different cuts can have the same duration. An arbitrary subtitle file can contain wrong or premature text.

The only public film is a hash-checked 40-second excerpt of Sintel, with its original audio. The six mixes and raw machine drafts are withheld. See [credits](https://unspoiled-1sg.pages.dev/credits), [rights](../docs/RIGHTS.md) and [private review](../docs/PILOT.md).

Direct lookups run in the tab. The microphone requires an explicit press and a browser with on-device recognition. There is no remote fallback or automatic language pack download. Built-in speech starts off and requires a local English voice. Typing works without either engine. The static player has no uploader, analytics or Sentry client. The self-hosted server has its own consent and tracing controls.

## Reproduce a release

Use Node 24 with Chromium, FFmpeg and the project’s local dependencies for the full test suite. The release itself requires no model or GPU.

```sh
npm ci
npm ci --prefix evaluation/accessibility
npm run build
npm run knip
npm test -- --test-concurrency=1
npm run smoke
node pages/manifest.mjs
```

The builder creates a clean .local/pages-out from an explicit list. It checks strict types for the release, original cut, source records, dependency locks, credits, dialogue and every deployed byte. A root 404 page prevents Pages routing removed videos to the SPA. Stale files and test phrases fail verification. The upload manifest rechecks the output.

The existing Cloudflare Pages project is named unspoiled, uses direct upload and serves main at unspoiled-1sg.pages.dev. Upload only the verified output and include _headers and _redirects as Pages configuration files. Wait until the production alias points to the returned deployment ID. Run the mandatory live gate immediately after each deployment.

```sh
npm run smoke -- https://unspoiled-1sg.pages.dev
```

If live checks fail, return only to a rights-cleared previous deployment in Cloudflare Pages → unspoiled → Deployments → Rollback, fix and test again. A rollback to the pre-pilot release would restore the old mix links and train defect. That target is blocked pending clearance. Deploy a corrected release instead. The change to production does not erase historical deployment URLs, previously downloaded copies or Git history.

For an authenticated operator with Wrangler installed, use `bash pages/release.sh --deploy`. It checks the committed revision, uploads the static output to the existing project, waits for the live player and runs the browser gate. Use `bash pages/release.sh --verify-only` for a deployment made through the Cloudflare connector. GitHub Actions also runs the smoke on successful GitHub deployment status events and on manual dispatch. Direct uploads outside this process may not emit a GitHub event. Always run the live gate.

The old film and gallery URLs have explicit 302 rules to a local missing page. They bypass cached historical copies before static lookup. The smoke test verifies the destination is a 404 and rejects a media response at any old URL. For environments that configure an HTTPS proxy with a system CA, run Node with `--use-system-ca`.
