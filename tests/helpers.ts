import type { CommitRequest, ComponentChange, ProjectState } from "../src/types";
import type { CreationContext } from "../src/engine/versioning";

export const timestamp = "2026-11-28T14:00:00.000Z";
export const laterTimestamp = "2026-11-28T14:15:00.000Z";

export function creation(id: string): CreationContext {
  return { id, timestamp };
}

export function changes(...componentIds: string[]): ComponentChange[] {
  return componentIds.map((componentId) => ({
    componentId, action: "replace", description: `Replaced ${componentId} in the pit.`,
  }));
}

export function commitRequest(state: ProjectState, ...componentIds: string[]): CommitRequest {
  return {
    engineerId: "engineer-alex",
    message: "Replace worn parts before the next match",
    reason: "Inspection found excessive mechanical play",
    changes: changes(...componentIds),
    expectedStateVersion: state.stateVersion,
  };
}

/** Freezing nested fixtures catches accidental writes as well as value changes. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
