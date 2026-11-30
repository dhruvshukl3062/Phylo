import type { CommitRequest, CommitResponse, EngineeringCommit, ProjectState } from "../types";
import { getAffectedNodes } from "./graph";
import {
  assertCreationContext,
  assertExpectedStateVersion,
  captureComponentVersions,
  EngineValidationError,
  incrementVersion,
  requireEngineer,
  validateChanges,
  type CreationContext,
} from "./versioning";

export function applyCommit(
  state: ProjectState,
  request: CommitRequest,
  context: CreationContext,
): CommitResponse {
  assertExpectedStateVersion(state, request.expectedStateVersion);
  const author = requireEngineer(state, request.engineerId);
  assertCreationContext(state, context);
  if (!request.message?.trim()) {
    throw new EngineValidationError("INVALID_COMMIT", "A commit message is required.");
  }
  const changedIds = validateChanges(state, request.changes);
  const impact = getAffectedNodes(state, changedIds);
  const beforeVersions = captureComponentVersions(state, changedIds);
  const afterVersions = Object.fromEntries(
    changedIds.map((id) => [id, incrementVersion(beforeVersions[id]!)]),
  );
  const changed = new Set(changedIds);
  const stale = new Set(impact.affectedTestIds);
  const revision = incrementVersion(state.revision);
  const commit: EngineeringCommit = {
    id: context.id,
    revision,
    author: { ...author },
    message: request.message,
    ...(request.reason !== undefined ? { reason: request.reason } : {}),
    ...(request.source !== undefined ? { source: request.source } : {}),
    ...(request.transcript !== undefined ? { transcript: request.transcript } : {}),
    timestamp: context.timestamp,
    changes: request.changes.map((change) => ({ ...change })),
    ...impact,
    beforeVersions,
    afterVersions,
  };
  return {
    state: {
      ...state,
      revision,
      stateVersion: incrementVersion(state.stateVersion),
      components: state.components.map((component) => changed.has(component.id)
        ? { ...component, version: afterVersions[component.id]! }
        : component),
      tests: state.tests.map((test) => stale.has(test.id) ? { ...test, status: "stale" } : test),
      commits: [...state.commits, commit],
    },
    commit,
  };
}
