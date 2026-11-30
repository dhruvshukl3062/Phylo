# Phylo API contracts

Requests and responses use JSON. The shared models and payloads are exported from [src/types/index.ts](../src/types/index.ts). These contracts specify the routes for implementation by the backend branch.

| Route | Request body | Success response |
| --- | --- | --- |
| `GET /api/state` | None | `StateResponse` · `{ state: ProjectState }` |
| `POST /api/commits` | `CommitRequest` | `CommitResponse` · `{ state: ProjectState, commit: EngineeringCommit }` |
| `POST /api/commits/draft` | `DraftRequest` · `{ text, selectedComponentId?, engineerId, source? }` | `DraftResponse` · `{ draft: CommitDraft }` |
| `POST /api/simulate` | `SimulateRequest` · `{ changes: ComponentChange[] }` | `SimulationResponse` · `{ simulation: SimulationResult }` |
| `POST /api/tests` | `TestRequest` · `StartTestRequest` or `CompleteTestRequest` | `TestResponse` · `{ state: ProjectState, run: TestRun }` |

- `CommitRequest` requires `engineerId`, `message`, `changes`, and `expectedStateVersion`. `reason` is optional. `source` is optional and, when present, is one of `"voice"`, `"typed"`, `"rig"`, `"firmware"` or `"manual"`; the engine copies it onto the stored `EngineeringCommit.source`, which the dashboard shows as a source badge. The legacy value `"dashboard"` is accepted and stored as `"manual"`. The MCP server sends `"voice"`.
- `POST /api/commits/draft` turns an engineer's spoken or typed description into a `CommitDraft` and writes nothing. A selected component overrides whatever the words name. `draft.componentId` is `null` when no single component is identified, and the engineer picks one. With `ANTHROPIC_API_KEY` set the server asks Claude, constrained to the project's component ids, and falls back to the deterministic matcher in `src/lib/capture/matcher.ts` on a missing key, timeout, error or unusable answer. Confirming a draft is an ordinary `POST /api/commits`; pass the draft's `transcript` so it is kept on the commit.
- `StartTestRequest` requires `action: "start"`, `testId`, `engineerId`, and `expectedStateVersion`.
- `CompleteTestRequest` requires `action: "complete"`, `runId`, `engineerId`, `result: "passed" | "failed"`, and `expectedStateVersion`.
- Simulation is read-only and requires no `expectedStateVersion`.

Errors use `ApiError`, with the body `{ error: string, code: string }`. A concurrent state-version mismatch returns HTTP `409` with code `STATE_VERSION_CONFLICT`. The backend must enforce the expected version atomically when writing the new state so concurrent requests cannot both succeed against the same version.

A test completion that records a run with `status: "conflict"` is a successful mutation and returns the normal success payload. It represents a change to relevant component versions during the run. The `409` status above represents rejection of the write because the expected project state version is out of date.

## `useProjectState()`

The dashboard uses the named export `useProjectState` from [src/hooks/useProjectState.ts](../src/hooks/useProjectState.ts). `UseProjectStateResult` exposes these fields and methods.

| Member | Type or signature |
| --- | --- |
| `state` | `ProjectState \| null` |
| `loading` | `boolean` |
| `error` | `ApiError \| null` |
| `refresh` | `() => Promise<ProjectState>` |
| `commitChanges` | `(request: Omit<CommitRequest, "expectedStateVersion">) => Promise<CommitResponse>` |
| `simulateChanges` | `(changes: ComponentChange[]) => Promise<SimulationResult>` |
| `startTest` | `(request: Omit<StartTestRequest, "action" \| "expectedStateVersion">) => Promise<TestResponse>` |
| `completeTest` | `(request: Omit<CompleteTestRequest, "action" \| "expectedStateVersion">) => Promise<TestResponse>` |

`state` is `null` until the first snapshot is available. `loading` indicates a state fetch in progress, including a refresh. `error` exposes the latest operation error. The hook adds the matching test `action` and uses the displayed snapshot's `stateVersion` at invocation as `expectedStateVersion`. A mutation requires a loaded snapshot. Successful refreshes and mutations update the hook's snapshot from the response. Simulations return the simulation result without replacing that snapshot. Failed operations reject their promises and expose the error through `error`.

The current hook is a typed placeholder. Its operations reject until the backend branch implements them.
