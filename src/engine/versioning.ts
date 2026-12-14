import type {
  ComponentChange,
  ComponentVersions,
  Engineer,
  ProjectState,
} from "../types";

export interface TimestampContext {
  timestamp: string;
}

export interface CreationContext extends TimestampContext {
  id: string;
}

export class StateVersionConflictError extends Error {
  readonly code = "STATE_VERSION_CONFLICT" as const;

  constructor(expected: number, actual: number) {
    super(`Expected state version ${expected}, received ${actual}.`);
    this.name = "StateVersionConflictError";
  }
}

/** Stable error codes let API callers map validation failures without parsing text. */
export class EngineValidationError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "EngineValidationError";
  }
}

export function assertExpectedStateVersion(state: ProjectState, expected: number): void {
  if (expected !== state.stateVersion) {
    throw new StateVersionConflictError(expected, state.stateVersion);
  }
}

export function incrementVersion(version: number): number {
  if (!Number.isSafeInteger(version) || version < 0 || version === Number.MAX_SAFE_INTEGER) {
    throw new EngineValidationError("INVALID_VERSION", `Cannot increment version ${version}.`);
  }
  return version + 1;
}

/** Session guests are not stored in project state; the id carries the display name: "guest:Ada Lovelace". */
export const GUEST_PREFIX = "guest:";

export function guestId(name: string): string {
  return GUEST_PREFIX + name.trim().replace(/\s+/g, " ").slice(0, 60);
}

export function guestEngineer(id: string): Engineer | undefined {
  if (!id.startsWith(GUEST_PREFIX)) return undefined;
  const name = id.slice(GUEST_PREFIX.length);
  return name.trim() && name === name.trim() && name.length <= 60 ? { id, name, role: "Guest" } : undefined;
}

export function requireEngineer(state: ProjectState, engineerId: string): Engineer {
  const engineer = state.engineers.find((candidate) => candidate.id === engineerId) ?? guestEngineer(engineerId);
  if (!engineer) {
    throw new EngineValidationError("UNKNOWN_ENGINEER", `Unknown engineer: ${engineerId}.`);
  }
  return engineer;
}

export function assertTimestamp(context: TimestampContext): void {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(context.timestamp) ||
    !Number.isFinite(Date.parse(context.timestamp))
  ) {
    throw new EngineValidationError("INVALID_TIMESTAMP", "Supply an ISO 8601 UTC timestamp.");
  }
}

export function assertCreationContext(state: ProjectState, context: CreationContext): void {
  assertTimestamp(context);
  if (!context.id?.trim()) {
    throw new EngineValidationError("INVALID_ID", "A new commit or run requires an ID.");
  }
  if (
    state.commits.some((commit) => commit.id === context.id) ||
    state.testRuns.some((run) => run.id === context.id)
  ) {
    throw new EngineValidationError("DUPLICATE_ID", `ID already exists: ${context.id}.`);
  }
}

/** Keep every change for the audit log, but version each explicit component once. */
export function validateChanges(
  state: ProjectState,
  changes: readonly ComponentChange[],
  allowEmpty = false,
): string[] {
  if (!allowEmpty && changes.length === 0) {
    throw new EngineValidationError("EMPTY_CHANGES", "At least one component change is required.");
  }
  const knownIds = new Set(state.components.map((component) => component.id));
  const ids = new Set<string>();
  for (const change of changes) {
    if (!knownIds.has(change.componentId)) {
      throw new EngineValidationError("UNKNOWN_COMPONENT", `Unknown component: ${change.componentId}.`);
    }
    if (!change.action?.trim()) {
      throw new EngineValidationError("INVALID_CHANGE", "Each component change requires an action.");
    }
    ids.add(change.componentId);
  }
  return [...ids];
}

export function captureComponentVersions(
  state: ProjectState,
  componentIds: readonly string[],
): ComponentVersions {
  const versions = new Map(state.components.map((component) => [component.id, component.version]));
  return Object.fromEntries(componentIds.map((id) => {
    const version = versions.get(id);
    if (version === undefined) {
      throw new EngineValidationError("UNKNOWN_COMPONENT", `Unknown component: ${id}.`);
    }
    return [id, version];
  }));
}
