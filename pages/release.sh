#!/usr/bin/env bash
# For maintainers with an already authenticated Cloudflare Pages CLI.
# Never uploads a working copy, a movie from the device, or a review receipt.
set -euo pipefail
if [[ $# != 1 || ( "$1" != --deploy && "$1" != --verify-only ) ]]; then
  echo 'Use --verify-only or --deploy.' >&2
  exit 2
fi
cd "$(dirname "$0")"/..
origin=https://unspoiled-1sg.pages.dev
sha=$(git rev-parse HEAD)
test -z "$(git status --porcelain)" || { echo 'Commit changes before deploying.'; exit 1; }
npm run build
npm run knip
npm test -- --test-concurrency=1
npm run smoke
node pages/manifest.mjs >/dev/null
test -z "$(git status --porcelain)"
test "$sha" = "$(git rev-parse HEAD)"
if [[ "$1" == --deploy ]]; then
  test "$sha" = "$(git ls-remote origin refs/heads/main | cut -f1)"
  command -v wrangler >/dev/null
  wrangler pages deployment list --project-name unspoiled --environment production | sed -n "1,12p"
  wrangler pages deploy .local/pages-out --project-name unspoiled --branch main --commit-hash "$sha"
fi
# Wait for the production alias, then check the real site. Do not silently accept a prior deployment.
for i in {1..18}; do
  if curl -fsS "$origin/player.js" | cmp -s - .local/pages-out/player.js; then
    exec npm run smoke -- "$origin"
  fi
  sleep 5
done
echo 'Deployment did not reach the production alias. Check rollback immediately.' >&2
exit 1
