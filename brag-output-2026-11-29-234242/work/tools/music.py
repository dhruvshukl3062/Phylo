"""Soundtrack for the Phylo 20 s cut: music and UI sounds written as one piece.

120 BPM, A minor, 48 kHz stereo. Every part sits on one beat grid counted from frame 0, and the
UI sounds are pitched from the same scale and sent to the same reverb as the music.

    uv run --with numpy --with scipy python music.py

Reads ../events.json (from events.mjs). Writes ../audio/music.wav, ../audio/sfx.wav and
../audio/mix.wav. The stems are kept so the music can be swapped without losing the UI sounds.
"""
import json
import os
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
EV = json.load(open(os.path.join(HERE, "..", "events.json")))
E = EV["events"]

SR = 48000
BEAT = EV["beat"]
DUR = EV["duration"]
N = int(SR * DUR)
rng = np.random.default_rng(11)


def tt(d):
    return np.arange(int(SR * d)) / SR


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def filt(x, kind, fc, order=2):
    fc = np.atleast_1d(fc) / (SR / 2)
    return sosfilt(butter(order, fc if len(fc) > 1 else fc[0], kind, output="sos"), x)


def fade(x, a=0.003, r=0.01):
    n = len(x)
    na, nr = min(n, int(a * SR)), min(n, int(r * SR))
    y = x.copy()
    if na:
        y[:na] *= np.linspace(0, 1, na)
    if nr:
        y[-nr:] *= np.linspace(1, 0, nr)
    return y


def bus():
    return np.zeros((N, 2))


def place(b, sig, t0, gain=1.0, pan=0.0):
    i = int(round(t0 * SR))
    if i >= N or i < 0:
        return
    sig = sig[: N - i]
    b[i : i + len(sig), 0] += sig * gain * np.cos((pan + 1) * np.pi / 4)
    b[i : i + len(sig), 1] += sig * gain * np.sin((pan + 1) * np.pi / 4)


def saw(f, d, detune=0.0):
    t = tt(d)
    out = np.zeros_like(t)
    for c in (-detune, detune) if detune else (0.0,):
        ph = (f * 2 ** (c / 1200) * t) % 1.0
        out += 2 * ph - 1
    return out / (2 if detune else 1)


# ── instruments ──────────────────────────────────────────────────────────
def kick(soft=False):
    t = tt(0.34)
    f = 46 + 110 * np.exp(-t / 0.028)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.15)
    click = filt(rng.standard_normal(len(t)), "high", 1800) * np.exp(-t / 0.004) * 0.25
    x = body + (0 if soft else click)
    return fade(filt(x, "low", 180) if soft else x, 0.001, 0.03)


def hat(open_=False):
    d = 0.26 if open_ else 0.07
    t = tt(d)
    return fade(filt(rng.standard_normal(len(t)), "high", 7500, 4) * np.exp(-t / (0.085 if open_ else 0.016)), 0.0005, 0.01)


def clap():
    t = tt(0.28)
    n = filt(rng.standard_normal(len(t)), "band", [900, 3600])
    e = sum(np.where(t >= o, np.exp(-(t - o) / 0.009), 0) for o in (0, 0.011, 0.023)) * 0.6 + np.where(t >= 0.03, np.exp(-(t - 0.03) / 0.07), 0)
    return fade(n * e, 0.0005, 0.02)


def bass(m, d, bright=1.0):
    t = tt(d)
    x = saw(hz(m), d) * 0.8 + np.sin(2 * np.pi * hz(m) * t) * 0.6
    x = filt(x, "low", 520 + 620 * bright)
    return fade(x * (0.35 + 0.65 * np.exp(-t / 0.16)), 0.004, 0.03)


def pluck(m, d=0.34, tone=2600):
    t = tt(d)
    x = filt(saw(hz(m), d, 9), "low", tone)
    return fade(x * np.exp(-t / 0.11), 0.002, 0.02)


def pad(notes, d, tone=1100):
    t = tt(d)
    x = sum(saw(hz(m), d, 13) for m in notes) / len(notes)
    x = filt(x, "low", tone)
    return fade(x, min(0.25, d / 3), min(0.4, d / 3))


def bell(m, d=0.9, tau=0.3):
    t = tt(d)
    f = hz(m)
    x = np.sin(2 * np.pi * f * t) + 0.32 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.12) + 0.12 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.06)
    return fade(x * np.exp(-t / tau), 0.002, 0.05)


