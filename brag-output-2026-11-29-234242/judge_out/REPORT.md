# Judge report: `brag.mp4` (Phylo 20-second cut for X)

Judged from the file only: 80 frames at 4 fps, the first and last 8 frames individually, full-resolution stills at 0.0 s, 1.0 s and 3.0 s, and 390 px-wide downscales for the phone check.

## 1. Verdict

It will not go viral: it is a clean, well-paced feature tour with no real hardware, no person and no surprise in the picture, so it will earn approving likes from people who already follow you, not reposts from strangers. The premise is clear by the end (15.5–18.0 s lands it well), but a viewer who leaves before 12 s takes away "voice-logged hardware commits", not "a passing test can be out of date".

## Step 1 findings

**File.** 1920×1080, 16:9, 30 fps, 20.00 s, H.264, 8.4 MB. AAC stereo audio is present.

**Audio.** faster-whisper (`base`) returned zero speech segments. The track is music only (mean −15.4 dB, peaks at 0.0 dB). Judged as a silent autoplay video.

**Second-by-second log**

| Time | On screen | Text, exactly | Eye goes to |
|---|---|---|---|
| 0.00 (one frame) | 3D robot chassis with a large logo lockup. A single poster frame, gone after 1/30 s | "Phylo / Version control for physical engineering", "01 DIGITAL TWIN" | A flash; nothing readable |
| 0.03–0.5 | Black background, green check, large type | "Test passed." | Green word |
| 0.5–2.0 | Second line appears in red, smaller; green dims to grey-green | "On the wrong hardware." | Red line |
| 2.0–3.25 | Hard cut to the 3D robot, slow orbit and zoom; logo lockup bottom-left | "Phylo / Version control for physical engineering"; corner tag "01 DIGITAL TWIN"; corner pill "Phylo · Version control for physical engineering" | Robot, then logo |
| 3.25–5.0 | Pointer on the motor, tooltip appears, lockup fades, caption at 3.5 s. Static from 4.0 s | Tooltip "Front-left motor v1"; caption "Every part is versioned." | Tooltip |
| 5.0–5.5 | Dimmed UI, capture bar at the bottom, mic turns red | "02 VOICE CAPTURE", "HOLD TO TALK" → "LISTENING", "Latest: No engineering commits yet", "Log change" | Nothing yet (empty for 0.75 s) |
| 5.75–8.5 | Transcript builds word by word above a red waveform; the same text fills the input | "I replaced the front left motor because the bearings were damaged." | Transcript |
| 8.5–9.0 | Finished sentence holds | same | same |
| 9.0–11.0 | Draft card; violet outline on the impact box from 10.25 s | "03 DRAFT + IMPACT PREVIEW"; "Replaced front-left motor", "DRAFT", "Heard · …", "Front-left motor", "Replaced", "v1 → v2", "The bearings were damaged", "2 tests will go stale · 27 min to retest", "Drivetrain calibration", "Navigation localization", "Nothing is recorded until you confirm · as Alex", "Cancel", "Confirm"; caption "A draft commit — and what it will break." | Caption, then violet box |
| 11.0–12.0 | Punch-in on the impact box; pointer clicks Confirm at about 11.75 s | same | Impact box, pointer |
| 12.0–12.5 | Status bar | "04 STALE PROPAGATION"; "Competition Robot / Workspace · r0"; "100% 10/10 valid · 0 Stale · 0 Failed · 0 Conflict" | Green bar |
| 12.5–13.5 | Bar drops, amber glow on the stale tile | "r1"; "80% 8/10 valid · 2 Stale"; caption "Two tests go stale." | "2 Stale" |
| 13.5–15.0 | Dependency graph; tests glow amber at 14.0 s and 14.25 s | Nodes "Front-left motor · Actuation · v2", "Drivetrain", "Navigation subsystem", "Drivetrain calibration · Stale · 12 min", "Navigation localization · Stale · 15 min"; caption grows to "Two tests go stale. Only what's downstream." | Amber glow |
| 15.0–15.5 | Terminal window | "05 MID-TEST CHANGE CAUGHT"; `$ npm run rig:calibrate -- --wait 20` / `started "Drivetrain calibration" as engineer-priya on r0 (run run_608f8bbb-…)` / `running for 20s…` / `reported PASSED, but front-left-motor changed during the run:` / `passed on r0, hardware now r1. Retest required.`; caption "The rig says PASS." | Green PASSED chip |
| 15.5–18.0 | Red-outlined row appears under the terminal; static for 2.5 s | "PHYLO · VERIFICATION"; "Conflict"; "Drivetrain calibration"; "Passed on r0 · hardware now r1 · retest"; caption "The rig says PASS. Phylo says retest." | Red row, then caption |
| 18.0–20.0 | Logo on black, static from 18.25 s | "Phylo / Version control for physical engineering." | Logo |

