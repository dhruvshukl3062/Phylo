# Phylo: in-app capture + demo path

The agent loop works top to bottom: one unchecked task per run.
Each task lists the acceptance criteria the reviewer agent checks against.
Edit, reorder or delete tasks freely. The loop only reads the checkboxes.

Demo story this plan builds toward:
Priya's rig script starts Drivetrain calibration on r0. Alex replaces the front-left motor
and logs it by voice (or typing) inside Phylo → confirms the draft → r1, 2 tests go stale.
The rig reports PASS → Phylo saves it but flags "Passed on r0 · hardware now r1" → retest.

## Corrections made to the first draft of this plan

These were holes found by checking the draft against the repository. Each is reflected
in the tasks below.

1. **T1 deleted a teammate's working code for a grep.** `mcp/` is a generic MCP server
   over the HTTP API, owned by another developer (AGENTS.md: "Do not modify another
   teammate's assigned files without coordination"). T1 now removes VoiceOS from the
   product (app, types, UI copy, env, docs) and leaves `mcp/` in place as an optional
   adapter. The grep is scoped accordingly. There is no CHANGELOG to exempt.
2. **T1 would have broken stored data and the MCP client.** Persisted commits carry
   `source: "dashboard"` and the MCP server sends `"voice"`. `"voice"` stays valid and
   `"dashboard"` is accepted and normalised to `"manual"`. Nothing is reseeded: the
   Supabase row is shared with the team.
3. **T5 already exists.** The engine records `status: "conflict"`, keeps the reported
   result, and leaves the test stale. A second status (`passed_on_superseded_hardware`)
   would fork a shared contract. What was really missing is the project revision on
   the run, which the "Passed on rX · hardware now rY" copy needs. T5 adds that.
4. **The revision numbers in the story were off by one.** The seed is r0 and the first
   commit makes r1, so the flag reads "Passed on r0 · hardware now r1".
5. **Firmware had nowhere to live (T7).** Components only had an integer `version`, there
   was no device→component mapping, and "front-left motor controller" is not a
   component. Components gain optional `firmwareVersion`, `serial` and `aliases`; a
   device id is a component id or alias; the demo device is `motor-controller`.
6. **Telemetry rules were undefined (T7).** First report for a component is a baseline,
   not a change. Repeated identical reports must not stack drafts. Confirming must
   update the recorded firmware or the next report re-raises it.
7. **Drafts needed two lifetimes (T2/T7).** A spoken or typed draft lives only in the
   browser (so Cancel has no side effects by construction). A telemetry draft has no
   browser, so it is persisted in `ProjectState.pendingDrafts` and synced to everyone.
8. **Ingest clients have no `expectedStateVersion` (T6).** A rig cannot track the
   optimistic-concurrency counter, so ingest routes retry the conditional write
   server-side. They also need their own credential: telemetry has no engineer.
9. **The parser only fell back when the key was missing (T2).** On stage the likelier
   failure is a slow or failed call. The parser now also falls back on timeout, error
   or an answer that names a component outside the project. The model never decides
   validity: it fills a draft a human confirms, and the engine computes the impact.
10. **Local projects have no server state (T2/T3).** `main` added browser-only projects.
    The deterministic matcher is a pure module that runs client-side for those.
11. **T3 could not be accepted by an agent and missed the common failure.** "Works in
    Chrome" is a manual check. Chrome's Web Speech API also needs the network, so
    `network` errors are handled like unsupported/denied. The hotkey ignores key
    repeat. The recognizer is injectable so the flow is testable without a mic.
12. **There was no bottom bar and no lint script.** T3 adds the capture bar. Checks are
    `npx tsc --noEmit`, `npm test`, `npm run build` (and `npm run e2e` after T9).
13. **Kit bugs.** The reviewer read `git diff`, which hides new (untracked) files, so
    most of each task would go unreviewed. `git add -A` would commit `.DS_Store`,
    brag videos and the loop log. The loop matched `BLOCKED:`/`TASK_DONE` anywhere in
    the transcript, including where the agent quotes its own instructions. The
    dirty-tree guard blocked on files the agent never touches. All fixed in the kit.

---

- [x] **T0 · Recon (no code changes)**
  Map the stack (framework, state/store, persistence, 3D + graph libs, test/build
  commands) and the data model for components, versions/revisions, commits, tests and
  test runs. Find every VoiceOS touchpoint (routes, env vars, UI badges, copy).
  Write findings to `docs/ARCHITECTURE_NOTES.md`, including the exact check commands
  every later task must run and the rule that checks run against `PHYLO_STORE=memory`,
  never the shared Supabase row.
  *Accept:* the notes file exists, lists the VoiceOS touchpoints with file paths, and
  names the check commands. The checks pass.

- [x] **T1 · Decouple the product from VoiceOS**
  Replace the commit `source` values with `voice | typed | rig | firmware | manual`
  (accept legacy `dashboard` and store it as `manual`). Swap the "VoiceOS" badge for a
  source badge. Remove VoiceOS from app code, env docs, API docs and AGENTS.md. Leave
  `mcp/` untouched: it keeps working because `voice` is still a valid source.
  *Accept:* `grep -ri voiceos src tests supabase docs/API.md docs/ENGINE.md
  .env.example AGENTS.md` finds nothing. A commit posted with `source: "dashboard"` is
  stored as `manual`. Checks pass.

- [x] **T2 · Commit drafts: model + parser + API**
  Add `CommitDraft` (component id, change type replaced/adjusted/firmware/removed/added,
  from→to version preview, reason, engineer, source, raw transcript, confidence, parser).
  `POST /api/commits/draft` takes `{ text, selectedComponentId?, engineerId, source? }`
  and returns a draft without writing anything. `POST /api/commits` stays the only path
  that creates a commit, and stores the transcript on the commit for audit.
  Parser: a pure deterministic matcher on name/alias/id plus left/right/front/rear
  tokens (also used client-side for local projects). When `ANTHROPIC_API_KEY` is set,
  the server asks Claude (`claude-sonnet-5-5`, structured output constrained to the
  project's component ids) and falls back to the matcher on a missing key, timeout,
  error or out-of-list answer. A selected component always overrides.
  *Accept:* unit tests cover "I replaced the front left motor because the bearings were
  damaged" → front-left motor, replaced, reason captured; the selected-component
  override; the no-key fallback; the failed-call fallback; and that the route does not
  change `stateVersion`.

- [x] **T3 · Capture bar (push-to-talk + typed)**
  Add a persistent capture bar at the bottom of the workspace with a "Log change" text
  box (always available) and a mic button, plus a hold-to-talk hotkey (hold `` ` ``,
  ignored while typing in inputs and on key repeat). Use the browser Web Speech API
  behind an injectable recognizer, with a live transcript. Send the selected 3D/graph
  component and the current "Acting as" engineer. Release → wait for the final
  transcript → request a draft.
  *Accept:* typed input yields a draft. A clear message shows when speech is
  unsupported, mic permission is denied, or the speech service is unreachable. Unit
  tests cover the capture state machine with a fake recognizer. (Mic in Chrome on
  localhost is a manual check, listed in the README.)

- [x] **T4 · Confirm card**
  Show the draft as a card: component (changeable dropdown), version bump, change type,
  reason (editable), and a preview of the tests it will invalidate, reusing the What-if
  impact calculation with the violet highlight on twin + graph. Buttons: Confirm /
  Cancel (fields are edited in place). Only Confirm writes the commit, after which the
  existing stale propagation and banner run.
  *Accept:* cancel leaves zero side effects (`stateVersion` unchanged). Confirm
  reproduces the demo outcome (80%, 2 stale: Drivetrain calibration + Navigation
  localization).

- [x] **T5 · Revision-stamped test runs**
  A run already snapshots per-component versions at start. Also record the project
  revision at start and at report time. When a dependency changed mid-run the engine
  keeps today's behaviour (result saved, run `conflict`, test stays stale) and the UI
  says "Passed on r0 · hardware now r1 · retest" in Verification and the activity feed.
  *Accept:* a test covers start(r0) → commit motor swap → report PASS → result saved,
  revisions stamped, test stale, label text correct.

- [x] **T6 · Ingestion API + rig simulator**
  Add `POST /api/ingest/test-runs` (start/report) and `POST /api/ingest/telemetry`
  (`{ deviceId, firmwareVersion?, serial? }`), both behind `PHYLO_INGEST_TOKEN`
  (disabled when unset) and both retrying on a state-version race. Runs started this
  way are marked as coming from a rig. Add `scripts/rig-sim.mts`
  (`npm run rig:calibrate -- --wait 20`) that starts "Drivetrain calibration" as Priya,
  waits, then reports PASS with real HTTP calls.
  *Accept:* route tests cover auth, start/report and the retry. Running the script
  during the demo produces the T5 state with no UI clicks. The README documents the
  curl equivalents.

- [x] **T7 · Firmware change auto-detect**
  When telemetry reports a firmware version or serial that differs from the recorded
  one, persist a pending draft with source `firmware` and show it to everyone as a card
  ("Motor controller firmware 1.2 → 1.3 reported. Confirm?"). First report is a
  baseline; identical repeats do not stack; confirming records the new firmware/serial
  and removes the draft; dismissing removes it without a commit. A serial change is
  drafted as a part replacement.
  *Accept:* `npm run rig:telemetry -- --device motor-controller --fw 1.3` produces the
  pending card, and confirming it invalidates Motor controller check, Drivetrain
  calibration and Navigation localization. Engine tests cover baseline, dedupe,
  confirm and dismiss.

- [x] **T8 · Demo reset + seed**
  `npm run demo:reset` calls the existing `POST /api/reset` and restores the clean
  starting state (100%, 10/10 valid, r0, no commits, no runs, no pending drafts, motor
  controller firmware 1.2). Idempotent and fast.
  *Accept:* reset → demo path → reset → demo path works twice in a row (covered by the
  e2e in T9 and a route test here).

- [x] **T9 · End-to-end demo test + polish**
  Playwright e2e for the full story against the in-memory store, using typed capture in
  place of the mic and the ingest API in place of the rig. Fix any copy that still
  says VoiceOS or overclaims (never imply Phylo detected a physical swap it was only
  told about). Write the README "Demo" section with the exact recording steps.
  *Accept:* `npm run e2e` passes headless. All checks green.
