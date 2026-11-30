#!/bin/bash
# Frames + soundtrack -> ../../brag.mp4 and ../../brag.jpg.
#
#   ./encode.sh                 uses ../audio/mix.wav
#   ./encode.sh path/to.wav     uses another soundtrack (for example your own music mixed with ../audio/sfx.wav)
#
# There is no system ffmpeg on this machine; this uses the binary bundled with imageio-ffmpeg via uv.
set -euo pipefail
cd "$(dirname "$0")"

AUDIO="${1:-../audio/mix.wav}"
# Length and cover frame come from the timeline (../events.json, written by events.mjs).
# The cover is PASSED above, the Conflict row below, the caption and the logo lockup.
read -r FRAMES COVER_FRAME DURATION <<<"$(python3 -c 'import json; e = json.load(open("../events.json")); print(e["frames"], e["coverFrame"], e["duration"])')"
FFMPEG="$(uv run --quiet --with imageio-ffmpeg python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"

count=$(ls ../frames/*.png | wc -l | tr -d ' ')
if [ "$count" != "$FRAMES" ]; then echo "expected $FRAMES frames, found $count" >&2; exit 1; fi

# The cover is a separate image to upload as the thumbnail. It is not baked into the video:
# a poster at frame 0 shows as a one-frame flash when the video loops (judge_out/REPORT.md).
# Frame 0 is the title's first line, already fully on screen.
"$FFMPEG" -y -loglevel error -i "$(printf '../frames/%04d.png' "$COVER_FRAME")" -q:v 2 ../../brag.jpg

"$FFMPEG" -y -loglevel error -framerate 30 -i ../frames/%04d.png -i "$AUDIO" \
  -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" \
  -c:v libx264 -preset slow -crf 15 -profile:v high -level 4.1 -g 60 \
  -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 256k -ar 48000 -movflags +faststart -t "$DURATION" ../../brag.mp4

ls -la ../../brag.mp4 ../../brag.jpg
