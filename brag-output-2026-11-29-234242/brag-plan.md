# Phylo — 27-second launch cut for X (brag-slim)

This is the third cut. It is the second cut (the re-cut after `judge_out/REPORT.md`, commit
`66051de`) made longer: every caption stays up longer, and the hook is now the title card from
the 10-second trial (`../brag-output/`). The first cut is commit `3f1d7d2`.

**The one idea.** A passing test can be out of date: the hardware changed while it ran.

**What it is.** Phylo is version control for physical engineering: say what you changed on the
hardware, confirm the drafted commit, and every test that depended on that part goes stale.

**Who it is for.** Hardware and robotics teams whose "passing" tests quietly stop being true
when someone swaps a part.

**Angle.** A test is shown running, someone swaps a motor mid-test, and the video ends on the
contradiction: the rig says PASS, Phylo says retest. The shot that sets the test up and the
shot that pays it off share one layout, so the row turning from blue "Running" to red
"Conflict" is the story.

**Hook (0–3 s).** The 10-second trial's title card, in the same type, colours and placement:
"Software has Git." and, a beat later at 1.0 s, "Hardware has “Who changed this?”". Frame 0
already shows the first line, so a loop or a first-frame cover is never blank (the trial faded
it in from black).

**Punchline (18–25 s).** The rig's terminal prints PASSED; one second later Phylo's
Verification row turns to "Conflict · Passed on r0 · hardware now r1 · retest". It holds for
6 s and the logo lockup joins it at 23 s.

**Tone.** Plain, and paced for someone scrolling: the captions are up 3.9 s, 4.0 s and 6.0 s
(2.4 s, 3.0 s and 5.5 s in the second cut), the spoken sentence stays complete for 1.4 s
(0.4 s before), and the closing tagline for 1.6 s (1.1 s before). Flashy through camera
moves on real UI, not through effects.

**Format.** Landscape 1920×1080, 30 fps, 27.0 s, 810 frames. No poster frame is baked in.
`brag.jpg` is the cover to upload: the payoff frame at 24 s.

**Visual identity.** The app's own tokens from `src/app/globals.css`: bg `#101113`,
panel `#18191c`, raised `#202226`, line `#2b2d31`, fg `#ededef`, muted `#a1a1aa`,
accent `#7ca8f8`, ok `#4ade80`, warn `#f5b942`, bad `#f87171`, sim (violet) `#a78bfa`.
Type is the app's Geist and Geist Mono, taken from the running app. The logo is the app's
`PhyloMark`. The title card alone keeps the trial's look: `#0a0b0d` background, `#e6e8eb` and
`#8b929c` text, the system sans at 104 px, left-aligned.

**Music.** 120 BPM, A minor, synthesised for this cut (`work/tools/music.py`). One beat is
0.5 s (15 frames) and every cut lands on a beat. The chime and the low hit under the title's
two lines return at 18.0 s and 19.0 s, when the rig reports PASS and Phylo flags it; everything
else stops for that chime. Tension sits on E under the conflict and resolves to A minor when
the logo joins at 23 s.

## Cut list

| Cut | Time (s) | Was (s) | On screen | Caption |
|---|---|---|---|---|
| 1 Hook | 0.0–3.0 | 0.0–1.5 | The trial's title card | **Software has Git.** / **Hardware has “Who changed this?”** (second line at 1.0 s) |
| 2 A test is running | 3.0–5.5 | 1.5–3.0 | The rig's terminal (`started "Drivetrain calibration" … on r0`, `running for 20s…`) above Phylo's Verification row: Running · Drivetrain calibration | **Mid-test, someone swaps a motor.** |
| 3 The motor | 5.5–7.0 | 3.0–4.0 | 3D twin, pointer lands on the motor, the app's label reads "Front-left motor v1" | (same caption holds, 3.9 s in all) |
| 4 Voice | 7.0–11.5 | 4.0–7.5 | Capture bar, key already held, mic red, the live transcript fills in word by word. The sentence is complete at 10.1 s; the last second holds on the take's final frame with the key down | "I replaced the front left motor because the bearings were damaged." |
| 5 Confirm | 11.5–13.5 | 7.5–9.0 | Draft card, opening at the punch-in: Front-left motor · Replaced · v1 → v2, the reason, the violet box "2 tests will go stale". Confirm is clicked at 13.37 s | none |
| 6 Status | 13.5–15.5 | 9.0–10.5 | Status bar: 100% · 10/10 valid for half a second, then 80% · 8/10 valid, 2 Stale on the beat at 14.0 s | **Two passing tests go stale.** |
| 7 Graph | 15.5–18.0 | 10.5–12.5 | Dependency graph, Impact view: the two downstream tests turn from Valid to Stale (first on the beat at 16.0 s) | (same caption holds, 4.0 s in all) |
| 8 Caught | 18.0–25.0 | 12.5–18.5 | Terminal: `reported PASSED, but front-left-motor changed during the run: passed on r0, hardware now r1. Retest required.` On the beat at 19.0 s the Verification row appears: Conflict · Passed on r0 · hardware now r1 · retest. Logo lockup from 23 s | **Rig says PASS.** then, at 19.0 s, **Phylo says retest.** (6.0 s) |
| 9 Outro | 25.0–27.0 | 18.5–20.0 | Phylo mark and wordmark | Version control for physical engineering. |

The footage is the second cut's: nothing was re-recorded. Each cut simply plays further into
its take, except the last second of the voice cut, which is a hold.

## What the second cut changed from the first, and why

| Judge's point | What the re-cut does |
|---|---|
| The test is never shown running, so "mid-test" is asserted | New cut 2, recorded from the real app with the rig's run in progress |
| Three seconds on "every part is versioned", plus a second title card | The twin is one second, on the hover only; the logo lockup there is gone |
| Hook reads as "wrong device" | Red line became "On hardware that changed." (this cut replaces that hook with the trial's title card) |
| 0.75 s of empty capture bar | The voice cut opens with the key already held; the first word is 0.2 s in |
| Waveform implies a recording that is not on the audio track | Waveform removed. The real push-to-talk bar and its transcript stay |
| Card unreadable on a phone until the punch-in | The confirm cut opens at the punch-in |
| "100% · 10/10" too brief to register | Hard cut to the status bar at rest, so the before-state is steady for 0.5 s |
| Terminal text 4–5 px on a phone | Terminal shows only the lines that matter, at 44 px |
| Corner chapter tags and top-right pill are noise | Removed |
| Payoff seen only by people who watch 15 s; logo outro is 10% of the runtime | Payoff holds with the logo lockup (6 s here); the outro is 2 s of 27; cover is the payoff frame |
| One-frame poster flash at 0.00 s breaks the loop | No baked poster; frame 0 is the title's first line |
| Audio peaks at 0 dB | Master peak lowered to −2 dBFS before encoding |

This cut moves away from two of the judge's points on purpose. It is 27 s, not 20, so the
payoff now starts at 18 s instead of 12.5 s: fewer scrollers will reach it. And the hook no
longer sets up "a test passed", so the chime and hit under the title only echo the payoff in
sound, not in words.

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
