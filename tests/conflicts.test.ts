import { describe, expect, it } from "vitest";
import { getConflictingComponentIds } from "../src/engine/conflicts";
import { createInitialProjectState } from "../src/data/robot";
import { deepFreeze } from "./helpers";

describe("component version conflicts", () => {
  it("finds changed captured components without comparing unrelated versions", () => {
    const state = createInitialProjectState();
    state.components.find((component) => component.id === "front-left-motor")!.version = 2;
    state.components.find((component) => component.id === "robotic-arm")!.version = 9;
    expect(getConflictingComponentIds(deepFreeze(state), deepFreeze({
      "front-left-motor": 1, "front-right-motor": 1,
    }))).toEqual(["front-left-motor"]);
  });

  it("detects all changed and removed captured components in snapshot order", () => {
    const state = createInitialProjectState();
    state.components.find((component) => component.id === "motor-controller")!.version = 2;
    state.components = state.components.filter((component) => component.id !== "front-left-motor");
    expect(getConflictingComponentIds(state, {
      "motor-controller": 1, "front-left-motor": 1, "front-right-motor": 1,
    })).toEqual(["motor-controller", "front-left-motor"]);
  });

  it("returns no conflicts for matching or empty snapshots", () => {
    const state = createInitialProjectState();
    expect(getConflictingComponentIds(state, {})).toEqual([]);
    expect(getConflictingComponentIds(state, { battery: 1, drivetrain: 1 })).toEqual([]);
  });
});
