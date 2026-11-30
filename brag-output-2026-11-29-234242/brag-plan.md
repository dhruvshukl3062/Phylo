# Phylo — 20-second launch cut for X (brag-slim), re-cut after the judge's report

This is the second cut. It implements `judge_out/REPORT.md`; the first cut is in git history
(commit `3f1d7d2`).

**The one idea.** A passing test can be out of date: the hardware changed while it ran.

**What it is.** Phylo is version control for physical engineering: say what you changed on the
hardware, confirm the drafted commit, and every test that depended on that part goes stale.

**Who it is for.** Hardware and robotics teams whose "passing" tests quietly stop being true
when someone swaps a part.

**Angle.** A test is shown running, someone swaps a motor mid-test, and the video ends on the
contradiction: the rig says PASS, Phylo says retest. The shot that sets the test up and the
shot that pays it off share one layout, so the row turning from blue "Running" to red
"Conflict" is the story.

**Hook (0–1.5 s).** "Test passed." in the product's green, then "On hardware that changed." in
its red. Frame 0 already shows the first line, so a loop or a first-frame cover is never blank.

**Punchline (12.5–18.5 s).** The rig's terminal prints PASSED; half a second later Phylo's
Verification row turns to "Conflict · Passed on r0 · hardware now r1 · retest". It holds for
5.5 s and the logo lockup joins it at 16.5 s.

**Tone.** Fast and plain. Four captions, each up at least 0.3 s per word. Flashy through camera
moves on real UI, not through effects.

**Format.** Landscape 1920×1080, 30 fps, 20.0 s, 600 frames. No poster frame is baked in.
`brag.jpg` is the cover to upload: the payoff frame at 17.5 s.

**Visual identity.** The app's own tokens from `src/app/globals.css`: bg `#101113`,
panel `#18191c`, raised `#202226`, line `#2b2d31`, fg `#ededef`, muted `#a1a1aa`,
accent `#7ca8f8`, ok `#4ade80`, warn `#f5b942`, bad `#f87171`, sim (violet) `#a78bfa`.
Type is the app's Geist and Geist Mono, taken from the running app. The logo is the app's
`PhyloMark`.

**Music.** 120 BPM, A minor, synthesised for this cut (`work/tools/music.py`). One beat is
0.5 s (15 frames) and every cut lands on a beat. The "pass" chime and the low "wrong" hit from
the hook return at 12.5 s and 13.0 s, when the rig reports PASS and Phylo flags it; everything
else stops for that chime. Tension sits on E under the conflict and resolves to A minor when
the logo joins at 16.5 s.

## Cut list

| Cut | Time (s) | Beats | On screen | Caption |
|---|---|---|---|---|
| 1 Hook | 0.0–1.5 | 1–3 | Type on the app background | **Test passed.** / **On hardware that changed.** |
| 2 A test is running | 1.5–3.0 | 4–6 | The rig's terminal (`started "Drivetrain calibration" … on r0`, `running for 20s…`) above Phylo's Verification row: Running · Drivetrain calibration | **Mid-test, someone swaps a motor.** |
| 3 The motor | 3.0–4.0 | 7–8 | 3D twin, pointer lands on the motor, the app's label reads "Front-left motor v1" | (same caption holds) |
| 4 Voice | 4.0–7.5 | 9–15 | Capture bar, key already held, mic red, the live transcript fills in word by word | "I replaced the front left motor because the bearings were damaged." |
| 5 Confirm | 7.5–9.0 | 16–18 | Draft card, opening at the punch-in: Front-left motor · Replaced · v1 → v2, the reason, the violet box "2 tests will go stale". Confirm is clicked at 8.87 s | none |
| 6 Status | 9.0–10.5 | 19–21 | Status bar: 100% · 10/10 valid for half a second, then 80% · 8/10 valid, 2 Stale on the beat at 9.5 s | **Two passing tests go stale.** |
| 7 Graph | 10.5–12.5 | 22–25 | Dependency graph, Impact view: the two downstream tests turn from Valid to Stale (first on the beat at 11.0 s) | (same caption holds) |
| 8 Caught | 12.5–18.5 | 26–37 | Terminal: `reported PASSED, but front-left-motor changed during the run: passed on r0, hardware now r1. Retest required.` On the beat at 13.0 s the Verification row appears: Conflict · Passed on r0 · hardware now r1 · retest. Logo lockup from 16.5 s | **Rig says PASS.** then **Phylo says retest.** |
| 9 Outro | 18.5–20.0 | 38–40 | Phylo mark and wordmark | Version control for physical engineering. |

