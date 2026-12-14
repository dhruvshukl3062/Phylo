/**
 * Synchronous, deterministic engine API. IDs and UTC timestamps come from callers.
 * The backend must atomically compare expectedStateVersion when persisting a state.
 * Persist complete runs, including their additive result field; use
 * getReportedTestResult to read that field through the unchanged shared TestRun type.
 */
export { getAffectedNodes, explainDependency } from "./graph";
export { applyCommit } from "./commits";
export { simulateCommit } from "./simulation";
export { recordTelemetry, dismissDraft, type TelemetryResult } from "./telemetry";
export { startTest, completeTest, getReportedTestResult, type CompletedTestRun } from "./verification";
export {
  StateVersionConflictError,
  guestEngineer,
  guestId,
  EngineValidationError,
  type CreationContext,
  type TimestampContext,
} from "./versioning";
