import type {
  AffectedNodes,
  CommitRequest,
  CommitResponse,
  CompleteTestRequest,
  ComponentChange,
  DependencyPath,
  ProjectState,
  SimulationResult,
  StartTestRequest,
  TestResponse,
} from "../types";

export interface TimestampContext {
  timestamp: string;
}

export interface CreationContext extends TimestampContext {
  id: string;
}

export type StateVersionConflictError = Error & { code: "STATE_VERSION_CONFLICT" };

// Contract placeholders. The engineering engine branch will implement these functions.
function unimplemented(): never {
  throw new Error("Phylo engine contract placeholder");
}

export function getAffectedNodes(
  _state: ProjectState,
  _componentIds: readonly string[],
): AffectedNodes {
  return unimplemented();
}

export function applyCommit(
  _state: ProjectState,
  _request: CommitRequest,
  _context: CreationContext,
): CommitResponse {
  return unimplemented();
}

export function simulateCommit(
  _state: ProjectState,
  _changes: readonly ComponentChange[],
): SimulationResult {
  return unimplemented();
}

export function startTest(
  _state: ProjectState,
  _request: StartTestRequest,
  _context: CreationContext,
): TestResponse {
  return unimplemented();
}

export function completeTest(
  _state: ProjectState,
  _request: CompleteTestRequest,
  _context: TimestampContext,
): TestResponse {
  return unimplemented();
}

export function explainDependency(
  _state: ProjectState,
  _sourceId: string,
  _targetId: string,
): DependencyPath | null {
  return unimplemented();
}
