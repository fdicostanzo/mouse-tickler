#!/usr/bin/env bash
# Turn the frames from tests/shell/demo.js into the README GIF and a still.
# Usage: tests/demo-gif.sh FRAME_DIR OUT.gif OUT.png
# Needs ffmpeg and ImageMagick 7 (magick). CROP=WxH+X+Y overrides the crop.
set -euo pipefail
dir=$(realpath "$1"); gif=$2; png=$3
for t in ffmpeg magick; do
    command -v $t >/dev/null || { echo "$t is not installed" >&2; exit 1; }
done
crop=${CROP:-440x220+460+300}
fps=${FPS:-25}
[[ -s $dir/frames.txt ]] || { echo "no $dir/frames.txt (run the capture first)" >&2; exit 1; }
IFS=x+ read -r cw ch cx cy <<< "$crop"

# Concat list with each frame's real on-screen time, so playback matches the
# capture even though screenshots are not evenly spaced.
list=$dir/list.txt
awk -v d="$dir" '
    NR > 1 { printf "duration %.4f\n", ($2 - prev) / 1000 }
    { printf "file '\''%s/frame-%04d.png'\''\n", d, $1; prev = $2; last = $1 }
    END { print "duration 0.04"; printf "file '\''%s/frame-%04d.png'\''\n", d, last }
' "$dir/frames.txt" > "$list"

mkdir -p "$(dirname "$gif")" "$(dirname "$png")"
ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$list" \
    -vf "crop=$cw:$ch:$cx:$cy,fps=$fps,split[a][b];[a]palettegen=max_colors=64:stats_mode=full[p];[b][p]paletteuse=dither=none" \
    -loop 0 "$gif"

# The still: the frame where the cursor was largest.
peak=$(sort -k3,3gr "$dir/frames.txt" | head -1 | cut -d' ' -f1)
magick "$(printf '%s/frame-%04d.png' "$dir" "$peak")" -crop "$crop" +repage -strip "$png"

echo "wrote $gif ($(du -k "$gif" | cut -f1) kB, $(wc -l < "$dir/frames.txt") frames) and $png (frame $peak)"
