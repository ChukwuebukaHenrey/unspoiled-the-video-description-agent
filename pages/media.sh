#!/usr/bin/env bash
# Prepare bandwidth-friendly versions of the public sample films. Preserve
# the original AAC track and every frame timestamp used by narration and Q&A.
set -euo pipefail
cd "$(dirname "$0")"/..
mkdir -p .local/mobile
for input in data/sample/original.mp4 data/sample/modes/*.mp4 data/sample/agent/{bowl,grip,llamigos}.mp4; do
  file=".local/mobile/${input##*/}"
  if [[ -s "$file" && "$file" -nt "$input" ]]; then continue; fi
  args=(-loglevel error -nostdin -y -i "$input" -map 0:v:0 -c:v libx264 -threads 3 -vf scale=768:-2 -pix_fmt yuv420p -b:v 327k -preset fast -g 48 -passlogfile ".local/mobile/encode-$$")
  ffmpeg "${args[@]}" -an -pass 1 -f null /dev/null
  ffmpeg "${args[@]}" -map 0:a:0 -c:a copy -movflags +faststart -pass 2 "$file.tmp.mp4"
  for stream in a v; do
    duration() { ffprobe -v error -select_streams "$stream:0" -show_entries stream=duration -of csv=p=0 "$1"; }
    test "$(duration "$input")" = "$(duration "$file.tmp.mp4")"
  done
  mv "$file.tmp.mp4" "$file"
  ls -l "$file"
done
# Safari may not paint the first frame of an unplayed video on mobile.
for scene in modes/adaptive-heart agent/telephone agent/meadow; do
  ffmpeg -loglevel error -nostdin -y -i "data/sample/$scene.mp4" -frames:v 1 -q:v 3 ".local/mobile/${scene##*/}.jpg"
done
