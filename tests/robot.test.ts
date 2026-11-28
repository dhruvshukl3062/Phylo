import { describe, expect, it } from "vitest";
import { createInitialProjectState, demoEngineers, initialProjectState } from "../src/data/robot";
import { getAffectedNodes, getUpstreamComponentIds } from "../src/engine/graph";
import { captureComponentVersions } from "../src/engine/versioning";

describe("competition robot seed", () => {
  it("provides 16 stable components, 10 realistic tests, and several engineer identities", () => {
    const state = createInitialProjectState();
    expect(state.components).toHaveLength(16);
    expect(state.tests).toHaveLength(10);
    expect(demoEngineers).toHaveLength(4);
    expect(new Set([...state.components, ...state.tests].map((node) => node.id)).size).toBe(26);
    expect(state.components.every((component) => component.version === 1)).toBe(true);
    expect(state.tests.every((test) => test.durationMinutes > 0)).toBe(true);
    expect(state.revision).toBe(0);
    expect(state.stateVersion).toBe(0);
    expect(state.commits).toEqual([]);
    expect(state.testRuns).toEqual([]);
  });

  it("starts every test valid with exactly its relevant version snapshots", () => {
    const state = createInitialProjectState();
    for (const test of state.tests) {
      expect(test.status).toBe("valid");
      expect(test.verifiedVersions).toEqual(captureComponentVersions(state, getUpstreamComponentIds(state, test.id)));
      expect(Object.keys(test.verifiedVersions).length).toBeGreaterThan(0);
      expect(Object.values(test.verifiedVersions).every((version) => version === 1)).toBe(true);
    }
  });

  it("connects drivetrain and sensors to navigation while isolating the arm from drive changes", () => {
    const state = createInitialProjectState();
    for (const id of ["front-left-motor", "front-right-motor", "wheel-encoder", "imu", "lidar", "camera"]) {
      const impact = getAffectedNodes(state, [id]);
      expect(impact.affectedTestIds).toContain("navigation-localization");
      expect(impact.affectedTestIds).not.toContain("arm-repeatability");
      expect(impact.affectedTestIds).not.toContain("gripper-retention");
    }
  });

  it("creates independent project instances", () => {
    const first = createInitialProjectState();
    const before = structuredClone(initialProjectState);
    first.components[0].version = 500;
    first.tests[0].verifiedVersions.battery = 500;
    first.engineers[0].name = "Modified";
    first.dependencies[0].source = "different";
    expect(createInitialProjectState()).toEqual(before);
    expect(initialProjectState).toEqual(before);
  });
});