def thud():
    """The "wrong hardware" hit: a falling sub with a minor-second rub above it."""
    t = tt(0.9)
    f = 44 + 60 * np.exp(-t / 0.09)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.32)
    rub = filt(saw(hz(45), 0.9, 6) + saw(hz(46), 0.9, 6), "low", 520) * np.exp(-t / 0.2) * 0.32
    dust = filt(rng.standard_normal(len(t)), "low", 700) * np.exp(-t / 0.05) * 0.4
    return fade(sub + rub + dust, 0.001, 0.08)


def riser(d, lo=500, hi=7000):
    t = tt(d)
    n = rng.standard_normal(len(t))
    out = np.zeros_like(t)
    steps = 24
    for k in range(steps):
        a, b = int(k * len(t) / steps), int((k + 1) * len(t) / steps)
        fc = lo * (hi / lo) ** ((k + 0.5) / steps)
        out[a:b] = filt(n, "band", [fc * 0.7, min(fc * 1.4, SR / 2 - 100)])[a:b]
    tone = np.sin(2 * np.pi * np.cumsum(hz(57) * 2 ** (t / d)) / SR) * 0.25
    return fade((out * 0.8 + tone) * (t / d) ** 2.2, 0.01, 0.004)


def impact(big=True):
    t = tt(1.1 if big else 0.6)
    sub = np.sin(2 * np.pi * np.cumsum(40 + 50 * np.exp(-t / 0.06)) / SR) * np.exp(-t / (0.38 if big else 0.2))
    crash = filt(rng.standard_normal(len(t)), "high", 3200) * np.exp(-t / (0.34 if big else 0.16)) * 0.3
    return fade(sub + crash, 0.001, 0.08)


def tick(bright=1.0):
    t = tt(0.05)
    n = filt(rng.standard_normal(len(t)), "band", [1400, 5200 * bright]) * np.exp(-t / 0.006)
    return fade(n + np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.014) * 0.6, 0.0005, 0.01)


def whoosh(d=0.34):
    t = tt(d)
    n = rng.standard_normal(len(t))
    lo = filt(n, "band", [300, 1200])
    hi_ = filt(n, "band", [1200, 5000])
    p = t / d
    return fade((lo * (1 - p) + hi_ * p) * np.sin(np.pi * p) ** 1.5, 0.01, 0.02)


# ── arrangement ──────────────────────────────────────────────────────────
drums, low, keys, air, fx = bus(), bus(), bus(), bus(), bus()

# Chords by start time: (start, end, bass root, pad voicing, arp notes)
CHORDS = [
    (2, 4, 45, (57, 60, 64), (69, 72, 76, 81)),      # Am
    (4, 6, 41, (53, 57, 60), (65, 69, 72, 77)),      # F
    (6, 8, 36, (52, 55, 60), (67, 72, 76, 79)),      # C
    (8, 10, 43, (50, 55, 59), (67, 71, 74, 79)),     # G
    (10, 12, 45, (57, 60, 64), (69, 72, 76, 81)),    # Am
    (12, 14, 41, (53, 57, 60), (69, 72, 77, 81)),    # F
    (14, 15, 38, (50, 53, 57), (69, 74, 77, 81)),    # Dm
    (15, 16, 40, (52, 57, 59), (64, 69, 71, 76)),    # Esus
    (16, 18, 40, (52, 56, 59), (64, 68, 71, 76)),    # E
]


def chord_at(t):
    for c in CHORDS:
        if c[0] <= t < c[1]:
            return c
    return CHORDS[0]


beats = [round(i * BEAT, 6) for i in range(int(DUR / BEAT))]
FULL = [(2, 5), (9, 15), (16, 18)]
VOICE = (5, 9)
in_full = lambda t: any(a <= t < b for a, b in FULL)
in_voice = lambda t: VOICE[0] <= t < VOICE[1]

kick_times = []
for b in beats:
    if in_full(b):
        place(drums, kick(), b, 0.95)
        kick_times.append(b)
    elif in_voice(b):
        place(drums, kick(), b, 0.62)
        kick_times.append(b)
for b in (1.0, 1.5):  # heartbeat under the hook
    place(drums, kick(soft=True), b, 0.6)
    kick_times.append(b)

for b in beats:
    k = int(round(b / BEAT))
    if in_full(b) and k % 4 in (1, 3):
        place(drums, clap(), b, 0.46)
        place(air, clap(), b, 0.2)
    if in_full(b) or in_voice(b):
        quiet = 0.75 if in_voice(b) else 1.0
        place(drums, hat(), b + 0.25, 0.3 * quiet, 0.25)
        if in_full(b):
            place(drums, hat(), b + 0.125, 0.13, -0.3)
            place(drums, hat(), b + 0.375, 0.16, -0.3)
