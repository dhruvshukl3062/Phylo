import type {
  CompleteTestRequest, ProjectState, StartTestRequest, TestResponse, TestResult, TestRun,
} from "../types";
import { getUpstreamComponentIds } from "./graph";
import { getConflictingComponentIds } from "./conflicts";
import {
  assertCreationContext,
  assertExpectedStateVersion,
  assertTimestamp,
  captureComponentVersions,
  EngineValidationError,
  incrementVersion,
  requireEngineer,
  type CreationContext,
  type TimestampContext,
} from "./versioning";

/** A finished run: the reported result and completion time are always present. */
export interface CompletedTestRun extends TestRun {
  result: TestResult;
  completedAt: string;
}

/** Access results through the shared TestRun type, including after JSON persistence. */
export function getReportedTestResult(run: TestRun): TestResult | undefined {
  if ("result" in run && (run.result === "passed" || run.result === "failed")) {
    return run.result;
  }
  // Runs created before the extension still encode non-conflicting results in status.
  return run.status === "passed" || run.status === "failed" ? run.status : undefined;
}

export function startTest(
  state: ProjectState,
  request: StartTestRequest,
  context: CreationContext,
): TestResponse {
  assertExpectedStateVersion(state, request.expectedStateVersion);
  if (request.action !== "start") {
    throw new EngineValidationError("INVALID_ACTION", "Test start requires action: start.");
  }
  requireEngineer(state, request.engineerId);
  assertCreationContext(state, context);
  const componentIds = getUpstreamComponentIds(state, request.testId);
  if (state.testRuns.some((run) => run.testId === request.testId && run.status === "running")) {
    throw new EngineValidationError("TEST_ALREADY_RUNNING", `Test is already running: ${request.testId}.`);
  }
  const run: TestRun = {
    id: context.id,
    testId: request.testId,
    engineerId: request.engineerId,
    startedAt: context.timestamp,
    startedRevision: state.revision,
    ...(request.source ? { source: request.source } : {}),
    componentVersions: captureComponentVersions(state, componentIds),
    status: "running",
  };
  return {
    state: {
      ...state,
      stateVersion: incrementVersion(state.stateVersion),
      tests: state.tests.map((test) => test.id === request.testId ? { ...test, status: "pending" } : test),
      testRuns: [...state.testRuns, run],
    },
    run,
  };
}

export function completeTest(
  state: ProjectState,
  request: CompleteTestRequest,
  context: TimestampContext,
): TestResponse {
  assertExpectedStateVersion(state, request.expectedStateVersion);
  if (request.action !== "complete" || (request.result !== "passed" && request.result !== "failed")) {
    throw new EngineValidationError("INVALID_RESULT", "Test completion requires a passed or failed result.");
  }
  requireEngineer(state, request.engineerId);
  assertTimestamp(context);
  const activeRun = state.testRuns.find((run) => run.id === request.runId);
  if (!activeRun) {
    throw new EngineValidationError("UNKNOWN_TEST_RUN", `Unknown test run: ${request.runId}.`);
  }
  if (activeRun.status !== "running") {
    throw new EngineValidationError("TEST_ALREADY_COMPLETED", `Run is already completed: ${request.runId}.`);
  }
  if (!state.tests.some((test) => test.id === activeRun.testId)) {
    throw new EngineValidationError("UNKNOWN_TEST", `Unknown verification test: ${activeRun.testId}.`);
  }
  if (Date.parse(context.timestamp) < Date.parse(activeRun.startedAt)) {
    throw new EngineValidationError("INVALID_TIMESTAMP", "A test cannot complete before it starts.");
  }
  const conflictingComponentIds = getConflictingComponentIds(state, activeRun.componentVersions);
  const hasConflict = conflictingComponentIds.length > 0;
  const run: CompletedTestRun = {
    ...activeRun,
    componentVersions: { ...activeRun.componentVersions },
    completedAt: context.timestamp,
    completedRevision: state.revision,
    result: request.result,
    status: hasConflict ? "conflict" : request.result,
    ...(hasConflict ? { conflictingComponentIds } : {}),
  };
  return {
    state: {
      ...state,
      stateVersion: incrementVersion(state.stateVersion),
      testRuns: state.testRuns.map((candidate) => candidate.id === run.id ? run : candidate),
      tests: state.tests.map((test) => {
        if (test.id !== run.testId) return test;
        if (hasConflict) {
          // A late conflicting run cannot replace a newer valid result or its snapshot.
          return test.status === "pending" ? { ...test, status: "stale" } : test;
        }
        return {
          ...test,
          status: request.result === "passed" ? "valid" : "failed",
          verifiedVersions: request.result === "passed"
            ? { ...run.componentVersions }
            : test.verifiedVersions,
        };
      }),
    },
    run,
  };
}
