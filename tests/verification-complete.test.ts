import { describe, expect, it } from "vitest";
import { completeTest, startTest, applyCommit, StateVersionConflictError } from "../src/engine";
import { createInitialProjectState } from "../src/data/robot";
import { commitRequest, creation, deepFreeze, laterTimestamp } from "./helpers";
import type { CompleteTestRequest, ProjectState, StartTestRequest } from "../src/types";

function startRequest(state: ProjectState, testId = "drivetrain-calibration"): StartTestRequest {
  return { action: "start", testId, engineerId: "engineer-priya", expectedStateVersion: state.stateVersion };
}

function completion(state: ProjectState, result: "passed" | "failed" = "passed", runId = "run-1"): CompleteTestRequest {
  return { action: "complete", runId, engineerId: "engineer-priya", result, expectedStateVersion: state.stateVersion };
}

function running(): ProjectState {
  const state = createInitialProjectState();
  return startTest(state, startRequest(state), creation("run-1")).state;
}

describe("completing verification", () => {
  it("records a passing result and validates exactly the captured configuration", () => {
    const state = deepFreeze(running());
    const before = structuredClone(state);
    const { run, state: next } = completeTest(state, completion(state), { timestamp: laterTimestamp });
    expect(run).toMatchObject({
      id: "run-1", status: "passed", result: "passed", completedAt: laterTimestamp,
    });
    expect(run.componentVersions).toEqual(state.testRuns[0].componentVersions);
    expect(run.conflictingComponentIds).toBeUndefined();
    expect(next.tests.find((test) => test.id === run.testId)).toMatchObject({
      status: "valid", verifiedVersions: run.componentVersions,
    });
    expect(next.stateVersion).toBe(2);
    expect(next.revision).toBe(0);
    expect(next.testRuns).toEqual([run]);
    expect(next.testRuns).toHaveLength(1);
    expect(state).toEqual(before);
  });

  it("records a failed result while preserving the previous successful verification snapshot", () => {
    const initial = createInitialProjectState();
    const committed = applyCommit(initial, commitRequest(initial, "front-left-motor"), creation("commit-1")).state;
    const state = startTest(committed, startRequest(committed), creation("run-1")).state;
    const { run, state: next } = completeTest(state, completion(state, "failed"), { timestamp: laterTimestamp });
    expect(run).toMatchObject({ status: "failed", result: "failed" });
    expect(run.componentVersions["front-left-motor"]).toBe(2);
    const test = next.tests.find((candidate) => candidate.id === run.testId)!;
    expect(test.status).toBe("failed");
    expect(test.verifiedVersions["front-left-motor"]).toBe(1);
  });

  it.each(["passed", "failed"] as const)("retains a reported %s as a conflicting historical result", (result) => {
    const started = running();
    const state = applyCommit(started, commitRequest(started, "front-left-motor"), creation("commit-1")).state;
    const before = structuredClone(state);
    const { run, state: next } = completeTest(deepFreeze(state), completion(state, result), { timestamp: laterTimestamp });
    expect(run).toMatchObject({
      status: "conflict", result, conflictingComponentIds: ["front-left-motor"], completedAt: laterTimestamp,
    });
    expect(run.componentVersions["front-left-motor"]).toBe(1);
    expect(next.components.find((component) => component.id === "front-left-motor")!.version).toBe(2);
    expect(next.tests.find((test) => test.id === run.testId)!.status).toBe("stale");
    expect(next.tests.find((test) => test.id === run.testId)!.verifiedVersions["front-left-motor"]).toBe(1);
    expect(next.stateVersion).toBe(3);
    expect(next.revision).toBe(1);
    expect(next.commits).toEqual(state.commits);
    expect(state).toEqual(before);
  });

  it("detects changes to indirect upstream components without reporting unchanged downstream versions", () => {
    const started = running();
    const state = applyCommit(started, commitRequest(started, "battery", "motor-controller"), creation("commit-1")).state;
    const { run } = completeTest(state, completion(state), { timestamp: laterTimestamp });
    expect(new Set(run.conflictingComponentIds)).toEqual(new Set(["battery", "motor-controller"]));
    expect(run.conflictingComponentIds).not.toContain("drivetrain");
  });

  it("allows successful completion after unrelated arm or sensor changes", () => {
    const started = running();
    const state = applyCommit(started, commitRequest(started, "robotic-arm", "camera"), creation("commit-1")).state;
    const { run, state: next } = completeTest(state, completion(state), { timestamp: laterTimestamp });
    expect(run.status).toBe("passed");
    expect(run.conflictingComponentIds).toBeUndefined();
    expect(next.tests.find((test) => test.id === run.testId)!.status).toBe("valid");
    expect(next.tests.find((test) => test.id === "arm-repeatability")!.status).toBe("stale");
    expect(next.tests.find((test) => test.id === "navigation-localization")!.status).toBe("stale");
  });

  it("preserves a newer valid snapshot when an older externally retained run conflicts", () => {
    const started = running();
    const state = applyCommit(started, commitRequest(started, "front-left-motor"), creation("commit-1")).state;
    const test = state.tests.find((candidate) => candidate.id === "drivetrain-calibration")!;
    // Models imported history containing an older active run and a newer valid result.
    test.status = "valid";
    test.verifiedVersions = { ...test.verifiedVersions, "front-left-motor": 2 };
    const { run, state: next } = completeTest(state, completion(state), { timestamp: laterTimestamp });
    expect(run.status).toBe("conflict");
    expect(next.tests.find((candidate) => candidate.id === test.id)).toEqual(test);
  });

  it("makes a pending test stale if its component versions changed outside the commit entry point", () => {
    const state = running();
    state.components.find((component) => component.id === "front-left-motor")!.version += 1;
    const { state: next } = completeTest(state, completion(state), { timestamp: laterTimestamp });
    expect(next.tests.find((test) => test.id === "drivetrain-calibration")!.status).toBe("stale");
  });

  it("retains all run and commit history across a conflict and a successful retest", () => {
    const started = running();
    const committed = applyCommit(started, commitRequest(started, "front-left-motor"), creation("commit-1"));
    const conflicted = completeTest(committed.state, completion(committed.state), { timestamp: laterTimestamp });
    const restarted = startTest(conflicted.state, startRequest(conflicted.state), {
      id: "run-2", timestamp: "2026-11-28T14:16:00.000Z",
    });
    const finished = completeTest(restarted.state, completion(restarted.state, "passed", "run-2"), {
      timestamp: "2026-11-28T14:28:00.000Z",
    });
    expect(finished.state.testRuns).toEqual([conflicted.run, finished.run]);
    expect(finished.state.commits).toEqual([committed.commit]);
    expect(finished.state.revision).toBe(1);
    expect(finished.state.stateVersion).toBe(5);
    expect(finished.state.tests.find((test) => test.id === "drivetrain-calibration")!).toMatchObject({
      status: "valid", verifiedVersions: { "front-left-motor": 2 },
    });
    expect(conflicted.run.componentVersions["front-left-motor"]).toBe(1);
    expect(finished.run.componentVersions["front-left-motor"]).toBe(2);
    expect(conflicted.state.testRuns).toHaveLength(1);
    expect(conflicted.state.tests.find((test) => test.id === "drivetrain-calibration")!.status).toBe("stale");
  });

  it("rejects stale state versions and allows retrying against the current snapshot", () => {
    const started = running();
    const staleRequest = completion(started);
    const state = applyCommit(started, commitRequest(started, "robotic-arm"), creation("commit-1")).state;
    expect(() => completeTest(state, staleRequest, { timestamp: laterTimestamp })).toThrow(StateVersionConflictError);
    expect(completeTest(state, completion(state), { timestamp: laterTimestamp }).run.status).toBe("passed");
  });

  it("rejects unknown, already completed, or invalidly timed runs without changing state", () => {
    const state = deepFreeze(running());
    expect(() => completeTest(state, completion(state, "passed", "missing"), { timestamp: laterTimestamp })).toThrow(/Unknown test run/);
    expect(() => completeTest(state, { ...completion(state), engineerId: "missing" }, { timestamp: laterTimestamp }))
      .toThrow(/Unknown engineer/);
    expect(() => completeTest(state, completion(state), { timestamp: "2026-11-28T13:59:00.000Z" }))
      .toThrow(/before it starts/);
    expect(() => completeTest(state, completion(state), { timestamp: "tomorrow" })).toThrow(/timestamp/);
    const completed = completeTest(state, completion(state), { timestamp: laterTimestamp }).state;
    expect(() => completeTest(completed, completion(completed), { timestamp: laterTimestamp })).toThrow(/already completed/);
  });

  it("returns the same completion for the same input without generating IDs or timestamps", () => {
    const state = running();
    const request = completion(state);
    expect(completeTest(state, request, { timestamp: laterTimestamp }))
      .toEqual(completeTest(state, request, { timestamp: laterTimestamp }));
  });
});
