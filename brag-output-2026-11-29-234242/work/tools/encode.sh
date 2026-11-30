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
POSTER_FRAME=90   # 3.0 s: the twin with the Phylo title fully in
FFMPEG="$(uv run --quiet --with imageio-ffmpeg python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"

count=$(ls ../frames/*.png | wc -l | tr -d ' ')
if [ "$count" != "600" ]; then echo "expected 600 frames, found $count" >&2; exit 1; fi

# Poster: the strongest settled frame, also baked in as frame 0 so every platform's thumbnail shows it.
# Frame 0 is replaced, not prepended, so the duration and audio sync do not change.
rm -rf ../encode && mkdir -p ../encode
poster=$(printf '../frames/%04d.png' "$POSTER_FRAME")
"$FFMPEG" -y -loglevel error -i "$poster" -q:v 2 ../../brag.jpg
for f in ../frames/*.png; do ln -s "$(cd ../frames && pwd)/$(basename "$f")" "../encode/$(basename "$f")"; done
rm ../encode/0000.png && cp "$poster" ../encode/0000.png

"$FFMPEG" -y -loglevel error -framerate 30 -i ../encode/%04d.png -i "$AUDIO" \
  -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" \
  -c:v libx264 -preset slow -crf 15 -profile:v high -level 4.1 -g 60 \
  -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 256k -ar 48000 -movflags +faststart -t 20 ../../brag.mp4

rm -rf ../encode
ls -la ../../brag.mp4 ../../brag.jpg
