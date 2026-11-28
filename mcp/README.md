# Phylo — VoiceOS integration (MCP server)

Voice-native engineering commits. An engineer says *"I replaced the front-left motor because the
bearings were damaged"*; VoiceOS calls this MCP server, which resolves the spoken component name
against live project state and posts an attributed engineering commit to the Phylo backend. Phylo
versions the component, propagates the change through the dependency graph and marks the downstream
verification tests stale.

This folder is a complete VoiceOS integration: manifest, MCP server and verification script.

## Files

| File | Purpose |
| --- | --- |
| `voiceos.integration.json` | VoiceOS manifest: runtime, setup fields, permissions, tool declarations, confirmation cards |
| `package.json` | Makes the folder self-contained: `bun install` here installs the MCP SDK and Zod |
| `server.ts` | MCP server. stdio by default (`local-mcp`), Streamable HTTP with `PHYLO_MCP_TRANSPORT=http` (`remote-mcp`) |
| `apiClient.ts` | HTTP client for the Phylo backend, following `docs/API.md` |
| `config.ts` | Environment configuration and engineer identity |
| `glance.ts` | VoiceOS result helpers (`glanceResult`, `jsonResult`, `errorResult`) |
| `tools/` | One module per MCP tool, plus `resolve.ts` (name → ID) and `context.ts` (identity, labels, error mapping) |
| `verify.ts` | Smoke test: real MCP handshake, manifest/tool parity, read-only fixtures |
| `walkthrough.ts` | End-to-end demo script driven by two engineers |
| `devBackendStub.mjs` | **Local test harness only.** In-memory stand-in for `src/app/api/*` until those routes land |
| `voiceos.integration.preview.json` | Preview fixtures for read-only tools |

## Setup

### Environment

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PHYLO_ENGINEER_ID` | **yes** | — | Identity every commit and test run is attributed to. Must exist in `GET /api/state` → `engineers[].id` |
| `PHYLO_API_BASE_URL` | no | `http://localhost:3000` | Where the Phylo Next.js app is running |
| `PHYLO_ENGINEER_NAME` | no | — | Display name, used only in spoken replies and glance cards |
| `PHYLO_API_TOKEN` | no | — | Sent as `Authorization: Bearer …` when the backend requires auth |
| `PHYLO_REQUEST_TIMEOUT_MS` | no | `10000` | Per-request timeout |
| `PHYLO_MCP_TRANSPORT` | no | `stdio` | `stdio` or `http` |
| `PHYLO_MCP_PORT` | no | `8787` | Port for `http` transport; endpoint is `/mcp` |

VoiceOS collects the first four as setup fields declared in the manifest, stores them encrypted and
injects them as environment variables with exactly these names. Nothing is hard-coded and no secret
is logged.

### Install into VoiceOS (the real integration)

1. Install **bun** (`curl -fsSL https://bun.sh/install | bash`). The manifest launches
   `bun server.ts`, which is the documented VoiceOS `local-mcp` pattern.
   If VoiceOS copies or you hand off this folder on its own, run `bun install` inside it first. The
   folder is self-contained: it imports only `@modelcontextprotocol/sdk` and `zod` at runtime, and the
   shared Phylo contracts are `import type` only, so they are erased before the server runs. Verified
   from a copy outside the repository.
2. Start the Phylo backend: `npm run dev` from the repository root (or point
   `PHYLO_API_BASE_URL` at a deployed instance).
3. In VoiceOS: **Settings → Agent Mode → Integrations → Install from folder**, and select this
   `mcp/` folder.
4. VoiceOS prompts for the setup fields. Enter your engineer ID from the Phylo roster.
5. Speak: *"What tests are still outstanding?"*
6. After any edit to this folder, press **Reload** on the integration to re-read the manifest and
   restart the server.

To run as a remote integration instead, serve Streamable HTTP and change the manifest runtime to
`{ "kind": "remote-mcp", "url": "https://your-host/mcp" }`:

```bash
PHYLO_MCP_TRANSPORT=http PHYLO_ENGINEER_ID=eng_a bun mcp/server.ts
```

### Manual path, when VoiceOS is unavailable

Everything is testable without the VoiceOS app, because the integration is a standard MCP server.

```bash
# 1. Dependencies (once, from the repository root)
npm ci

# 2. A backend to talk to — either the real app …
npm run dev                                    # http://localhost:3000
#    … or the local stub, until the API routes exist
node mcp/devBackendStub.mjs                    # http://localhost:4311

# 3. Smoke test: MCP handshake, manifest parity, read-only tools
PHYLO_API_BASE_URL=http://localhost:4311 PHYLO_ENGINEER_ID=eng_a bun mcp/verify.ts

# 4. The whole demo script, two engineers, all eight tools
node mcp/devBackendStub.mjs &                  # fresh state
bun mcp/walkthrough.ts

# 5. Drive tools by hand with the MCP Inspector
PHYLO_API_BASE_URL=http://localhost:4311 PHYLO_ENGINEER_ID=eng_a \
  npx @modelcontextprotocol/inspector bun mcp/server.ts

# 6. Validate the manifest against the VoiceOS schema (needs network/registry access)
bunx @voiceos/integration-sdk validate mcp/voiceos.integration.json
```

`npx tsx` works anywhere `bun` is used, if bun is not installed:
`PHYLO_ENGINEER_ID=eng_a npx tsx mcp/server.ts`.

