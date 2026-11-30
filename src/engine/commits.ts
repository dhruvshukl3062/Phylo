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
  const pending = state.pendingDrafts ?? [];
  const draft = request.draftId === undefined ? undefined : pending.find((candidate) => candidate.id === request.draftId);
  if (request.draftId !== undefined) {
    if (!draft) throw new EngineValidationError("UNKNOWN_DRAFT", `No pending draft: ${request.draftId}.`);
    if (!draft.componentId || !changedIds.includes(draft.componentId)) {
      throw new EngineValidationError("DRAFT_MISMATCH", "The commit must change the component the draft was raised for.");
    }
  }
  // A firmware commit is one raised by device telemetry. Without the draft it would claim evidence it does not have.
  if (request.source === "firmware" && !draft) {
    throw new EngineValidationError("INVALID_SOURCE", "Source \"firmware\" requires the pending telemetry draft it confirms (draftId).");
  }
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
    ...(draft ? { source: "firmware" as const } : request.source !== undefined ? { source: request.source } : {}),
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
      components: state.components.map((component) => {
        if (!changed.has(component.id)) return component;
        // Confirming a telemetry draft records what the device reported, so it is not raised again.
        const detected = draft?.componentId === component.id ? draft.detected : undefined;
        return {
          ...component,
          version: afterVersions[component.id]!,
          ...(detected?.firmware ? { firmwareVersion: detected.firmware.to } : {}),
          ...(detected?.serial ? { serial: detected.serial.to } : {}),
        };
      }),
      ...(draft ? { pendingDrafts: pending.filter((candidate) => candidate !== draft) } : {}),
      tests: state.tests.map((test) => stale.has(test.id) ? { ...test, status: "stale" } : test),
      commits: [...state.commits, commit],
    },
    commit,
  };
}
