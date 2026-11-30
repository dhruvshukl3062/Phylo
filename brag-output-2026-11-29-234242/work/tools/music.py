"""Soundtrack for the Phylo launch cut: music and UI sounds written as one piece.

120 BPM, A minor, 48 kHz stereo. Every part sits on one beat grid counted from frame 0, and the
UI sounds are pitched from the same scale and sent to the same reverb as the music.

    uv run --with numpy --with scipy python music.py

Reads ../events.json (from events.mjs). Writes ../audio/music.wav, ../audio/sfx.wav and
../audio/mix.wav. The stems are kept so the music can be swapped without losing the UI sounds.

Shape (times are for the 27 s cut; they all come from ../events.json):
  0.0   title: the "pass" chime on the first line, the low "wrong" hit on the second at 1.0
  3.0   a test is running: a light pulse with a ticking hat
  5.5   the swap: full groove
  7.0   the engineer talks: drums thin out, one soft note per word
  11.5  draft card, 13.5 status bar, 15.5 graph: full groove
  18.0  the rig reports PASS: everything stops for the chime
  19.0  Phylo flags it: the "wrong" hit again, then tension on E
  23.0  the logo joins: resolves to A minor
  25.0  outro: one chord rings out
"""
import json
import os
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__))
EV = json.load(open(os.path.join(HERE, "..", "events.json")))
E = EV["events"]
CUTS = EV["cuts"]

SR = 48000
BEAT = EV["beat"]
DUR = EV["duration"]
N = int(SR * DUR)
rng = np.random.default_rng(11)


def tt(d):
    return np.arange(int(SR * d)) / SR


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def grid(t, step=BEAT / 4):
    """Snap a UI event to the nearest sixteenth so it sits in the groove."""
    return round(t / step) * step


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


# ── arrangement ──────────────────────────────────────────────────────────
drums, low, keys, air, fx = bus(), bus(), bus(), bus(), bus()

# Sections follow the cuts. Each restarts its own bar, so a clap never lands on a cut.
C = {k: v[0] for k, v in CUTS.items()}
FLAG = E["flagged"]
LOCK = E["lockup"]
SECTIONS = [
    (C["running"], C["twin"], "run"),
    (C["twin"], C["voice"], "full"),
    (C["voice"], C["confirm"], "voice"),
    (C["confirm"], C["strip"], "full"),
    (C["strip"], C["graph"], "full"),
    (C["graph"], C["caught"], "full"),
    (FLAG + 1.0, LOCK, "tension"),
    (LOCK, C["outro"], "full"),
]

# Chords by time: (start, end, bass root, pad voicing, arp notes)
CHORDS = [
    (C["running"], C["twin"], 45, (57, 60, 64), (69, 72, 76, 81)),            # Am  a test is running
    (C["twin"], C["voice"], 41, (53, 57, 60), (65, 69, 72, 77)),              # F   the swap
    (C["voice"], C["voice"] + 2, 36, (52, 55, 60), (67, 72, 76, 79)),         # C   the engineer talks
    (C["voice"] + 2, C["confirm"], 43, (50, 55, 59), (67, 71, 74, 79)),       # G
    (C["confirm"], C["strip"], 45, (57, 60, 64), (69, 72, 76, 81)),           # Am  draft card
    (C["strip"], C["graph"], 41, (53, 57, 60), (69, 72, 77, 81)),             # F   status bar
    (C["graph"], C["caught"] - 1, 38, (50, 53, 57), (69, 74, 77, 81)),        # Dm  graph
    (C["caught"] - 1, C["caught"], 40, (52, 56, 59), (64, 68, 71, 76)),       # E
    (C["caught"], FLAG + 1.0, 40, (52, 57, 59), (64, 69, 71, 76)),            # Esus  PASS, then the flag
    (FLAG + 1.0, LOCK, 40, (52, 56, 59), (64, 68, 71, 76)),                   # E   tension under the conflict
    (LOCK, C["outro"], 45, (57, 60, 64), (69, 72, 76, 81)),                   # Am  the logo joins
]


