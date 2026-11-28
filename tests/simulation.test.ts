import { describe, expect, it } from "vitest";
import { simulateCommit } from "../src/engine/simulation";
import { createInitialProjectState } from "../src/data/robot";
import { applyCommit } from "../src/engine/commits";
import { changes, commitRequest, creation, deepFreeze } from "./helpers";

describe("read-only impact simulation", () => {
  it("predicts the same affected nodes as a real commit and sums distinct test durations", () => {
    const state = createInitialProjectState();
    const proposed = changes("front-left-motor", "front-right-motor", "front-left-motor");
    const simulation = simulateCommit(state, proposed);
    expect(simulation.affectedComponentIds).toEqual([
      "front-left-motor", "front-right-motor", "drivetrain", "navigation",
    ]);
    expect(simulation.affectedTestIds).toEqual(["drivetrain-calibration", "navigation-localization"]);
    expect(simulation.estimatedRetestMinutes).toBe(27);
    const { commit } = applyCommit(state, {
      ...commitRequest(state), changes: proposed,
    }, creation("commit-1"));
    expect(simulation.affectedComponentIds).toEqual(commit.affectedComponentIds);
    expect(simulation.affectedTestIds).toEqual(commit.affectedTestIds);
  });

  it("provides a directed explanation for every changed component and affected test pair", () => {
    const state = createInitialProjectState();
    const simulation = simulateCommit(state, changes("front-left-motor", "front-right-motor"));
    expect(simulation.dependencyPaths).toEqual([
      ["front-left-motor", "drivetrain", "drivetrain-calibration"],
      ["front-left-motor", "drivetrain", "navigation", "navigation-localization"],
      ["front-right-motor", "drivetrain", "drivetrain-calibration"],
      ["front-right-motor", "drivetrain", "navigation", "navigation-localization"],
    ]);
    for (const path of simulation.dependencyPaths) {
      for (let index = 1; index < path.length; index += 1) {
        expect(state.dependencies).toContainEqual({ source: path[index - 1], target: path[index] });
      }
    }
  });

  it("leaves frozen versions, statuses, histories and counters unchanged", () => {
    const state = createInitialProjectState();
    const committed = applyCommit(state, commitRequest(state, "camera"), creation("commit-1")).state;
    const snapshot = structuredClone(committed);
    const proposed = deepFreeze(changes("battery"));
    const first = simulateCommit(deepFreeze(committed), proposed);
    expect(simulateCommit(committed, proposed)).toEqual(first);
    expect(committed).toEqual(snapshot);
    first.affectedComponentIds.push("synthetic");
    first.dependencyPaths[0].push("synthetic");
    expect(committed).toEqual(snapshot);
  });

  it("counts already stale or failed tests once because the estimate concerns affected tests", () => {
    const state = createInitialProjectState();
    state.tests.find((test) => test.id === "drivetrain-calibration")!.status = "stale";
    state.tests.find((test) => test.id === "navigation-localization")!.status = "failed";
    expect(simulateCommit(state, changes("front-left-motor")).estimatedRetestMinutes).toBe(27);
  });

  it("supports an empty proposal and rejects invalid component IDs", () => {
    const state = createInitialProjectState();
    expect(simulateCommit(state, [])).toEqual({
      affectedComponentIds: [], affectedTestIds: [], dependencyPaths: [], estimatedRetestMinutes: 0,
    });
    expect(() => simulateCommit(state, changes("missing"))).toThrow(/Unknown component/);
    expect(() => simulateCommit(state, changes("drivetrain-calibration"))).toThrow(/Unknown component/);
  });

  it("handles cyclic dependencies and duplicate routes without duplicate paths or durations", () => {
    const state = createInitialProjectState();
    state.dependencies.push(
      { source: "drivetrain", target: "front-left-motor" },
      { source: "front-left-motor", target: "drivetrain" },
    );
    const simulation = simulateCommit(state, changes("front-left-motor", "front-left-motor"));
    expect(simulation.estimatedRetestMinutes).toBe(27);
    expect(simulation.dependencyPaths).toHaveLength(2);
  });
});
