import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { playCalibrationConflict, previewEngine, replaceFrontLeftMotor, simulateBatteryReplacement } from "../../app/visualization-preview/preview-engine";
import { conflictedTests, edgeId, focusTopologyKey, getPropagation, layoutTopology, neighborsOf, topologyKey } from "./graph-model";
import { matchRobotRegions, ROBOT_REGION_IDS } from "./robot-model";
import { initialOrbit, MESH_COMPONENT_IDS, projectRobot } from "./robot-scene";
import { RobotSchematic } from "./RobotSchematic";

const timestamp = "2026-11-28T15:00:00.000Z";
const initial = () => previewEngine.createInitialProjectState();

describe("visualization contracts", () => {
  it("matches all 16 exact component IDs in both robot views", () => {
    const state = initial();
    const matched = matchRobotRegions(state.components);
    expect(new Set(state.components.map(({ id }) => id))).toEqual(new Set(ROBOT_REGION_IDS));
    expect(matched.size).toBe(16);
    expect(matchRobotRegions([{ ...state.components[0], id: "motor-rl" }]).size).toBe(0);

    const schematicIds: string[] = [];
    renderToStaticMarkup(createElement(RobotSchematic, {
      region(id, children) {
        schematicIds.push(id);
        return createElement("g", { key: id }, children);
      },
    }));
    expect(schematicIds.sort()).toEqual([...ROBOT_REGION_IDS].sort());
    expect([...MESH_COMPONENT_IDS].sort()).toEqual(ROBOT_REGION_IDS.filter((id) => id !== "navigation").sort());
    const projected = projectRobot(initialOrbit);
    expect(projected.length).toBeGreaterThan(40);
    expect(projected.some(({ part }) => part === "front-left-motor")).toBe(true);
    expect(projected.every(({ points, shade }) => !points.includes("NaN") && Number.isFinite(shade))).toBe(true);
    expect(projectRobot({ yaw: initialOrbit.yaw + 0.5, pitch: initialOrbit.pitch })).not.toEqual(projected);
  });

  it("keeps the 26-node, 29-edge layout stable across versions, statuses and ordering", () => {
    const state = initial();
    const { state: next } = replaceFrontLeftMotor(previewEngine, state, timestamp);
    const reordered = {
      ...next,
      components: [...next.components].reverse(),
      tests: [...next.tests].reverse(),
      dependencies: [...next.dependencies].reverse(),
    };
    const baseline = layoutTopology(topologyKey(state));
    expect(baseline.positions.size).toBe(26);
    expect(baseline.edges).toHaveLength(29);
    expect(state.tests.map(({ id }) => id).sort()).toEqual([
      "arm-repeatability", "camera-calibration", "drivetrain-calibration", "emergency-stop-check",
      "gripper-retention", "imu-calibration", "lidar-alignment", "motor-controller-check",
      "navigation-localization", "power-integrity",
    ]);
    expect(layoutTopology(topologyKey(reordered))).toEqual(baseline);

    const focused = layoutTopology(focusTopologyKey(topologyKey(state), neighborsOf(baseline.edges, "front-left-motor")));
    expect([...focused.positions.keys()]).toContain("drivetrain");
    expect([...focused.positions.keys()]).toContain("front-left-motor");
    expect([...focused.positions.keys()]).not.toContain("imu");
    expect(focused.edges.length).toBeLessThan(baseline.edges.length);
  });

  it("increments only the changed motor and stages the stated downstream impact", () => {
    const state = initial();
    const { edges } = layoutTopology(topologyKey(state));
    const { state: next, commit } = replaceFrontLeftMotor(previewEngine, state, timestamp);
    expect(new Set(commit.affectedComponentIds)).toEqual(new Set(["front-left-motor", "drivetrain", "navigation"]));
    expect(new Set(commit.affectedTestIds)).toEqual(new Set(["drivetrain-calibration", "navigation-localization"]));
    const previousVersions = new Map(state.components.map(({ id, version }) => [id, version]));
    expect(next.components.filter(({ id, version }) => previousVersions.get(id) !== version).map(({ id }) => id))
      .toEqual(["front-left-motor"]);
    for (const id of commit.affectedTestIds) {
      expect(next.tests.find((test) => test.id === id)?.status).toBe("stale");
    }

    const propagation = getPropagation(edges, commit);
    expect(propagation.modified).toEqual(new Set(["front-left-motor"]));
    expect(propagation.nodeStages.get("drivetrain")).toBe(1);
    expect(propagation.nodeStages.get("navigation")).toBeGreaterThan(0);
    expect(propagation.edgeStages.get(edgeId("drivetrain", "drivetrain-calibration"))).toBe(1);
    expect(propagation.nodeStages.has("power-integrity")).toBe(false);
    const bounded = getPropagation(edges, { ...commit, affectedTestIds: ["drivetrain-calibration"] });
    expect(bounded.nodeStages.has("navigation-localization")).toBe(false);
    expect(bounded.edgeStages.has(edgeId("navigation", "navigation-localization"))).toBe(false);
  });

  it("does not loop through cyclic reported impacts", () => {
    const state = initial();
    const { commit } = replaceFrontLeftMotor(previewEngine, state, timestamp);
    const { edges } = layoutTopology(topologyKey(state));
    const propagation = getPropagation([...edges, { source: "navigation", target: "front-left-motor" }], commit);
    expect(propagation.edgeStages.has(edgeId("navigation", "front-left-motor"))).toBe(false);
    expect(propagation.lastStage).toBeGreaterThan(0);
  });

  it("reports the read-only battery simulation as 11 components, seven tests and 50 minutes", () => {
    const state = initial();
    const original = structuredClone(state);
    const simulation = simulateBatteryReplacement(previewEngine, state);
    const ids = new Set([...simulation.affectedComponentIds, ...simulation.affectedTestIds]);
    expect(new Set(simulation.affectedComponentIds).size).toBe(11);
    expect(new Set(simulation.affectedTestIds).size).toBe(7);
    expect(simulation.estimatedRetestMinutes).toBe(50);
    expect(layoutTopology(focusTopologyKey(topologyKey(state), ids)).positions.size).toBe(18);
    expect(state).toEqual(original);
  });

  it("retains the reported pass, captured version and stale verification after the conflict", () => {
    const state = initial();
    const original = structuredClone(state);
    const { started, changed, completed } = playCalibrationConflict(previewEngine, state, Date.parse(timestamp));
    expect(started.run.engineerId).toBe("engineer-priya");
    expect(changed.commit.author.id).toBe("engineer-alex");
    expect(completed.run.engineerId).toBe("engineer-priya");
    expect(completed.run.status).toBe("conflict");
    expect(previewEngine.getReportedTestResult(completed.run)).toBe("passed");
    expect(completed.run.conflictingComponentIds).toEqual(["front-left-motor"]);
    const captured = completed.run.componentVersions["front-left-motor"];
    expect(captured).toBe(state.components.find(({ id }) => id === "front-left-motor")?.version);
    expect(completed.state.components.find(({ id }) => id === "front-left-motor")?.version).toBe((captured ?? 0) + 1);
    expect(completed.state.tests.find(({ id }) => id === "drivetrain-calibration")?.status).toBe("stale");
    expect(conflictedTests(completed.state.testRuns)).toEqual(new Set(["drivetrain-calibration"]));
    expect(completed.state.revision).toBe(state.revision + 1);
    expect(completed.state.stateVersion).toBe(state.stateVersion + 3);
    expect(state).toEqual(original);
    expect(initial().components).not.toBe(state.components);
  });
});
