# Phylo — 20-second launch cut for X (brag-slim)

**What it is.** Phylo is version control for physical engineering: say what you changed on the
hardware, confirm the drafted commit, and every test that depended on that part goes stale.

**Who it is for.** Hardware and robotics teams whose "passing" tests quietly stop being true
when someone swaps a part.

**Angle.** One spoken sentence, followed from the engineer's mouth to the test it invalidates.
The video is the real dashboard doing exactly that, start to finish.

**Hook (0–2 s).** "Test passed." in the product's green, then "On the wrong hardware." in its
red. The last feature pays this off: the rig reports PASS and Phylo flags it.

**Highlights.** The five features asked for, in story order: 3D twin with versioned parts,
voice capture, draft commit with impact preview, stale propagation, mid-test change caught.

**Punchline (18–20 s).** Phylo. Version control for physical engineering.

**Tone.** Fast and confident, cut on the beat, one short caption per shot. Flashy through
camera moves on real UI, not through effects. Every caption stays up at least 0.3 s per word.

**Format.** Landscape 1920×1080, 30 fps, 20.0 s, 600 frames.

**Visual identity.** The app's own tokens from `src/app/globals.css`: bg `#101113`,
panel `#18191c`, raised `#202226`, line `#2b2d31`, fg `#ededef`, muted `#a1a1aa`,
accent `#7ca8f8`, ok `#4ade80`, warn `#f5b942`, bad `#f87171`, sim (violet) `#a78bfa`.
Type is the app's Geist and Geist Mono, taken from the running app. The logo is the app's
`PhyloMark`.

**Music.** 120 BPM, A minor, synthesised for this cut (`work/tools/music.py`). One beat is
0.5 s (15 frames) and every cut lands on a beat. The "pass" chime and the low "wrong" hit from
the hook return at 15.0 s and 15.5 s, when the rig reports PASS and Phylo flags it. Chords:
Am · F · C · G · Am · F · Dm–Esus · E (tension under the conflict) · Am (resolves on the logo).
The drums thin out while the engineer talks and drop out for the bar where the rig reports.

## Cut list

| Cut | Time (s) | Beats | On screen | Caption |
|---|---|---|---|---|
| 1 Hook | 0.0–2.0 | 1–4 | Type on the app background | **Test passed.** / **On the wrong hardware.** |
| 2 Twin | 2.0–5.0 | 5–10 | Workspace, digital twin expanded. Cuts in mid-orbit, scroll-zooms, pointer lands on the motor at 3.5 s and the app's label reads "Front-left motor v1" | Phylo — Version control for physical engineering → **Every part is versioned.** |
| 3 Voice | 5.0–9.0 | 11–18 | Capture bar. `` ` `` held, mic turns red, the live transcript fills in word by word | hold to talk / listening · "I replaced the front left motor because the bearings were damaged." |
| 4 Confirm | 9.0–12.0 | 19–24 | Confirm card: Front-left motor, Replaced, v1 → v2, reason, violet box "2 tests will go stale". Pointer clicks Confirm at 11.87 s | **A draft commit — and what it will break.** |
| 5 Stale: status | 12.0–13.5 | 25–27 | Status bar: 100% · 10/10 valid → 80% · 8/10 valid, 2 Stale (lands on the beat at 12.5 s) | **Two tests go stale.** |
| 6 Stale: graph | 13.5–15.0 | 28–30 | Dependency graph, Impact view: the two downstream tests turn from Valid to Stale (first on the beat at 14.0 s) | caption grows: **Two tests go stale. Only what's downstream.** |
| 7 Caught | 15.0–18.0 | 31–36 | Terminal with the rig's real output ("reported PASSED…") at 15.0 s; on the beat at 15.5 s the Verification row flips to "Conflict · Passed on r0 · hardware now r1 · retest" | **The rig says PASS.** then grows: **Phylo says retest.** |
| 8 Outro | 18.0–20.0 | 37–40 | Phylo mark and wordmark | Version control for physical engineering. |

A small pill in the top-right corner carries "Phylo · Version control for physical engineering"
through cuts 2–7, so any frozen frame says what the product is.

## How the footage is made

- Real product, `next dev` on the in-memory store (`PHYLO_STORE=memory`), so the shared
  Supabase project is never touched. Reset to r0 with ten valid tests before each take.
- The page runs on a fake clock that is stepped 1/30 s per frame, so the 3D orbit, UI
  transitions and polling are recorded at an exact 30 fps (`work/tools/capture.mjs`).
- Source frames are 1280×720 CSS px at 3× (3840×2160), so punch-ins on UI text stay sharp.
- Voice: the capture bar's real push-to-talk path runs, with the browser's speech recogniser
  replaced by a scripted one that feeds the same interim results a microphone would. No audio
  of a person speaking is in the cut.
- Cuts 2–6 are one take from a clean project (100% → 80%). Cut 7 is a second take of the same
  story with Priya's rig started first, because a running test would otherwise make the status
  bar read 90% before the swap.
- The terminal in cut 7 shows the actual stdout of `npm run rig:calibrate` from that flow.

## Facts kept consistent

- Front-left motor, v1 → v2, two tests stale (Drivetrain calibration, Navigation localization).
- Revisions are what the product prints: the seed is r0 and the first commit is r1, so the flag
  reads "Passed on r0 · hardware now r1".

Privacy: only the seeded demo engineers (Alex Chen, Priya Patel) appear. No keys, hosts or
real user data are on screen.