def chord_at(t):
    for c in CHORDS:
        if c[0] - 1e-9 <= t < c[1] - 1e-9:
            return c
    return CHORDS[-1]


kick_times = []
for a, b, kind in SECTIONS:
    k = 0
    t = a
    while t < b - 1e-9:
        root = chord_at(t)[2]
        last_beat = t + BEAT >= b - 1e-9
        if kind == "run":
            place(drums, kick(), t, 0.7)
            for s in range(4):  # a ticking sixteenth: the test is running
                place(drums, hat(), t + s * BEAT / 4, 0.16 if s % 2 == 0 else 0.09, 0.35 if s % 2 else -0.35)
            if k % 2 == 0:
                place(low, bass(root, 0.9, 0.6), t, 0.5)
        elif kind == "voice":
            place(drums, kick(), t, 0.62)
            place(drums, hat(), t + BEAT / 2, 0.22, 0.25)
            if k % 2 == 0:
                place(low, bass(root, 0.9, 0.5), t, 0.5)  # long, soft notes while the engineer talks
        else:  # full, tension
            place(drums, kick(), t, 0.95)
            place(drums, hat(), t + BEAT / 2, 0.3, 0.25)
            place(drums, hat(), t + BEAT / 4, 0.13, -0.3)
            place(drums, hat(), t + 3 * BEAT / 4, 0.16, -0.3)
            claps = kind == "full" or t >= LOCK - 1.0  # the tension section earns its backbeat late
            if k % 2 == 1 and claps:
                place(drums, clap(), t, 0.46)
                place(air, clap(), t, 0.2)
            place(low, bass(root, 0.2), t, 0.5)
            place(low, bass(root + (12 if kind == "full" else 0), 0.2, 1.3), t + BEAT / 2, 0.55)
            if k % 4 == 3 and kind == "full":
                place(low, bass(root + 7, 0.11, 1.4), t + 3 * BEAT / 4, 0.4)
        if last_beat and kind != "voice":
            place(drums, hat(open_=True), t + BEAT / 2, 0.2, 0.2)
        kick_times.append(t)
        k += 1
        t = round(t + BEAT, 6)

# Heartbeats: under the title's second line (up to the riser into the first cut), and in the
# silence after the flag.
WRONG = E["hookWrong"]
for t in [round(x, 6) for x in np.arange(WRONG + BEAT, C["running"] - 0.75 - 1e-9, BEAT)] + [FLAG + 0.5]:
    place(drums, kick(soft=True), t, 0.6)
    kick_times.append(t)

# Rolls into the draft card and the outro
for i, t in enumerate(np.arange(C["confirm"] - 0.5, C["confirm"], 0.125)):
    place(drums, clap(), t, 0.12 + 0.07 * i)
for i, t in enumerate(np.arange(C["outro"] - 0.5, C["outro"], 0.125)):
    place(drums, clap(), t, 0.14 + 0.07 * i)

# Pads
for a, b, _, voicing, _ in CHORDS:
    quiet = C["voice"] <= a < C["confirm"] or C["caught"] <= a < LOCK
    tone = 1100 if quiet else 1800
    place(keys, pad(voicing, b - a + 0.25, tone), a, 0.38, -0.25)
    place(keys, pad([n + 12 for n in voicing[:2]], b - a + 0.25, tone), a, 0.2, 0.3)
place(keys, pad((45, 52), C["running"] - WRONG + 0.1, 500), WRONG, 0.22)  # low drone under the title's second line

