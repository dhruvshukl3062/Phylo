import { describe, expect, it } from "vitest";

import { fixtureCommit, fixtureConflict, initialState } from "../../app/visualization-preview/preview-data";
import { conflictedTests, edgeId, getPropagation, latestCommit, layoutTopology, topologyKey } from "./graph-model";
import { matchRobotRegions } from "./robot-model";

const timestamp = "2026-11-28T15:00:00.000Z";

describe("visualization contracts", () => {
  it("keeps Dagre geometry stable across versions, statuses and input order", () => {
    const next = fixtureCommit(initialState, "motor", timestamp);
    const reordered = {
      ...next,
      components: [...next.components].reverse(),
      tests: [...next.tests].reverse(),
      dependencies: [...next.dependencies].reverse(),
    };
    const baseline = layoutTopology(topologyKey(initialState));
    expect(layoutTopology(topologyKey(reordered))).toEqual(baseline);
    expect(baseline.positions.get("drivetrain")?.x).toBeGreaterThan(baseline.positions.get("motor-fl")!.x);
  });

  it("stages subsystem and verification highlights only within the supplied impact", () => {
    const { edges } = layoutTopology(topologyKey(initialState));
    const next = fixtureCommit(initialState, "propagation", timestamp);
    const propagation = getPropagation(edges, latestCommit(next));
    expect(propagation.modified).toEqual(new Set(["drive-controller"]));
    expect(propagation.nodeStages.get("power-distribution")).toBe(1);
    expect(propagation.nodeStages.get("drivetrain")).toBe(2);
    expect(propagation.nodeStages.get("drive-calibration")).toBe(3);
    expect(propagation.edgeStages.get(edgeId("drivetrain", "drive-calibration"))).toBe(2);
    expect(propagation.nodeStages.has("grip-test")).toBe(false);

    const commit = { ...next.commits[0], affectedTestIds: ["load-test"] };
    const bounded = getPropagation(edges, commit);
    expect(bounded.nodeStages.has("drive-calibration")).toBe(false);
    expect(bounded.edgeStages.has(edgeId("drivetrain", "drive-calibration"))).toBe(false);
    expect(initialState.tests.every(({ status }) => status === "valid")).toBe(true);
  });

  it("does not loop through a cyclic series of reported impacts", () => {
    const next = fixtureCommit(initialState, "propagation", timestamp);
    const { edges } = layoutTopology(topologyKey(initialState));
    const propagation = getPropagation([...edges, { source: "drivetrain", target: "power-distribution" }], latestCommit(next));
    expect(propagation.edgeStages.has(edgeId("drivetrain", "power-distribution"))).toBe(false);
    expect(propagation.lastStage).toBe(3);
  });

  it("keeps a version conflict separate from the test's verification status", () => {
    const { running, motorChanged, conflict } = fixtureConflict(initialState, Date.parse(timestamp));
    expect([running.revision, motorChanged.revision, conflict.revision]).toEqual([0, 1, 1]);
    expect([running.stateVersion, motorChanged.stateVersion, conflict.stateVersion]).toEqual([1, 2, 3]);
    expect(conflictedTests(running.testRuns).size).toBe(0);
    expect(conflictedTests(conflict.testRuns)).toEqual(new Set(["drive-calibration"]));
    expect(conflict.tests.find(({ id }) => id === "drive-calibration")?.status).toBe("stale");
    expect(conflict.testRuns[0].componentVersions["motor-fl"]).toBe(3);
    expect(conflict.components.find(({ id }) => id === "motor-fl")?.version).toBe(4);
  });

  it("uses actual project IDs when schematic aliases match", () => {
    const firstMotor = initialState.components[0];
    const alias = { ...firstMotor, id: "front_left_motor" };
    expect(matchRobotRegions([alias]).get("motor-fl")?.id).toBe(alias.id);
    expect(matchRobotRegions(initialState.components).size).toBe(10);
    expect(matchRobotRegions([{ ...firstMotor, id: "other", name: "Spare motor" }]).size).toBe(0);
  });
});
