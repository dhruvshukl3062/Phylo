"""Scans the rendered frames for glitches a clean exit would not reveal: a missing image
(a frame that goes dark for an instant), a frozen stretch, or a frame of the wrong size.

    uv run --with numpy --with pillow python frame-check.py ../frames
"""
import glob
import os
import sys

import numpy as np
from PIL import Image

files = sorted(glob.glob(os.path.join(sys.argv[1], "*.png")))
print(f"{len(files)} frames")
means, diffs, prev = [], [], None
for f in files:
    im = Image.open(f)
    if im.size != (1920, 1080):
        print("wrong size", f, im.size)
    small = np.asarray(im.convert("L").resize((192, 108)), dtype=np.float32)
    means.append(small.mean())
    diffs.append(0.0 if prev is None else float(np.abs(small - prev).mean()))
    prev = small
means, diffs = np.array(means), np.array(diffs)

# A one-frame dip or spike that returns to where it was: the signature of a dropped image.
blips = [i for i in range(1, len(means) - 1) if abs(means[i] - means[i - 1]) > 6 and abs(means[i] - means[i + 1]) > 6 and abs(means[i + 1] - means[i - 1]) < 3]
print("single-frame brightness blips at frames:", blips or "none")

# Frames identical to the one before (the hook and outro holds are expected to be near-still).
still = [i for i in range(1, len(diffs)) if diffs[i] < 0.01]
runs, start = [], None
for i in range(1, len(diffs)):
    if diffs[i] < 0.01:
        start = i if start is None else start
    elif start is not None:
        runs.append((start, i - 1))
        start = None
if start is not None:
    runs.append((start, len(diffs) - 1))
print("identical-frame runs (frame ranges):", [(a, b) for a, b in runs if b - a >= 2] or "none")
print("darkest frame", int(means.argmin()), f"{means.min():.1f}", " brightest", int(means.argmax()), f"{means.max():.1f}")
cuts = [i for i in range(1, len(diffs)) if diffs[i] > 18]
print("hard cuts detected at frames:", cuts, "-> seconds", [round(i / 30, 2) for i in cuts])
