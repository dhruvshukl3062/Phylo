import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { applyDemoCommit, playCalibrationConflict, simulateBatteryReplacement } from "../../app/visualization-preview/preview-scenarios";
import { createInitialProjectState } from "../../data/robot";
import { completeTest, getReportedTestResult, startTest } from "../../engine";
import { conflictedTests, conflictingComponents, edgeId, focusTopologyKey, getPropagation, getTestDisplay, graphBounds, layoutTopology, neighborsOf, topologyKey } from "./graph-model";
import { matchRobotRegions, NAVIGATION_HARDWARE, partTone, ROBOT_REGION_IDS, type PartAppearance } from "./robot-model";
import { assemblyBounds, buildRobotAssembly, frameAssembly } from "./robot-scene";
import { RobotSchematic } from "./RobotSchematic";

const timestamp = "2026-11-28T15:00:00.000Z";

function startCalibration() {
  const state = createInitialProjectState();
  return startTest(state, {
    action: "start", testId: "drivetrain-calibration", engineerId: "engineer-priya",
    expectedStateVersion: state.stateVersion,
  }, { id: "calibration-run", timestamp });
}

describe("visualization contracts", () => {
  it("matches all 16 exact component IDs in both robot views", () => {
    const state = createInitialProjectState();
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

    const assembly = buildRobotAssembly();
    expect(assembly.flatMap(({ id }) => id ? [id] : []).sort())
      .toEqual(ROBOT_REGION_IDS.filter((id) => id !== "navigation").sort());
    expect(NAVIGATION_HARDWARE.every((id) => matched.has(id) && state.dependencies.some(({ source, target }) => (
      source === id && target === "navigation"
    )))).toBe(true);
    expect(assembly.filter(({ id }) => !id)).toHaveLength(4);
    expect(assembly.every(({ batches, box }) => batches.length > 1 && !box.isEmpty())).toBe(true);
    for (const item of assembly) for (const { geometry } of item.batches) geometry.dispose();
  });

  it("frames the assembled and exploded twin on wide and narrow viewports", () => {
    const assembly = buildRobotAssembly();
    const assembled = assemblyBounds(assembly, false);
    const exploded = assemblyBounds(assembly, true);
    expect(exploded.getSize(new Vector3()).length()).toBeGreaterThan(assembled.getSize(new Vector3()).length());
    for (const [box, open] of [[assembled, false], [exploded, true]] as const) {
      const pieces = assembly.map((item) => assemblyBounds([item], open));
      for (const aspect of [.7, 1, 1.65]) {
        const view = frameAssembly(box, new Vector3(7, 6, 9), 34, aspect, .83, pieces);
        const camera = new PerspectiveCamera(34, aspect, .1, 70);
        camera.position.copy(view.position);
        camera.lookAt(view.target);
        camera.updateMatrixWorld();
        for (const { min, max } of pieces) {
          for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
            const corner = new Vector3(x, y, z).project(camera);
            expect(Math.max(Math.abs(corner.x), Math.abs(corner.y))).toBeLessThan(.84);
          }
        }
      }
    }
    for (const item of assembly) for (const { geometry } of item.batches) geometry.dispose();
  });

  it("keeps conflict, hypothetical, modified and downstream colors distinct", () => {
    const initial: PartAppearance = {
      "data-conflict": false, "data-hypothetical": false, "data-modified": false,
      "data-affected": false, "data-related": false, "data-hovered": false, "data-selected": false,
    };
    const colors = ["data-conflict", "data-hypothetical", "data-modified", "data-affected"] as const;
    expect(new Set(colors.map((key) => partTone({ ...initial, [key]: true }))).size).toBe(4);
    expect(partTone({ ...initial, "data-conflict": true, "data-modified": true }))
      .toBe(partTone({ ...initial, "data-conflict": true }));
  });

  it("keeps the 26-node, 29-edge layout stable across versions, statuses and ordering", () => {
    const state = createInitialProjectState();
    const { state: next } = applyDemoCommit(state, "motor", timestamp);
    const reordered = {
      ...next,
      components: [...next.components].reverse(),
      tests: [...next.tests].reverse(),
      dependencies: [...next.dependencies].reverse(),
    };
    const baseline = layoutTopology(topologyKey(state));
    expect(baseline.positions.size).toBe(26);
    expect(baseline.edges).toHaveLength(29);
    expect(new Set(baseline.edges.map(({ source, target }) => edgeId(source, target))))
      .toEqual(new Set(state.dependencies.map(({ source, target }) => edgeId(source, target))));
    const bounds = graphBounds(baseline.positions);
    expect(bounds?.width).toBeGreaterThan(196);
    expect(bounds?.height).toBeGreaterThan(60);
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
    const state = createInitialProjectState();
    const { edges } = layoutTopology(topologyKey(state));
    const { state: next, commit } = applyDemoCommit(state, "motor", timestamp);
    expect(commit.author.name).toBe("Alex Chen");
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

  it("propagates both branches of a single camera and LiDAR commit", () => {
    const state = createInitialProjectState();
    const { state: next, commit } = applyDemoCommit(state, "sensors", timestamp);
    expect(commit.author.name).toBe("Jordan Kim");
    expect(next.revision).toBe(1);
    expect(next.stateVersion).toBe(1);
    expect(commit.beforeVersions).toEqual({ camera: 1, lidar: 1 });
    expect(commit.afterVersions).toEqual({ camera: 2, lidar: 2 });
    expect(new Set(commit.affectedComponentIds)).toEqual(new Set(["camera", "lidar", "navigation"]));
    expect(new Set(next.tests.filter(({ status }) => status === "stale").map(({ id }) => id)))
      .toEqual(new Set(["camera-calibration", "lidar-alignment", "navigation-localization"]));
    expect(next.components.find(({ id }) => id === "navigation")?.version).toBe(1);
    const propagation = getPropagation(next.dependencies, commit);
    expect(propagation.modified).toEqual(new Set(["camera", "lidar"]));
    expect(propagation.edgeStages.get(edgeId("camera", "navigation"))).toBe(0);
    expect(propagation.edgeStages.get(edgeId("lidar", "navigation"))).toBe(0);
    expect(propagation.nodeStages.get("navigation-localization")).toBe(2);
  });

  it("does not loop through cyclic reported impacts", () => {
    const state = createInitialProjectState();
    const { commit } = applyDemoCommit(state, "motor", timestamp);
    const { edges } = layoutTopology(topologyKey(state));
    const propagation = getPropagation([...edges, { source: "navigation", target: "front-left-motor" }], commit);
    expect(propagation.edgeStages.has(edgeId("navigation", "front-left-motor"))).toBe(false);
    expect(propagation.lastStage).toBeGreaterThan(0);
  });

  it("reports the read-only battery simulation as 11 components, seven tests and 50 minutes", () => {
    const state = createInitialProjectState();
    const original = structuredClone(state);
    const simulation = simulateBatteryReplacement(state);
    const ids = new Set([...simulation.affectedComponentIds, ...simulation.affectedTestIds]);
    expect(new Set(simulation.affectedComponentIds).size).toBe(11);
    expect(new Set(simulation.affectedTestIds).size).toBe(7);
    expect(simulation.estimatedRetestMinutes).toBe(50);
    expect(simulation.dependencyPaths).toHaveLength(7);
    expect(simulation.dependencyPaths.every((path) => path[0] === "battery" && path.slice(1).every((target, i) => (
      state.dependencies.some((dependency) => dependency.source === path[i] && dependency.target === target)
    )))).toBe(true);
    expect(layoutTopology(focusTopologyKey(topologyKey(state), ids)).positions.size).toBe(18);
    expect(state).toEqual(original);
  });

  it("shows the latest started test run as running", () => {
    const { state, run } = startCalibration();
    expect(getTestDisplay(state).get(run.testId)).toEqual({ status: "running", runConflict: false });
  });

  it("shows valid after a passed calibration with unchanged hardware", () => {
    const { state, run } = startCalibration();
    const completed = completeTest(state, {
      action: "complete", runId: run.id, engineerId: run.engineerId, result: "passed",
      expectedStateVersion: state.stateVersion,
    }, { timestamp: "2026-11-28T15:01:00.000Z" });
    expect(getTestDisplay(completed.state).get(run.testId)).toEqual({ status: "valid", runConflict: false });

    const olderRun = { ...run, id: "older-calibration-run", startedAt: "2026-11-28T14:00:00.000Z" };
    const unordered = { ...completed.state, testRuns: [completed.run, olderRun] };
    expect(getTestDisplay(unordered).get(run.testId)?.status).toBe("valid");
  });

  it("keeps a never-run pending test pending", () => {
    const state = createInitialProjectState();
    const test = { ...state.tests[0], status: "pending" as const };
    expect(getTestDisplay({ tests: [test], testRuns: [] }).get(test.id)).toEqual({ status: "pending", runConflict: false });
  });

  it("retains the reported pass, captured version and stale verification after the conflict", () => {
    const state = createInitialProjectState();
    const original = structuredClone(state);
    const { started, changed, completed } = playCalibrationConflict(state, Date.parse(timestamp));
    expect(started.run.engineerId).toBe("engineer-priya");
    expect(changed.commit.author.id).toBe("engineer-alex");
    expect(completed.run.engineerId).toBe("engineer-priya");
    expect(completed.run.status).toBe("conflict");
    expect(getReportedTestResult(completed.run)).toBe("passed");
    expect(getTestDisplay(started.state).get(started.run.testId)?.status).toBe("running");
    expect(completed.run.conflictingComponentIds).toEqual(["front-left-motor"]);
    const captured = completed.run.componentVersions["front-left-motor"];
    expect(captured).toBe(state.components.find(({ id }) => id === "front-left-motor")?.version);
    expect(completed.state.components.find(({ id }) => id === "front-left-motor")?.version).toBe((captured ?? 0) + 1);
    expect(completed.state.tests.find(({ id }) => id === "drivetrain-calibration")?.status).toBe("stale");
    expect(getTestDisplay(completed.state).get(completed.run.testId)).toEqual({ status: "stale", runConflict: true });
    expect(conflictedTests(completed.state.testRuns)).toEqual(new Set(["drivetrain-calibration"]));
    expect(conflictingComponents(completed.state.testRuns)).toEqual(new Set(["front-left-motor"]));
    expect(completed.state.revision).toBe(state.revision + 1);
    expect(completed.state.stateVersion).toBe(state.stateVersion + 3);
    expect(state).toEqual(original);
  });

  it("resets to a fresh engineering seed after commits and a completed test run", () => {
    const baseline = createInitialProjectState();
    const updated = applyDemoCommit(baseline, "sensors", timestamp).state;
    const { completed } = playCalibrationConflict(updated, Date.parse(timestamp));
    const reset = createInitialProjectState();
    expect(completed.state.commits).toHaveLength(2);
    expect(completed.state.testRuns).toHaveLength(1);
    expect(reset).toEqual(baseline);
    expect(reset.components).not.toBe(baseline.components);
    expect(reset.tests.find(({ id }) => id === "drivetrain-calibration")).toMatchObject({
      durationMinutes: 12, status: "valid", verifiedVersions: { "front-left-motor": 1 },
    });
  });
});