Cuts: 2.0, 5.0, 9.0, 12.0, 13.5, 15.0, 18.0 s (eight shots).

**Too small at 390 px wide**

- Corner chapter tags ("01 DIGITAL TWIN" … "05 MID-TEST CHANGE CAUGHT") and the top-right pill: about 4 px tall. Invisible noise.
- All terminal text at 15.0–18.0 s: about 4–5 px. Only the green PASSED chip registers, as a colour, not a word.
- Graph node labels and the "Stale · 12 min" badges at 13.5–15.0 s: unreadable; only the amber glow reads.
- Card field labels, "Heard · …", "v1 → v2" and "Nothing is recorded until you confirm" at 9.0–11.0 s: unreadable until the punch-in at 11.0 s.
- "r0" → "r1" in the breadcrumb at 12.0–13.5 s: unreadable.
- Readable on a phone: all bottom captions, the hook type, the voice transcript, "2 tests will go stale" after the punch-in, "80% 8/10 valid · 2 Stale", and the Conflict row.

## 2. Scorecard

| | Criterion | Score | Reason | Evidence |
|---|---|---|---|---|
| A | Hook (0–2 s) | 6 | A strong claim in two beats, but it is type on black with no product, hardware or motion, and "wrong hardware" reads as "wrong device", not "hardware that changed". | 0.03–2.0 s; red line is smaller than the green one |
| B | Premise clarity | 7 | Right by 20 s, off-message at 5 s and 10 s (sentences below). | 5.0, 10.0, 15.5 s |
| C | Muted comprehension | 8 | Captions alone tell the whole story; sound adds nothing. | Every shot from 3.5 s has a caption |
| D | The "aha" moment | 8 | Visible, large, red, and held 2.5 s. Weakened because nothing earlier shows a test running, so "mid-test" is asserted, not seen. | 15.5–18.0 s |
| E | Pacing | 6 | No loading states, but 3 s goes to a feature that is not the idea and 2 s to a logo. | List below |
| F | Phone legibility | 5 | Captions are fine; most of the actual UI evidence is not. | 13.5–15.0 s graph, 15.0–18.0 s terminal, 9.0–11.0 s card |
| G | Credibility | 5 | Nothing overclaims, but everything on screen is simulated and looks it. | 5.25–9.0 s, 15.0 s (details below) |
| H | Shareability | 7 | One screenshot-worthy frame and one quotable line. Nothing for robotics people to argue about or recognise from their own bench. | 16.0–18.0 s |
| I | Format fit for X | 6 | Length is right. 16:9 is small in a phone feed, the thumbnail leads with the logo, and the loop has a visible glitch. | 0.00 s, 18.0–20.0 s |

**B. What a hardware engineer would say**

- At 5 s: "Some tool called Phylo with a 3D model of a robot where each part has a version number. Something about a test on the wrong hardware." Wrong: they think it is a digital twin or PLM viewer. The hook claim has been dropped for three seconds.
- At 10 s: "You tell it by voice that you swapped a part and it drafts a commit showing which tests that breaks." Close, but they think the product is voice logging. They have not yet seen that a *passed* test is the casualty.
- At 20 s: "It tracks hardware changes and flags tests for retest when the hardware changed underneath them, even if the rig said pass." Matches the one idea.

**E. Pacing problems**

- 2.0–5.0 s: three seconds on "Every part is versioned." This is a supporting feature. The shot is static from 4.0 to 5.0 s.
- 2.25–3.25 s: a full logo lockup one second after the hook. It is a second title card.
- 5.0–5.75 s: the capture bar is on screen for 0.75 s before the first word appears.
- 9.0–11.0 s: the card sits for two seconds at a size where its key line cannot be read on a phone; the only change is an outline at 10.25 s.
- 12.0–12.5 s: the "100% · 10/10" before-state gets 0.5 s, too short to register as "everything was green".
- 18.0–20.0 s: two seconds of static logo, 10% of the runtime, at the loop point.
- 15.5–18.0 s is static for 2.5 s but that is the payoff, so it is correct.

**G. Credibility problems**

- No physical hardware appears at any point. A product about physical hardware is shown entirely as dark UI and a toy-like 3D model. Expect "is this real?" replies.
- 5.25–9.0 s: a waveform animates and a transcript appears with perfect word timing, but the audio track contains no voice. With sound on, this is plainly not a recording of someone speaking.
- 15.0 s: the "rig" is `npm run rig:calibrate -- --wait 20`, followed by `running for 20s…`. Anyone who can read it sees a simulator script with a 20-second sleep, not a test rig.
- 14.0 s: the graph shows calibration at "12 min" and localization at "15 min"; the card says "27 min to retest". Consistent. Good.
- It does not overclaim automatic detection: the swap is shown as a spoken, confirmed entry ("Nothing is recorded until you confirm"). "Phylo says retest" is earned.