for t in (4.75, 8.75, 11.75, 14.75, 17.75):
    place(drums, hat(open_=True), t, 0.2, 0.2)
# Rolls into 9.0 and 18.0
for i, t in enumerate(np.arange(8.5, 9.0, 0.125)):
    place(drums, clap(), t, 0.12 + 0.07 * i)
for i, t in enumerate(np.arange(17.5, 18.0, 0.125)):
    place(drums, clap(), t, 0.14 + 0.07 * i)

# Bass: root on the beat (ducked by the kick), octave push on the off-beat.
for b in beats:
    if in_full(b):
        root = chord_at(b)[2]
        place(low, bass(root, 0.2), b, 0.5)
        place(low, bass(root + 12, 0.2, 1.3), b + 0.25, 0.55)
        if int(round(b / BEAT)) % 4 == 3:
            place(low, bass(root + 7, 0.11, 1.4), b + 0.375, 0.4)
    elif in_voice(b) and int(round(b / BEAT)) % 2 == 0:
        place(low, bass(chord_at(b)[2], 0.9, 0.5), b, 0.5)  # long, soft notes while the engineer talks

# Pads
for a, b, _, voicing, _ in CHORDS:
    tone = 1100 if in_voice(a) or a == 15 else 1800
    x = pad(voicing, b - a + 0.25, tone)
    place(keys, x, a, 0.38, -0.25)
    place(keys, pad([n + 12 for n in voicing[:2]], b - a + 0.25, tone), a, 0.2, 0.3)
place(keys, pad((45, 52), 1.6, 500), 0.5, 0.22)  # low drone under the second hook line

# Arp: sixteenths, sitting out while the engineer talks and during the breakdown.
order = [0, 1, 2, 3, 2, 1, 3, 1]
i = 0
t = 2.0
while t < 18.0 - 1e-9:
    if in_full(t):
        notes = chord_at(t)[4]
        up = 12 if 12 <= t < 15 else 0
        m = notes[order[i % len(order)]] + up
        x = pluck(m, 0.3, 2400 + (900 if up else 0))
        g = 0.3 * (1.25 if i % 4 == 0 else 0.85)
        place(keys, x, t, g, -0.45 if i % 2 else 0.45)
        place(air, x, t + 0.375, g * 0.33, 0.45 if i % 2 else -0.45)  # dotted-eighth echo
    i += 1
    t = round(t + 0.125, 6)

# Transitions
place(fx, riser(1.0), 1.0, 0.34)
place(fx, impact(True), 2.0, 0.6)
place(fx, riser(0.5, 700, 5000), 8.5, 0.2)
place(fx, impact(False), 9.0, 0.42)
place(fx, riser(0.6), 11.4, 0.26)
place(fx, impact(True), 12.0, 0.55)
place(fx, impact(False), 15.0, 0.2)  # kept low: the "pass" chime lands here
place(fx, riser(0.6), 17.4, 0.3)
place(fx, impact(True), 18.0, 0.62)

# Outro: A minor add9 rings out.
for m, g, p in ((33, 0.5, 0), (45, 0.4, 0), (57, 0.22, -0.3), (64, 0.2, 0.3), (71, 0.16, -0.5), (72, 0.18, 0.5), (76, 0.14, 0.2)):
    x = (pad((m,), 2.0, 1500) if m > 40 else np.sin(2 * np.pi * hz(m) * tt(2.0)) * np.exp(-tt(2.0) / 0.9))
    place(keys, fade(x * np.exp(-tt(2.0)[: len(x)] / 1.1), 0.004, 0.5), 18.0, g, p)
for k, m in enumerate((69, 76, 81, 88)):
    place(air, bell(m, 1.4, 0.5), 18.0 + 0.06 * k, 0.12, (-0.5, 0.5, -0.2, 0.2)[k])

# ── UI sounds, in key ────────────────────────────────────────────────────
sfx, sfx_air = bus(), bus()


def pass_chime(t0, gain=1.0):
    place(sfx, bell(76, 0.7, 0.22), t0, 0.3 * gain, -0.15)          # E5
    place(sfx, bell(81, 1.0, 0.34), t0 + 0.085, 0.34 * gain, 0.15)  # A5
    place(sfx_air, bell(81, 1.0, 0.34), t0 + 0.085, 0.2 * gain)


def wrong_hit(t0, gain=1.0):
    place(sfx, thud(), t0, 0.8 * gain)
    place(sfx_air, filt(thud(), "high", 200), t0, 0.12 * gain)


