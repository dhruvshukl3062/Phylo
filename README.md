# Phylo

**Version control for physical engineering.** Software has Git. Hardware has "Who changed
this?" Phylo records which component changed, who changed it and why, and marks every
verification test that depended on it as stale.

https://github.com/user-attachments/assets/88c359f3-646f-4300-a054-b5c3839b2221

*27 seconds, with sound. If the player does not load, the same file is in the repository:
[brag.mp4](brag-output-2026-11-29-234242/brag.mp4).*

The video is recorded from the running app. A test rig starts a drivetrain calibration, an
engineer replaces the front-left motor and says so, and two passing tests go stale. The rig
then reports PASS, and Phylo keeps the result but flags it for retest, because the hardware
changed during the run. How it was made, and what in it is simulated:
[brag-plan.md](brag-output-2026-11-29-234242/brag-plan.md).

## What it does

A completed test is not necessarily a currently valid test.

- **Log a change by voice or text.** Phylo drafts a structured engineering commit and writes
  nothing until an engineer confirms it.
- **Automatic invalidation.** A dependency graph connects components, subsystems and tests.
  A change propagates downstream and marks only the affected tests stale.
- **Conflict detection.** A test that passes on hardware that changed while it ran is kept,
  and flagged as not valid for the current configuration.
- **What-if simulations.** See which tests a change would invalidate, and the retest time,
  without touching project state.
- **Rigs and devices report in.** Test rigs and device telemetry use the ingestion API. The
  MCP server in `mcp/` is an optional adapter over the same HTTP API.
- **Shared history.** Every engineer sees the same project state, graph and commit timeline.

The dependency engine is deterministic. AI reads the engineer's words into a draft; it never
decides whether a test is valid.

Project context and engineering rules: [AGENTS.md](AGENTS.md). Contracts:
[docs/API.md](docs/API.md), [docs/ENGINE.md](docs/ENGINE.md). Backend setup:
[supabase/README.md](supabase/README.md).

## Run it

```bash
npm install
cp .env.example .env.local     # fill in Supabase, or set PHYLO_STORE=memory to skip it
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit and route tests (in-memory store, no network) |
| `npx tsc --noEmit` | Typecheck |
| `npm run build` | Production build |
| `npm run e2e` | Playwright run of the demo below, on its own in-memory server. First time: `npx playwright install chromium` |
| `npm run demo:reset` | Restore the clean demo state on the running server |
| `npm run rig:calibrate -- --wait 20` | A simulated test rig: start Drivetrain calibration as Priya, wait, report PASS |
| `npm run rig:telemetry -- --device motor-controller --fw 1.3` | A simulated device reporting its firmware |

## Logging a change

The **Log change** bar at the bottom of the dashboard takes a description of what changed:

- Type it and press Enter, or
- hold the mic button, or hold the `` ` `` key, and say it (Chrome or Edge; the browser's
  speech recognition needs a network connection and microphone permission).

Phylo turns the words into a draft: the component, the kind of change and the reason. A
component selected on the twin or graph takes precedence over the words. The draft card shows
which tests the change would make stale, computed by the dependency engine. Nothing is
recorded until an engineer presses **Confirm**; **Cancel** discards the draft.

With `ANTHROPIC_API_KEY` set, the server asks Claude to read the description, constrained to
the project's components. Without a key, or if the call fails, a built-in matcher does it.
Either way the model only fills in the draft. The engine decides what goes stale.

## Demo

This is the story the video tells, as steps to run yourself. Priya's rig starts a calibration on r0. Alex replaces the front-left motor and
logs it. Two tests go stale. The rig then reports PASS, and Phylo keeps the result but flags
it: "Passed on r0 · hardware now r1".

### Setup (once)

1. In `.env.local`, set `PHYLO_RESET_KEY` and `PHYLO_INGEST_TOKEN` (any random strings, for
   example `openssl rand -hex 16`) and `PHYLO_DEMO_ENGINEER_SWITCHING=true`. Restart `npm run dev`.
2. Open the dashboard in Chrome and allow the microphone for the site.
3. To rehearse without touching the shared Supabase project, run the server with
   `PHYLO_STORE=memory npm run dev`. `demo:reset` resets whichever project the server uses.

### Recording steps

1. `npm run demo:reset`. The dashboard shows **100% · 10/10 valid**, **r0**, no activity.
2. Set **Acting as** to **Alex Chen**.
3. In a terminal: `npm run rig:calibrate -- --wait 30`. Drivetrain calibration shows as
   running, started by Priya "via rig". You have 30 seconds for steps 4 and 5.
4. Hold the mic button and say: *"I replaced the front-left motor because the bearings were
   damaged."* Release. (Or type the sentence and press Enter.)
5. The draft card shows **Front-left motor**, **Replaced**, **v1 → v2**, the reason, and
   **2 tests will go stale**, with the affected parts highlighted in violet. Press **Confirm**.
6. The dashboard moves to **80% · 8/10 valid**, **r1**. Drivetrain calibration and Navigation
   localization are stale. The commit carries Alex's name, the reason and a Voice (or Typed)
   badge.
7. When the rig's wait ends it reports PASS. Verification shows
   **Passed on r0 · hardware now r1** and "Retest required". The validity stays at 80%.
8. Optional second beat: `npm run rig:telemetry -- --device motor-controller --fw 1.3`.
   A card appears: **Motor controller firmware 1.2 → 1.3 reported. Confirm?** Confirming
   makes Motor controller check stale as well (**70% · 7/10 valid**).
9. `npm run demo:reset` returns to step 1.

### What Phylo does and does not claim

- Phylo records what an engineer tells it and what a rig or device reports. It does not sense
  a physical swap on its own. The firmware card appears because a device reported a different
  version, and it changes nothing until an engineer confirms.
- A voice or typed description is a draft until confirmed.
- Phylo tracks verification state. It does not perform tests or certify hardware.

### Manual checks the automated suite cannot do

- Microphone capture in Chrome on `localhost` (the e2e uses typed input).
- The Claude-backed parser with a real `ANTHROPIC_API_KEY` (tests cover it with a stand-in).