## Tools

Read-only tools execute immediately. Acting tools declare a confirmation card, so VoiceOS shows an
editable card before anything is written.

| Tool | Kind | Spoken trigger |
| --- | --- | --- |
| `list_components` | read-only | *"What components are on the drivetrain?"* |
| `get_project_state` | read-only | *"How is the robot doing?"* |
| `get_pending_tests` | read-only | *"What tests are still outstanding?"* |
| `get_commit_history` | read-only | *"What changed since my last shift?"* |
| `simulate_changes` | read-only | *"What happens if I replace the battery?"* |
| `commit_changes` | **writes** | *"I replaced both front motors."* |
| `start_test` | **writes** | *"Start drivetrain calibration."* |
| `complete_test` | **writes** | *"The drivetrain calibration passed."* |

### Rules the tools enforce

- **IDs are never guessed.** Every spoken component, test, engineer and run name is resolved against
  live project state. An ambiguous phrase (*"the motor"* with two motors) records nothing and returns
  the candidates for the agent to ask about. Resolution order is exact ID, exact name, then
  all-tokens-match; a tie at the winning tier is ambiguous, never a coin flip.
- **Identity comes from configuration, not from the model.** `engineerId` is not a tool argument, so
  the voice agent cannot choose or be talked into an author. A `PHYLO_ENGINEER_ID` that is not on the
  project roster can read, but cannot commit or run tests.
- **Hypotheticals never mutate.** `simulate_changes` is the only change-shaped read-only tool, and
  its description routes conditional phrasing to it. It returns `stateMutated: false`.
- **Compound commands are one commit.** *"I replaced both front motors"* resolves to two
  `ComponentChange` entries in a single `CommitRequest`, so the history matches what was said.
- **Conflicts are never retried silently.** Every write reads `stateVersion` and sends it as
  `expectedStateVersion`. On `409 STATE_VERSION_CONFLICT` the tool reports what changed, says nothing
  was recorded, and tells the agent to ask the engineer before trying again — exactly one write
  attempt per spoken command.
- **A conflicting test result is reported as such.** When `complete_test` comes back with
  `status: "conflict"`, the payload carries `validForCurrentConfiguration: false`, the components that
  changed mid-run, and a narration line, so the agent cannot report a clean pass.
- **Failures are data, not crashes.** Unreachable backend, unknown names, closed runs and bad
  timestamps all return a structured `isError` result with a `nextStep` for the agent.

Every result carries both model-facing JSON and a 1–3 block glance card, per the VoiceOS result-card
contract.

## Verification

```
bun mcp/verify.ts        → 32/32 checks (no backend) · 39/39 checks (with a backend)
bun mcp/walkthrough.ts   → 37/37 assertions
npx tsc --noEmit         → clean
npm run build            → clean (repository build, TypeScript included)
```

Both suites also pass from a copy of this folder outside the repository, after `bun install`.

The walkthrough covers the `AGENTS.md` demo end to end: Engineer A starts drivetrain calibration,
Engineer B replaces the front-left motor by voice, the motor version increments, the downstream test
goes stale while `Arm Repeatability` stays valid, Engineer A reports a pass, and Phylo answers with a
conflict instead of a pass.

## Platform findings

- **No VoiceOS API key exists.** Integrations are not credentialed: a folder is installed locally and
  VoiceOS launches it over stdio. The manifest's `auth` block is for *our* upstream secret
  (`PHYLO_API_TOKEN`), which VoiceOS collects from the engineer and injects as an env var.
- **VoiceOS does not document speaker identification.** There is no documented API for identifying
  *which* engineer is speaking, and no per-user identity is passed to tools. Per `AGENTS.md`
  ("only use voice-based identification if VoiceOS reliably supports it"), attribution therefore uses
  the configured `PHYLO_ENGINEER_ID`: one installed integration per engineer, which is how the
  runtime works anyway, since the server runs on that engineer's machine. No biometric or
  voice-matching behaviour is invented anywhere in this folder.
- **Fast intents are not declared.** They are optional, and the literal manifest shape for
  `utterances`/`slots` localization is not pinned down in the public docs. Normal tool routing covers
  every demo utterance. If added later, only read-only tools should get the fast path — a mutating
  intent would skip the clarification step that keeps commits honest.
- **The `hosted` runtime is unavailable** (reserved for the VoiceOS App Store backend), so this is
  `local-mcp`, with `remote-mcp` supported by the same server.

## Coordination

Open items with other branches, none of which block this folder:

1. **Backend (Dev 4):** whether `/api/*` requires auth. `PHYLO_API_TOKEN` is wired as a bearer token
   and simply omitted when unset.
2. **Backend (Dev 4):** engineer IDs in the seeded roster, so installed integrations can be
   configured. The stub uses `eng_a` and `eng_b`.
3. **Engine (Dev 2):** `docs/ENGINE.md` flags that `TestRun` has no field for the reported pass/fail
   on a conflicting run. `complete_test` sends `result` per the contract and reports the run status it
   gets back; if the engine starts retaining the reported outcome under a new field, this tool should
   surface it instead of echoing the request.
4. **Engine (Dev 2):** which components count as "relevant" for a run snapshot (direct upstream vs.
   full transitive closure). The tools only display what the backend returns, so either choice works.