pass_chime(E["hookPass"])          # "Test passed."
wrong_hit(E["hookWrong"])          # "On the wrong hardware."
place(sfx, bell(88, 0.5, 0.16), E["twinHover"], 0.13, 0.3)   # hover label
place(sfx_air, bell(88, 0.5, 0.16), E["twinHover"], 0.1, 0.3)
place(sfx, tick(0.8), E["keydown"], 0.5)
PENT = [69, 72, 74, 76, 79, 81]   # A minor pentatonic
for k, w in enumerate(E["words"]):
    m = PENT[(k * 2 + (1 if k % 3 == 0 else 0)) % len(PENT)]
    x = bell(m, 0.22, 0.05)
    place(sfx, x, w["t"], 0.13, -0.3 + 0.06 * k)
    place(sfx_air, x, w["t"], 0.06)
place(sfx, tick(1.0), E["keyup"], 0.42)
place(sfx, whoosh(0.34), E["card"] - 0.08, 0.22)
place(sfx, tick(1.2), E["click"], 0.6)
# 100% -> 80%: two notes down.
place(sfx, pluck(84, 0.5, 3200), E["stale"], 0.34, -0.2)
place(sfx, pluck(81, 0.6, 3200), E["stale"] + 0.125, 0.34, 0.2)
place(sfx_air, pluck(81, 0.6, 3200), E["stale"] + 0.125, 0.2)
# Each test that turns stale in the graph.
for k, t0 in enumerate(E["graphStale"]):
    m = (79, 76)[k]
    place(sfx, bell(m, 0.6, 0.2), t0, 0.22, (-0.35, 0.35)[k])
    place(sfx_air, bell(m, 0.6, 0.2), t0, 0.14)
pass_chime(E["rigPass"], 1.1)      # the rig reports PASS: the hook's chime again
wrong_hit(E["flagged"], 0.95)      # Phylo flags it: the hook's hit again

# ── mix ──────────────────────────────────────────────────────────────────
# Sidechain: bass and pads duck under each kick.
duck = np.ones(N)
for k in kick_times:
    i0 = int(k * SR)
    seg = tt(0.3)
    duck[i0 : i0 + len(seg)] = np.minimum(duck[i0 : i0 + len(seg)], (1 - 0.62 * np.exp(-seg / 0.09))[: N - i0])
low *= duck[:, None]
keys *= (0.45 + 0.55 * duck)[:, None]

# One shared room.
ir_t = tt(1.1)
ir = np.stack([filt(rng.standard_normal(len(ir_t)), "low", 5200) * np.exp(-ir_t / 0.32) for _ in range(2)], axis=1)
ir /= np.sqrt((ir ** 2).sum(axis=0))


def room(b, amount):
    wet = np.stack([fftconvolve(b[:, c], ir[:, c])[:N] for c in range(2)], axis=1)
    return b + wet * amount


music = drums + low + room(keys, 0.16) + room(air, 0.45) + room(fx, 0.12)
effects = sfx + room(sfx_air, 0.5)

# The breakdown at 15-16 s and the voice section leave room; nothing else needs automation.
tail = np.ones(N)
n_out = int(0.55 * SR)
tail[-n_out:] = np.linspace(1, 0, n_out) ** 1.5


def master(x, drive=1.0):
    return np.tanh(x * drive) * tail[:, None]


def tilt(x):
    """Small-speaker balance: ease the sub, lift the presence band."""
    lo = np.stack([filt(x[:, c], "low", 110) for c in range(2)], axis=1)
    hi_ = np.stack([filt(x[:, c], "high", 2200) for c in range(2)], axis=1)
    mid = np.stack([filt(x[:, c], "band", [350, 2200]) for c in range(2)], axis=1)
    return x - 0.38 * lo + 0.55 * mid + 1.5 * hi_


music = tilt(music)
effects = tilt(effects)
mix = music * 0.92 + effects * 0.82
peak = np.abs(np.tanh(mix)).max()
gain = 0.89 / peak


def write(name, x):
    os.makedirs(os.path.join(HERE, "..", "audio"), exist_ok=True)
    data = np.clip(x, -1, 1)
    pcm = (data * 32767).astype("<i2")
    with wave.open(os.path.join(HERE, "..", "audio", name), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


write("mix.wav", master(mix) * gain)
write("music.wav", master(music * 0.92) * gain)
write("sfx.wav", master(effects * 0.82) * gain)
rms = np.sqrt((master(mix) * gain) ** 2).mean()
print(f"wrote audio/mix.wav  {N / SR:.2f}s  peak {np.abs(master(mix) * gain).max():.3f}  rms {20 * np.log10(np.sqrt(((master(mix) * gain) ** 2).mean())):.1f} dBFS")
