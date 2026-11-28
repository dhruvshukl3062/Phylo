import { describe, expect, it } from "vitest";
import { startTest } from "../src/engine/verification";
import { applyCommit } from "../src/engine/commits";
import { StateVersionConflictError } from "../src/engine/versioning";
import { createInitialProjectState } from "../src/data/robot";
import { commitRequest, creation, deepFreeze } from "./helpers";
import type { ProjectState, StartTestRequest } from "../src/types";

function request(state: ProjectState, testId = "drivetrain-calibration"): StartTestRequest {
  return { action: "start", testId, engineerId: "engineer-priya", expectedStateVersion: state.stateVersion };
}

describe("starting verification", () => {
  it("captures direct and indirect relevant versions, excluding unrelated components", () => {
    const state = deepFreeze(createInitialProjectState());
    const snapshot = structuredClone(state);
    const { state: next, run } = startTest(state, request(state), creation("run-1"));
    expect(run.componentVersions).toEqual({
      "front-left-motor": 1, "front-right-motor": 1, "motor-controller": 1,
      drivetrain: 1, "wheel-encoder": 1, battery: 1, "power-distribution": 1, chassis: 1,
    });
    expect(run).toMatchObject({
      id: "run-1", testId: "drivetrain-calibration", engineerId: "engineer-priya", status: "running",
    });
    expect(run.completedAt).toBeUndefined();
    expect(next.tests.find((test) => test.id === run.testId)?.status).toBe("pending");
    expect(next.tests.find((test) => test.id === run.testId)?.verifiedVersions)
      .toEqual(state.tests.find((test) => test.id === run.testId)?.verifiedVersions);
    expect(next.stateVersion).toBe(1);
    expect(next.revision).toBe(0);
    expect(next.testRuns).toEqual([run]);
    expect(state).toEqual(snapshot);
  });

  it("snapshots the current versions after earlier commits", () => {
    const initial = createInitialProjectState();
    const state = applyCommit(initial, commitRequest(initial, "front-left-motor"), creation("commit-1")).state;
    const { run, state: next } = startTest(state, request(state), creation("run-1"));
    expect(run.componentVersions["front-left-motor"]).toBe(2);
    expect(next.stateVersion).toBe(2);
    expect(next.revision).toBe(1);
    expect(next.commits).toEqual(state.commits);
  });

  it("prevents duplicate active runs for one test, even when a commit made its status stale", () => {
    const initial = createInitialProjectState();
    const running = startTest(initial, request(initial), creation("run-1")).state;
    const state = applyCommit(running, commitRequest(running, "front-left-motor"), creation("commit-1")).state;
    expect(() => startTest(state, request(state), creation("run-2")))
      .toThrow(/already running/);
    expect(startTest(state, request(state, "arm-repeatability"), creation("arm-run")).run.status).toBe("running");
  });

  it("rejects nonexistent tests, engineers, duplicate IDs, invalid timestamps and stale state versions", () => {
    const state = createInitialProjectState();
    expect(() => startTest(state, request(state, "missing"), creation("run-1"))).toThrow(/Unknown verification test/);
    expect(() => startTest(state, { ...request(state), engineerId: "missing" }, creation("run-1"))).toThrow(/Unknown engineer/);
    expect(() => startTest(state, { ...request(state), expectedStateVersion: 9 }, creation("run-1")))
      .toThrow(StateVersionConflictError);
    expect(() => startTest(state, request(state), { id: "run-1", timestamp: "yesterday" })).toThrow(/timestamp/);
    const running = startTest(state, request(state), creation("run-1")).state;
    expect(() => startTest(running, request(running, "arm-repeatability"), creation("run-1"))).toThrow(/already exists/);
  });
});
