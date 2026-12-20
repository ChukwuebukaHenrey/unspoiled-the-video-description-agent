#!/bin/sh
# Read existing hosted Sentry traces. Keep the full readbacks in the ignored directory.
set -eu
: "${SENTRY_ORG:?Set SENTRY_ORG to the organization slug for Unspoiled}"
cd "$(dirname "$0")"
umask 077
mkdir -p .local
export NO_COLOR=1 COLUMNS=132
for id in c6b80d0e1b04417ca46a9d9c4989e7ab 5e8b28a6f03349b28756e98aec261ebf 6b2a674109ea495b90c126117f9aaef8 22b3b56b282540d7a0fc002e80e7be25 fbfbd4988cde44f08b0fd4b1d9d8c5ce 70621bad46c64d0b85781b63856080d7
do
    sentry trace view "$SENTRY_ORG/unspoiled/$id" --full --fresh --spans all > ".local/$id.txt"
    sentry trace view "$SENTRY_ORG/unspoiled/$id" --full --fresh --json > ".local/$id.json"
done
