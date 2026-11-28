import { describe, expect, expectTypeOf, it } from "vitest";
import {
  applyCommit, completeTest, explainDependency, getAffectedNodes, getReportedTestResult,
  simulateCommit, startTest, type CreationContext, type TimestampContext,
} from "../src/engine";
import type {
  AffectedNodes, CommitRequest, CommitResponse, CompleteTestRequest, ComponentChange,
  DependencyPath, ProjectState, SimulationResult, StartTestRequest, TestResponse,
} from "../src/types";
import { createInitialProjectState } from "../src/data/robot";
import { changes, commitRequest, creation, laterTimestamp } from "./helpers";

describe("public engine integration contract", () => {
  it("exports all six functions with exactly the agreed input and return types", () => {
    expectTypeOf(getAffectedNodes).toEqualTypeOf<(state: ProjectState, ids: readonly string[]) => AffectedNodes>();
    expectTypeOf(applyCommit).toEqualTypeOf<(state: ProjectState, request: CommitRequest, context: CreationContext) => CommitResponse>();
    expectTypeOf(simulateCommit).toEqualTypeOf<(state: ProjectState, changes: readonly ComponentChange[]) => SimulationResult>();
    expectTypeOf(startTest).toEqualTypeOf<(state: ProjectState, request: StartTestRequest, context: CreationContext) => TestResponse>();
    expectTypeOf(completeTest).toEqualTypeOf<(state: ProjectState, request: CompleteTestRequest, context: TimestampContext) => TestResponse>();
    expectTypeOf(explainDependency).toEqualTypeOf<(state: ProjectState, source: string, target: string) => DependencyPath | null>();
  });

  it("runs the complete hackathon scenario across serialized API snapshots", () => {
    const initial = createInitialProjectState();
    const started = startTest(initial, {
      action: "start", testId: "drivetrain-calibration", engineerId: "engineer-priya", expectedStateVersion: 0,
    }, creation("demo-run"));
    const committed = applyCommit(JSON.parse(JSON.stringify(started.state)) as ProjectState,
      commitRequest(started.state, "front-left-motor"), creation("demo-commit"));
    const finished = completeTest(JSON.parse(JSON.stringify(committed.state)) as ProjectState, {
      action: "complete", runId: "demo-run", engineerId: "engineer-priya", result: "passed",
      expectedStateVersion: committed.state.stateVersion,
    }, { timestamp: laterTimestamp });
    const persisted = JSON.parse(JSON.stringify(finished.state)) as ProjectState;
    expect(persisted.testRuns[0].status).toBe("conflict");
    expect(getReportedTestResult(persisted.testRuns[0])).toBe("passed");
    expect(persisted.testRuns[0].conflictingComponentIds).toEqual(["front-left-motor"]);
    expect(persisted.tests.find((test) => test.id === "arm-repeatability")!.status).toBe("valid");
    const beforeSimulation = JSON.stringify(persisted);
    expect(simulateCommit(persisted, changes("front-right-motor")).estimatedRetestMinutes).toBe(27);
    expect(JSON.stringify(persisted)).toBe(beforeSimulation);
    expect(persisted.revision).toBe(1);
    expect(persisted.stateVersion).toBe(3);
  });

  it("reads legacy results without inventing an unrecorded result for old conflicts", () => {
    const state = createInitialProjectState();
    const { run } = startTest(state, {
      action: "start", testId: "drivetrain-calibration", engineerId: "engineer-priya", expectedStateVersion: 0,
    }, creation("legacy-run"));
    expect(getReportedTestResult(run)).toBeUndefined();
    expect(getReportedTestResult({ ...run, status: "passed" })).toBe("passed");
    expect(getReportedTestResult({ ...run, status: "failed" })).toBe("failed");
    expect(getReportedTestResult({ ...run, status: "conflict" })).toBeUndefined();
  });
});