## What changed from the first cut, and why

| Judge's point | What the re-cut does |
|---|---|
| The test is never shown running, so "mid-test" is asserted | New cut 2, recorded from the real app with the rig's run in progress |
| Three seconds on "every part is versioned", plus a second title card | The twin is one second, on the hover only; the logo lockup there is gone |
| Hook reads as "wrong device" | Red line is now "On hardware that changed.", at the same size as the green line |
| 0.75 s of empty capture bar | The voice cut opens with the key already held; the first word is 0.2 s in |
| Waveform implies a recording that is not on the audio track | Waveform removed. The real push-to-talk bar and its transcript stay |
| Card unreadable on a phone until the punch-in | The confirm cut opens at the punch-in |
| "100% · 10/10" too brief to register | Hard cut to the status bar at rest, so the before-state is steady for 0.5 s |
| Terminal text 4–5 px on a phone | Terminal shows only the lines that matter, at 44 px |
| Corner chapter tags and top-right pill are noise | Removed |
| Payoff seen only by people who watch 15 s; logo outro is 10% of the runtime | Payoff holds 5.5 s with the logo lockup; outro is 1.5 s; cover is the payoff frame |
| One-frame poster flash at 0.00 s breaks the loop | No baked poster; frame 0 is "Test passed." |
| Audio peaks at 0 dB | Master peak lowered to −2 dBFS before encoding |

Two cut points differ from the judge's table by a quarter of a second (the confirm cut starts
at 7.5 not 7.25, and the Conflict row appears at 13.0 not 13.25) so that every cut stays on the
120 BPM beat.

## Still open: needs a person, not a re-render

- **A real voice.** The transcript is driven by a scripted recogniser and the audio has no
  speech. Record the sentence (word timings are in `work/events.json`) and it can be mixed in.
- **Real hardware.** Nothing physical appears. A two-second phone clip of a hand on a real
  motor behind the hook type is the judge's suggestion. That clip does not exist yet, and the
  hook has no slot for one until it does.
- **The rig is a simulator.** The terminal shows the real output of `npm run rig:calibrate`,
  which is the project's rig simulator (`scripts/rig-sim.mts`), not a physical test rig.

## How the footage is made

- Real product, `next dev` on the in-memory store (`PHYLO_STORE=memory`), so the shared
  Supabase project is never touched. Reset to r0 with ten valid tests before each take.
- The page runs on a fake clock that is stepped 1/30 s per frame, so the 3D view, UI
  transitions and polling are recorded at an exact 30 fps (`work/tools/capture.mjs`).
- Source frames are 1280×720 CSS px at 3× (3840×2160), so punch-ins on UI text stay sharp.
- Voice: the capture bar's real push-to-talk path runs, with the browser's speech recogniser
  replaced by a scripted one that feeds the same interim results a microphone would.
- Two takes. Cuts 3–7 are from a clean project, where the status bar reads 100% before the
  swap. Cuts 2 and 8 are from a second run with the rig started first. In one continuous run
  the status bar would read 90% while the test is in progress, not 100%.
- The terminal text is the actual stdout of `npm run rig:calibrate` from that flow
  (`work/rig-output.json`). The first line is clipped at the window edge, not rewritten.

## Facts kept consistent

- Front-left motor, v1 → v2, two tests stale (Drivetrain calibration, Navigation localization),
  27 min to retest (12 + 15).
- Revisions are what the product prints: the seed is r0 and the first commit is r1, so the flag
  reads "Passed on r0 · hardware now r1".

Privacy: only the seeded demo engineers (Alex Chen, Priya Patel) appear. No keys, hosts or
real user data are on screen.
