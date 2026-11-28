# Phylo engine contracts

The engine exports named functions from [src/engine/index.ts](../src/engine/index.ts). Domain models are in [src/types/index.ts](../src/types/index.ts).

| Function | Inputs | Return |
| --- | --- | --- |
| `getAffectedNodes` | `state: ProjectState`, `componentIds: readonly string[]` | `AffectedNodes` · `{ affectedComponentIds: string[], affectedTestIds: string[] }` |
| `applyCommit` | `state: ProjectState`, `request: CommitRequest`, `context: CreationContext` | `CommitResponse` · `{ state: ProjectState, commit: EngineeringCommit }` |
| `simulateCommit` | `state: ProjectState`, `changes: readonly ComponentChange[]` | `SimulationResult` |
| `startTest` | `state: ProjectState`, `request: StartTestRequest`, `context: CreationContext` | `TestResponse` · `{ state: ProjectState, run: TestRun }` |
| `completeTest` | `state: ProjectState`, `request: CompleteTestRequest`, `context: TimestampContext` | `TestResponse` · `{ state: ProjectState, run: TestRun }` |
| `explainDependency` | `state: ProjectState`, `sourceId: string`, `targetId: string` | `DependencyPath \| null` |

`CreationContext` is `{ id: string, timestamp: string }`. Its ID identifies the new commit or test run. `TimestampContext` is `{ timestamp: string }`. Completion uses the existing run ID. Callers supply generated IDs and ISO 8601 UTC timestamps. The engine is synchronous and deterministic for the same inputs. It performs no I/O or ID or timestamp generation.

## Graph and versions

- Component and verification test IDs share one namespace and must be globally unique within the project. Each edge points from an upstream component to a downstream dependent component or verification test.
- `getAffectedNodes` includes the input components and all reachable downstream components and tests. Each affected ID appears once in its list.
- A `DependencyPath` is an ordered `string[]` of node IDs, including the source and target. `explainDependency` returns one directed path, or `null` when no directed path exists. `SimulationResult` combines the affected IDs, `estimatedRetestMinutes`, and `dependencyPaths` in the same path format.
- `ComponentVersions` is a sparse map from component ID to numeric version. A commit's `beforeVersions` and `afterVersions` capture versions for its modified components. Its `author` is the engineer snapshot for the commit. `Engineer.role`, `Component.category`, and `ComponentChange.action` are strings.

## State transitions

- Every successful commit, test start, and test completion returns a new `ProjectState` and increments `stateVersion` by one. Only a successful engineering commit increments `revision` by one. The commit stores the resulting revision. Engine calls leave their input state untouched.
- Every mutation compares `expectedStateVersion` with the input state's `stateVersion`. A mismatch throws a `StateVersionConflictError` (an `Error` with `code: "STATE_VERSION_CONFLICT"`) and produces no state transition. The [HTTP contract](API.md) covers the backend's atomic write check and the `409` response.
- Test start snapshots the relevant component versions. Test completion compares that snapshot with the current versions. If any relevant version changed, the completed run has `status: "conflict"` and lists the changed IDs in `conflictingComponentIds`. This run cannot validate the current configuration. The requested `TestRun` shape has no separate field for the reported pass or fail on a conflicting run. Agree on where to retain it before implementing test completion.
- Simulation computes projected impact without mutating project data or changing either counter.

The current engine exports are typed placeholders. Each throws until the engineering engine branch implements it.