**I. Format details**

- Frame 0 is a single poster frame of the robot plus logo, then the hook starts at frame 1. In an autoplay loop this is a one-frame flash between the logo outro and "Test passed."
- If X uses the first frame as the cover, the cover is a product logo and a toy robot, which gives no reason to tap.
- The outro logo cuts hard to the poster flash and then to the hook. It does not loop cleanly.

## 3. The three changes with the biggest impact

1. **Show the test running before the swap (replace 2.0–5.0 s).** Right now a terminal appears at 15.0 s with no setup, and the viewer is told, not shown, that the change happened mid-test. Replace the digital-twin shot with the rig starting "Drivetrain calibration" and a caption like "A test is running." Then the voice swap lands as an interruption, and 15.5 s pays off something the viewer watched begin. This fixes the 5 s and 10 s checkpoints, which is where most viewers leave. Needs a re-record (or a tight crop of the first three terminal lines from the 15.0 s shot).
2. **Make the payoff frame the cover and the loop point (0.00 s and 18.0–20.0 s).** Delete the single poster frame at 0.00 s. Cut the logo outro to 1.0–1.5 s, or drop it and put the logo lockup onto the Conflict shot. Set the cover to the 16.5 s frame. The best frame in the video is currently seen only by people who watched 15 seconds.
3. **Put something real in it, and rewrite the hook to match the idea (0.03–2.0 s and 5.0–9.0 s).** Change the red line from "On the wrong hardware." to "On hardware that changed." Either record an actual voice saying the sentence, or cut the waveform and present it as typed. A two-second phone clip of a hand on a real motor behind the hook text would do more for reposts from hardware people than any UI polish. Needs a re-record.

Smaller: remove the corner chapter tags and the top-right pill (unreadable, and they make it feel like a five-feature tour); start the confirm shot at the punch-in; crop the terminal to the PASSED line so it is readable.

## 4. Re-cut proposal (20 s)

Captions appear to be composited separately (per `brag-plan.md`), so shots are listed by source time and captions are treated as replaceable.

| New time | Source | Shot | Note |
|---|---|---|---|
| 0.0–1.5 | 0.03–1.5 | Hook type. Drop the poster frame. | Red line reworded: needs re-render of the title |
| 1.5–3.0 | 15.0–15.5, cropped to the lines `started "Drivetrain calibration"…` and `running for 20s…` | A test is running | **Re-record preferred**: the existing shot already shows the PASSED line, so a crop is a workaround |
| 3.0–4.0 | 3.5–4.5 | Pointer on the motor, "Front-left motor v1" | Existing. No logo lockup |
| 4.0–7.25 | 5.75–9.0 | Voice transcript builds | Existing, lead-in trimmed |
| 7.25–9.0 | 10.25–12.0 | Card: violet impact box, punch-in, Confirm click | Existing |
| 9.0–10.5 | 12.0–13.5 | Status bar 100% → 80%, "2 Stale" | Existing |
| 10.5–12.5 | 13.5–15.0, last frame held 0.5 s | Graph: two tests turn amber | Existing |
| 12.5–13.25 | 15.0–15.5, punched in on the PASSED line | Rig reports PASSED | Existing, re-cropped |
| 13.25–18.5 | 15.5–18.0, held | Conflict row. Add the small logo lockup in the last 2 s | Existing, extended hold |
| 18.5–20.0 | 18.25–19.75 | Logo, short | Existing. Or cut entirely and end on the Conflict row for a clean loop into "Test passed." |

## 5. On-screen text overlays

| Time | Caption |
|---|---|
| 0.0–1.5 | Test passed. On hardware that changed. |
| 1.5–4.0 | Mid-test, someone swaps a motor. |
| 9.0–12.5 | Two passing tests go stale. |
| 13.25–18.5 | Rig says PASS. Phylo says retest. |

## 6. Post captions for X

1. Your test passed. Then someone swapped the motor. The result is still green and it's now describing a robot that no longer exists. We built version control for the hardware itself.
2. "It passed last week" is the most expensive sentence in hardware. Passed on which motor? Phylo logs every physical change and marks the tests that depended on it as stale.
3. The rig said PASS. The front-left motor was replaced halfway through the run. Phylo keeps the result and flags it for retest, because a pass on old hardware isn't a pass.

## 7. Thumbnail frame

**16.5 s.** It is the only frame that states the whole idea by itself: green PASSED chip above, red "Conflict · Drivetrain calibration · Passed on r0 · hardware now r1 · retest" row, and the caption "The rig says PASS. Phylo says retest." It is legible at 390 px and it poses the contradiction that makes someone tap. The current first frame (robot plus logo) says only the product name.

## Could not be determined

- How X will actually crop, compress or pick the cover for this file.
- Whether the product works against a real rig or microphone; the video shows neither.