# Arp: sixteenths in the full sections; an octave up once the change has landed.
order = [0, 1, 2, 3, 2, 1, 3, 1]
for a, b, kind in SECTIONS:
    if kind != "full":
        continue
    i = 0
    t = a
    while t < b - 1e-9:
        notes = chord_at(t)[4]
        up = 12 if (C["strip"] <= t < C["caught"] or t >= LOCK) else 0
        x = pluck(notes[order[i % len(order)]] + up, 0.3, 2400 + (900 if up else 0))
        g = 0.3 * (1.25 if i % 4 == 0 else 0.85)
        place(keys, x, t, g, -0.45 if i % 2 else 0.45)
        place(air, x, t + 0.375, g * 0.33, 0.45 if i % 2 else -0.45)  # dotted-eighth echo
        i += 1
        t = round(t + BEAT / 4, 6)

# Transitions, all on cuts
place(fx, riser(0.75), C["running"] - 0.75, 0.3)
place(fx, impact(False), C["running"], 0.45)
place(fx, impact(False), C["twin"], 0.3)
place(fx, impact(False), C["voice"], 0.3)
place(fx, riser(0.5, 700, 5000), C["confirm"] - 0.5, 0.2)
place(fx, impact(False), C["confirm"], 0.42)
place(fx, riser(0.6), C["strip"] - 0.6, 0.26)
place(fx, impact(True), C["strip"], 0.55)
place(fx, impact(False), C["graph"], 0.3)
place(fx, riser(0.5), C["caught"] - 0.5, 0.24)
place(fx, riser(0.5), LOCK - 0.5, 0.22)
place(fx, impact(False), LOCK, 0.45)
place(fx, riser(0.6), C["outro"] - 0.6, 0.3)
place(fx, impact(True), C["outro"], 0.62)

# Outro: A minor add9 rings out.
ring = DUR - C["outro"]
for m, g, p in ((33, 0.5, 0), (45, 0.4, 0), (57, 0.22, -0.3), (64, 0.2, 0.3), (71, 0.16, -0.5), (72, 0.18, 0.5), (76, 0.14, 0.2)):
    x = pad((m,), ring, 1500) if m > 40 else np.sin(2 * np.pi * hz(m) * tt(ring)) * np.exp(-tt(ring) / 0.9)
    place(keys, fade(x * np.exp(-tt(ring)[: len(x)] / 1.0), 0.004, 0.4), C["outro"], g, p)
for k, m in enumerate((69, 76, 81, 88)):
    place(air, bell(m, 1.3, 0.5), C["outro"] + 0.06 * k, 0.12, (-0.5, 0.5, -0.2, 0.2)[k])

# ── UI sounds, in key ────────────────────────────────────────────────────
sfx, sfx_air = bus(), bus()


def pass_chime(t0, gain=1.0):
    place(sfx, bell(76, 0.7, 0.22), t0, 0.3 * gain, -0.15)          # E5
    place(sfx, bell(81, 1.0, 0.34), t0 + 0.085, 0.34 * gain, 0.15)  # A5
    place(sfx_air, bell(81, 1.0, 0.34), t0 + 0.085, 0.2 * gain)


def wrong_hit(t0, gain=1.0):
    place(sfx, thud(), t0, 0.8 * gain)
    place(sfx_air, filt(thud(), "high", 200), t0, 0.12 * gain)


pass_chime(E["hookPass"])          # "Software has Git."
wrong_hit(WRONG)                   # "Hardware has “Who changed this?”"
t_hover = grid(E["twinHover"])     # the label "Front-left motor v1"
place(sfx, bell(88, 0.5, 0.16), t_hover, 0.13, 0.3)
place(sfx_air, bell(88, 0.5, 0.16), t_hover, 0.1, 0.3)
PENT = [69, 72, 74, 76, 79, 81]   # A minor pentatonic: one soft note per spoken word
for k, w in enumerate(E["words"]):
    m = PENT[(k * 2 + (1 if k % 3 == 0 else 0)) % len(PENT)]
    x = bell(m, 0.22, 0.05)
    place(sfx, x, w["t"], 0.13, -0.3 + 0.06 * k)
    place(sfx_air, x, w["t"], 0.06)
