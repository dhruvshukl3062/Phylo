# Architecture notes

Working notes for the in-app capture plan (`phylo-agent-kit/PLAN.md`). Contracts live in
[API.md](API.md) and [ENGINE.md](ENGINE.md); this file records how the pieces fit and
which commands every task must pass.

## Checks

Run all three before committing a task. After T9, also run the e2e.

```bash
npx tsc --noEmit
npm test            # vitest, memory store, no network
npm run build       # next build --webpack
npm run e2e         # Playwright, starts its own server on the memory store
```

Anything that writes state while developing must use `PHYLO_STORE=memory`. `.env.local`
points at a Supabase row the whole team shares, and `POST /api/reset` or a test commit
against it changes what teammates see.

## Stack

| Concern | Where |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript 7, Tailwind 4 |
| Shared contracts | `src/types/index.ts` |
| Engine (pure, deterministic, no I/O) | `src/engine/` |
| Seed robot | `src/data/robot.ts` (16 components, 10 tests, 4 engineers) |
| Persistence | `src/lib/store.ts`: Supabase `projects(id, state jsonb, state_version)` or an in-process memory store |
| HTTP plumbing | `src/lib/api.ts`: zod schemas, engineer authorization, `mutate()` |
| Routes | `src/app/api/{state,commits,simulate,tests,reset}/route.ts` |
| Client state | `src/hooks/useProjectState.ts` polls `GET /api/state` every 1.5 s |
| Dashboard | `src/components/dashboard/` (`Dashboard.tsx` owns layout and actions) |
| 3D twin and graph | `src/components/visualization/` (three, React Flow, dagre) |
| Local projects | `src/components/projects/`: browser-stored projects that run the engine client-side through the same `UseProjectStateResult` interface |
| MCP adapter | `mcp/`: a separate package that calls the HTTP API. Owned by a teammate, out of scope |

## Data model

- `ProjectState` is one JSON document: `components`, `dependencies`, `tests`, `testRuns`,
  `commits`, `engineers`, plus two counters.
- `revision` counts engineering commits (seed is r0, first commit makes r1).
  `stateVersion` counts every mutation and is the optimistic-concurrency token.
- A component has an integer `version` that the engine increments once per commit that
  names it.
- A commit stores author, message, reason, source, the changes, before/after versions
  and the affected component and test ids computed by BFS over `dependencies`.
- A test run snapshots the versions of every upstream component at start. On completion
  the engine compares the snapshot with current versions. Any difference makes the run
  `conflict`: the reported result is kept on the run, and the test stays stale.
- Every mutation goes read → authorize → engine → conditional write
  (`UPDATE … WHERE state_version = expected`). A lost race returns `409`.

## VoiceOS touchpoints (before T1)

| File | What |
| --- | --- |
| `src/types/index.ts` | `CommitSource = "voice" \| "dashboard"`, comment about the voice badge |
| `src/lib/api.ts` | `commitSchema.source` enum |
| `src/components/dashboard/Activity.tsx` | `VoiceBadge` renders the literal "VoiceOS" |
| `src/components/dashboard/Dashboard.tsx` | uses `VoiceBadge`; commits with `source: "dashboard"` |
| `src/components/dashboard/lib.ts` | `commitSource()` and its comment |
| `src/app/globals.css` | `--color-voice` |
| `.env.example`, `supabase/README.md` | "MCP/VoiceOS" wording for engineer tokens |
| `docs/API.md` | describes `source` and the voice badge |
| `docs/brag-demo-prompt.md` | demo script built around VoiceOS Agent Mode |
| `AGENTS.md` | lists VoiceOS as a core feature and in the stack |
| `mcp/**` | the VoiceOS integration manifest and MCP server (left as is) |

There are no VoiceOS routes, webhooks or environment variables in the app itself. The
only runtime coupling is the `source` value on a commit.
