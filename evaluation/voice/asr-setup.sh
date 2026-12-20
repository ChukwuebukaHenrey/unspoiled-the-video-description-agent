#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")/../.."
runtime=.local/voice-asr
model="$runtime/base.en"
requirements=evaluation/voice/asr-requirements.txt
revision=3d3d5dee26484f91867d81cb899cfcf72b96be6c
base_url="https://huggingface.co/Systran/faster-whisper-base.en/resolve/$revision"

mkdir -p "$model"
stage=$(mktemp -d "$runtime/setup.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT

while read -r checksum file; do
  if test -f "$model/$file" && printf '%s  %s\n' "$checksum" "$model/$file" | sha256sum --check --status; then
    continue
  fi
  curl --fail --silent --show-error --location --retry 2 --max-time 300 \
    -o "$stage/$file" "$base_url/$file"
  printf '%s  %s\n' "$checksum" "$stage/$file" | sha256sum --check --status
  mv -- "$stage/$file" "$model/$file"
done <<'CHECKSUMS'
f3bc3821e9fc76a27bae538e11ae5b677dcdd352b4600429ce7951d398569aeb config.json
2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef model.bin
929c5252409436dce1b38a75d1abbcb5e132d170d8e324e4e04ed915fa2d22df tokenizer.json
ff77588746d3a2595d32ab5b69ffd7b95ce2441ac57533cb66fc3eb575a115cf vocabulary.txt
CHECKSUMS

if ! diff -q "$requirements" <(python3 -m pip freeze --no-cache-dir --path "$runtime/packages" | tr '[:upper:]_' '[:lower:]-') >/dev/null; then
  python3 -m pip install --disable-pip-version-check --no-cache-dir --only-binary=:all: \
    --upgrade --target "$runtime/packages" -r "$requirements"
fi
