import { describe, expect, it } from "vitest";
import { applyCommit } from "../src/engine/commits";
import { StateVersionConflictError } from "../src/engine/versioning";
import { createInitialProjectState } from "../src/data/robot";
import { commitRequest, creation, deepFreeze } from "./helpers";

describe("engineering commits", () => {
  it("invalidates direct and transitive tests, preserving unrelated states and historical snapshots", () => {
    const state = createInitialProjectState();
    state.tests.find((test) => test.id === "camera-calibration")!.status = "failed";
    state.tests.find((test) => test.id === "imu-calibration")!.status = "pending";
    const { state: next, commit } = applyCommit(
      deepFreeze(state), commitRequest(state, "motor-controller"), creation("commit-1"),
    );
    for (const id of ["motor-controller-check", "drivetrain-calibration", "navigation-localization"]) {
      expect(next.tests.find((test) => test.id === id)?.status).toBe("stale");
    }
    for (const test of state.tests.filter((test) => !commit.affectedTestIds.includes(test.id))) {
      expect(next.tests.find((candidate) => candidate.id === test.id)).toEqual(test);
    }
    expect(next.tests.find((test) => test.id === "drivetrain-calibration")!.verifiedVersions)
      .toEqual(state.tests.find((test) => test.id === "drivetrain-calibration")!.verifiedVersions);
    expect(state.tests.find((test) => test.id === "drivetrain-calibration")!.status).toBe("valid");
  });

  it("increments explicit versions once, even when one also depends on another", () => {
    const state = createInitialProjectState();
    const request = commitRequest(state, "motor-controller", "front-left-motor", "front-left-motor");
    const { state: next, commit } = applyCommit(state, request, creation("commit-1"));
    expect(commit.beforeVersions).toEqual({ "motor-controller": 1, "front-left-motor": 1 });
    expect(commit.afterVersions).toEqual({ "motor-controller": 2, "front-left-motor": 2 });
    expect(commit.changes).toHaveLength(3);
    for (const component of next.components) {
      expect(component.version).toBe(["motor-controller", "front-left-motor"].includes(component.id) ? 2 : 1);
    }
    expect(next.stateVersion).toBe(1);
    expect(next.revision).toBe(1);
    expect(commit.revision).toBe(1);
  });

  it("unions multiple-component changes without invalidating a disconnected subsystem", () => {
    const state = createInitialProjectState();
    const { state: next, commit } = applyCommit(
      state, commitRequest(state, "front-left-motor", "camera"), creation("commit-1"),
    );
    expect(new Set(commit.affectedTestIds)).toEqual(new Set([
      "drivetrain-calibration", "navigation-localization", "camera-calibration",
    ]));
    expect(next.tests.find((test) => test.id === "arm-repeatability")!.status).toBe("valid");
    expect(next.tests.find((test) => test.id === "gripper-retention")!.status).toBe("valid");
  });

  it("stores supplied IDs, engineer snapshots, timestamps, reasons, and immutable change details", () => {
    const state = createInitialProjectState();
    const request = commitRequest(state, "front-left-motor");
    const context = creation("commit-1");
    const { commit } = applyCommit(state, request, context);
    expect(commit).toMatchObject({
      id: context.id, timestamp: context.timestamp, message: request.message,
      reason: request.reason, author: state.engineers[0], changes: request.changes,
    });
    request.changes[0].description = "edited later";
    state.engineers[0].name = "Changed identity";
    expect(commit.changes[0].description).not.toBe("edited later");
    expect(commit.author.name).toBe("Alex Chen");
  });

  it("retains previous commits and runs when appending successive commits", () => {
    const initial = createInitialProjectState();
    initial.testRuns.push({
      id: "historic-run", testId: "drivetrain-calibration", engineerId: "engineer-priya",
      startedAt: "2026-11-28T13:00:00.000Z", completedAt: "2026-11-28T13:12:00.000Z",
      componentVersions: { "front-left-motor": 1 }, status: "passed",
    });
    const first = applyCommit(initial, commitRequest(initial, "front-left-motor"), creation("commit-1"));
    const snapshot = structuredClone(first.state);
    const second = applyCommit(
      deepFreeze(first.state), commitRequest(first.state, "front-left-motor"), creation("commit-2"),
    );
    expect(second.state.revision).toBe(2);
    expect(second.state.stateVersion).toBe(2);
    expect(second.state.commits).toEqual([first.commit, second.commit]);
    expect(second.commit.beforeVersions).toEqual({ "front-left-motor": 2 });
    expect(second.commit.afterVersions).toEqual({ "front-left-motor": 3 });
    expect(second.state.testRuns).toEqual(initial.testRuns);
    expect(first.state).toEqual(snapshot);
    expect(second.state).not.toBe(first.state);
  });

  it("rejects invalid IDs atomically, including after a valid change in the same request", () => {
    const state = deepFreeze(createInitialProjectState());
    const before = structuredClone(state);
    for (const id of ["unknown-motor", "drivetrain-calibration"]) {
      expect(() => applyCommit(
        state, commitRequest(state, "front-left-motor", id), creation("commit-1"),
      )).toThrow(/Unknown component/);
    }
    expect(state).toEqual(before);
  });

  it("rejects stale expected versions before calculating or accepting a write", () => {
    const state = createInitialProjectState();
    expect(() => applyCommit(state, {
      ...commitRequest(state, "front-left-motor"), expectedStateVersion: 99,
    }, creation("commit-1"))).toThrow(StateVersionConflictError);
    try {
      applyCommit(state, { ...commitRequest(state, "front-left-motor"), expectedStateVersion: 99 }, creation("commit-1"));
    } catch (error) {
      expect(error).toMatchObject({ code: "STATE_VERSION_CONFLICT" });
    }
  });

  it("rejects empty or malformed commits, unknown engineers, and reused IDs", () => {
    const state = createInitialProjectState();
    const request = commitRequest(state, "front-left-motor");
    expect(() => applyCommit(state, { ...request, changes: [] }, creation("id"))).toThrow(/At least one/);
    expect(() => applyCommit(state, { ...request, message: " " }, creation("id"))).toThrow(/message/);
    expect(() => applyCommit(state, { ...request, engineerId: "missing" }, creation("id"))).toThrow(/Unknown engineer/);
    expect(() => applyCommit(state, { ...request, changes: [{ componentId: "battery", action: " " }] }, creation("id")))
      .toThrow(/requires an action/);
    expect(() => applyCommit(state, request, { id: "id", timestamp: "tomorrow" })).toThrow(/timestamp/);
    expect(() => applyCommit(state, request, creation(" "))).toThrow(/requires an ID/);
    const first = applyCommit(state, request, creation("id"));
    expect(() => applyCommit(first.state, commitRequest(first.state, "battery"), creation("id"))).toThrow(/already exists/);
  });

  it("returns identical output for identical inputs", () => {
    const state = createInitialProjectState();
    const request = commitRequest(state, "front-left-motor");
    expect(applyCommit(state, request, creation("fixed-id")))
      .toEqual(applyCommit(state, request, creation("fixed-id")));
  });
});
