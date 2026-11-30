# /brag prompt — Phylo 60-second demo video

Paste everything below this line as the argument to `/brag` (or `/brag-slim`) from the repo root,
with the production build serving the dashboard at http://localhost:3200 and the backend reset to
the seed (revision 0, ten valid tests, empty history).

---

/brag --tone polished --format landscape --duration 60

Make the Phylo launch video. Phylo is version control for physical engineering, built around
the engineer's voice: a spoken hardware change becomes an attributed commit, the dependency graph
propagates it, and only the downstream verification tests go stale. Core line: **a completed test
is not necessarily a currently valid test.**

Build the whole video around ONE spoken change that makes a teammate's passing test invalid. Do
not show the battery what-if simulation, multi-component commits, or voice history queries — they
work, but they dilute the defining moment: the team reports a pass, and Phylo shows exactly why it
no longer counts.

## Source material — use the real product, not mockups

- The dashboard at `/` on http://localhost:3200 (production build). Never `/visualization-preview`;
  it is a local snapshot and proves nothing about shared state.
- Design tokens from `src/app/globals.css` and `src/components/dashboard/ui.tsx`: dark engineering
  palette, green = valid, amber = stale, red = conflict. Reuse the real stylesheet and components.
- Real flows to capture (two browser profiles against the same backend, both windows visible so
  polling never pauses):
  1. Priya (Acting as → Priya Patel, dashboard demo switching) clicks **Re-run** on
     *Drivetrain calibration* → her running test appears.
  2. Alex holds the mic button in Phylo's **Log change** bar and says: **"I replaced the
     front-left motor because the bearings were damaged."** → draft card → **Confirm** → both dashboards
     update within ~1.5 s: *front-left-motor v1 → v2*, **Stale tests: 2**, rev 1, commit card with
     Alex Chen, the voice badge and the reason.
  3. Priya's **Arm repeatability** stays green (selective invalidation).
  4. Priya clicks **Pass** → the run completes as **conflict**: "Last result invalid · hardware
     changed mid-run", reported pass retained, v1 → v2 explanation, conflict entry under Runs.
- Alex's utterance is real recorded audio, captured while Phylo's capture bar transcribes it.

## Script — narrator reads everything except the quoted line, which Alex says live

> Software has Git. Hardware has, "Who changed this?" One replaced motor can make yesterday's
> passing tests obsolete. Meet Phylo: version control for physical engineering, built around your
> voice. Priya starts calibration. Alex reports a motor replacement. "I replaced the front-left
> motor because the bearings were damaged." Alex's words become a commit: who changed what, why,
> and the exact version difference. Two tests stale. Both engineers updated. The arm stays
> verified. Priya reports a pass. But Phylo catches it: the hardware changed during her test. Her
> result is saved. This robot still needs retesting. Phylo. Know what changed. Know what still holds.

101 words, ~46 s of speech inside a 60 s cut.

## Timeline (all footage from `/`)

| Time | Line | On screen | Direction |
|---|---|---|---|
| 00–04 | "Software has Git. Hardware has, 'Who changed this?'" | Clean dashboard; Schematic → 3D, gentle orbit | Open on the robot. Overlay "Software has Git." then "Who changed this?" Large type, no logo sting |
| 04–08 | "One replaced motor can make yesterday's passing tests obsolete." | Verification validity 100% · 10 of 10, robot still visible | Eye moves motor → green metric. Let it land |
| 08–13 | "Meet Phylo: version control for physical engineering, built around your voice." | Full dashboard: robot, Verification, Voice activity, Commit history | Small title "Phylo", subtitle. Real UI stays dominant |
| 13–17 | "Priya starts calibration. Alex reports a motor replacement." | Priya: Acting as Priya Patel → Re-run Drivetrain calibration → running | Labels "PRIYA · CALIBRATION", "ALEX · HARDWARE CHANGE". Caption "Demo sequence · test interval condensed" |
| 17–22 | Alex, live: "I replaced the front-left motor because the bearings were damaged." | Phylo's Log change bar, live transcript | Duck music. Real capture UI, accurate caption |
| 22–27 | silence | Draft card with impact preview → Confirm | The credible pause. Shorten only idle wait, caption "Waiting shortened" |
| 27–36 | "Alex's words become a commit: who changed what, why, and the exact version difference. Two tests stale. Both engineers updated." | Alex's 3D motor highlight + Priya's dashboard updating; Graph → Impact; click the new Voice activity card: Alex Chen, voice badge, reason, v1 → v2; Stale tests: 2, rev 1 on both | Central reveal. Synced crops of both recordings, push into the version diff. Keep commit→update continuous |
| 36–39 | "The arm stays verified." | Priya's Verification → All: Arm repeatability still green | Tight crop. Caption "Only affected tests." |
| 39–42 | "Priya reports a pass." | Click Pass on the running row | Hold on click + response; pull music back |
| 42–47 | "But Phylo catches it: the hardware changed during her test." | Expand Drivetrain calibration: "Last result invalid · hardware changed mid-run", reported pass, v1 → v2 | Overlay "PASSED ≠ CURRENTLY VALID". Native stale status + conflict run visible |
| 47–52 | "Her result is saved. This robot still needs retesting." | Expanded explanation + conflict entry under Runs | Hold long enough to read. No feature transition |
| 52–56 | "Phylo. Know what changed. Know what still holds." | Close inspector; composed dashboard with robot, Alex's commit, stale state | Calm. Music resolves |
| 56–60 | silence | End card: Phylo / Version control for physical engineering / Know what changed. Know what still holds. | Hold to the last frame |

## Production rules

- Reset first: `POST /api/reset` with `x-phylo-reset-key` (or a fresh memory-store server).
  Seeding alone does not overwrite an existing project.
- Alex's dashboard: **Acting as → Alex Chen**, Chrome with microphone permission granted for the
  site. Attribution comes from the acting engineer; confirm the resulting commit has Alex's author
  snapshot and `source: "voice"`. If speech recognition is unavailable, type the same sentence:
  the commit is then badged "Typed", so caption it accurately.
- Preload views (Alex on Schematic → 3D, Priya on Graph with Verification visible); clear
  simulations, filters and selections. Record the clean opening first, then the sequence in one
  continuous take on both screens.
- 1920×1080+, editorial crops for readability, Impact view for the graph (the full graph is too
  dense for a close-up). Optional: tight shot of Alex's hands by a motor inside the 17–22 slot only.
- Audio: restrained instrumental pulse well under speech; Alex's mic captured separately.
- Captions: subtitle all speech; only the emphasis captions listed above, in Phylo's green/amber/red.
- Target 59–60 s. Preserve the confirmation pause and the final four-second hold.

## Failure points to avoid

| Failure | Avoid it by |
|---|---|
| Recording `/visualization-preview` | Use `/` |
| Speech recognition fails on venue Wi-Fi | Chrome's recognizer needs the network. Type the sentence into Log change instead |
| Commit lacks author/voice badge | Rehearse against the real backend first |
| Second client looks frozen | Keep its window visible; polling is ~1.5 s |
| Calibration still "Running" after the motor change | Expected; show Stale tests: 2, reveal the conflict after Pass |
| Reported pass vanishes after refresh | Complete and expand in Priya's same session |
| 3D stalls | Load and orbit before recording; verify WebGL on the capture machine |

Share copy (tone: calm, specific): one sentence on the replaced motor, one on the pass that no
longer counts, no "excited to share".
