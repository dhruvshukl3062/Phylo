"""Numeric check of a rendered soundtrack: levels per second, band balance, clipping,
and whether the low-end hits sit on the 120 BPM grid.

    uv run --with numpy --with scipy python audio-check.py ../audio/mix.wav
"""
import sys
import wave

import numpy as np
from scipy.signal import butter, sosfilt

w = wave.open(sys.argv[1])
sr, n = w.getframerate(), w.getnframes()
x = np.frombuffer(w.readframes(n), dtype="<i2").reshape(-1, 2) / 32768
m = x.mean(axis=1)
print(f"duration {n / sr:.3f}s  peak {abs(x).max():.3f}  dc {m.mean():+.5f}  samples at full scale {int((abs(x) > 0.999).sum())}")


def band(lo, hi):
    return sosfilt(butter(4, [lo / (sr / 2), hi / (sr / 2)], "band", output="sos"), m)


bands = {"sub<120": band(25, 120), "low": band(120, 400), "mid": band(400, 3000), "high": band(3000, 12000)}
print("sec   all    " + "  ".join(f"{k:>7}" for k in bands))
for s in range(int(n / sr)):
    seg = slice(s * sr, (s + 1) * sr)
    db = lambda v: 20 * np.log10(np.sqrt((v[seg] ** 2).mean()) + 1e-9)
    print(f"{s:>3} {db(m):6.1f}   " + "  ".join(f"{db(v):7.1f}" for v in bands.values()))

sub = np.abs(band(30, 110))
hop = sr // 200
env = np.array([sub[i : i + hop].max() for i in range(0, len(sub) - hop, hop)])
onsets = []
for i in range(1, len(env) - 1):
    if env[i] > 0.25 * env.max() and env[i] - env[i - 1] > 0.12 * env.max():
        t = i / 200
        if not onsets or t - onsets[-1] > 0.2:
            onsets.append(t)
# Kicks sit on beats and the bass pushes on eighths, so measure against the eighth-note grid (0.25 s).
off = [abs(t / 0.25 - round(t / 0.25)) * 0.25 for t in onsets]
print(f"low-end onsets {len(onsets)}  worst offset from the eighth-note grid {max(off) * 1000:.1f} ms (analysis hop 5 ms)")
print("off-grid low-end onsets (s):", [round(t, 3) for t, o in zip(onsets, off) if o > 0.02] or "none")
print(f"L/R correlation {np.corrcoef(x[:, 0], x[:, 1])[0, 1]:.3f}")