place(sfx, tick(1.2), E["click"], 0.6)   # Confirm
# 100% -> 80%: two notes down.
place(sfx, pluck(84, 0.5, 3200), E["stale"], 0.34, -0.2)
place(sfx, pluck(81, 0.6, 3200), E["stale"] + 0.125, 0.34, 0.2)
place(sfx_air, pluck(81, 0.6, 3200), E["stale"] + 0.125, 0.2)
# Each test that turns stale in the graph.
for k, t0 in enumerate(E["graphStale"]):
    m = (79, 76)[k]
    place(sfx, bell(m, 0.6, 0.2), grid(t0), 0.22, (-0.35, 0.35)[k])
    place(sfx_air, bell(m, 0.6, 0.2), grid(t0), 0.14)
pass_chime(E["rigPass"], 1.15)     # the rig reports PASS: the hook's chime again, in silence
wrong_hit(FLAG, 0.95)              # Phylo flags it: the hook's hit again
for k, m in enumerate((81, 88)):   # the logo joins the payoff
    place(sfx, bell(m, 0.9, 0.3), LOCK + 0.05 * k, 0.16, (-0.3, 0.3)[k])
    place(sfx_air, bell(m, 0.9, 0.3), LOCK + 0.05 * k, 0.12)

# ── mix ──────────────────────────────────────────────────────────────────
# Sidechain: bass and pads duck under each kick.
duck = np.ones(N)
for k in kick_times:
    i0 = int(k * SR)
    seg = tt(0.3)[: N - i0]
    duck[i0 : i0 + len(seg)] = np.minimum(duck[i0 : i0 + len(seg)], 1 - 0.62 * np.exp(-seg / 0.09))
low *= duck[:, None]
keys *= (0.45 + 0.55 * duck)[:, None]

# One shared room.
ir_t = tt(1.1)
ir = np.stack([filt(rng.standard_normal(len(ir_t)), "low", 5200) * np.exp(-ir_t / 0.32) for _ in range(2)], axis=1)
ir /= np.sqrt((ir ** 2).sum(axis=0))


def room(b, amount):
    wet = np.stack([fftconvolve(b[:, c], ir[:, c])[:N] for c in range(2)], axis=1)
    return b + wet * amount


def tilt(x):
    """Small-speaker balance: ease the sub, lift the presence band."""
    lo = np.stack([filt(x[:, c], "low", 110) for c in range(2)], axis=1)
    hi_ = np.stack([filt(x[:, c], "high", 2200) for c in range(2)], axis=1)
    mid = np.stack([filt(x[:, c], "band", [350, 2200]) for c in range(2)], axis=1)
    return x - 0.38 * lo + 0.55 * mid + 1.5 * hi_


music = tilt(drums + low + room(keys, 0.16) + room(air, 0.45) + room(fx, 0.12))
effects = tilt(sfx + room(sfx_air, 0.5))

tail = np.ones(N)
n_out = int(0.5 * SR)
tail[-n_out:] = np.linspace(1, 0, n_out) ** 1.5


DRIVE = 1.35  # soft limiting: rounds off the transient peaks so the level can come down without the track getting quieter


def master(x):
    return np.tanh(x * DRIVE) * tail[:, None]


mix = music * 0.92 + effects * 0.82
# -4.4 dBFS peak. ffmpeg's AAC encoder overshoots sharp transients by about 3 dB: a -2 dBFS
# master decoded to +1 dB (clipping). encode.sh's output is checked to stay under 0 dB.
gain = 0.60 / np.abs(np.tanh(mix * DRIVE)).max()


def write(name, x):
    os.makedirs(os.path.join(HERE, "..", "audio"), exist_ok=True)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(os.path.join(HERE, "..", "audio", name), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


final = master(mix) * gain
write("mix.wav", final)
write("music.wav", master(music * 0.92) * gain)
write("sfx.wav", master(effects * 0.82) * gain)
print(f"wrote audio/mix.wav  {N / SR:.2f}s  peak {np.abs(final).max():.3f}  rms {20 * np.log10(np.sqrt((final ** 2).mean())):.1f} dBFS")
