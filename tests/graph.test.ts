import { describe, expect, it } from "vitest";
import { getAffectedNodes, explainDependency, getUpstreamComponentIds } from "../src/engine/graph";
import { createInitialProjectState } from "../src/data/robot";
import type { ProjectState } from "../src/types";

/** A diamond, a duplicate edge, and a deliberately disconnected subsystem. */
function diamond(): ProjectState {
  const state = createInitialProjectState();
  state.components = ["a", "b", "c", "d", "isolated"].map((id) => ({
    id, name: id, description: id, category: "test", version: 1,
  }));
  state.tests = ["check", "unrelated"].map((id) => ({
    id, name: id, description: id, status: "valid", durationMinutes: 5, verifiedVersions: {},
  }));
  state.dependencies = [
    { source: "a", target: "b" }, { source: "a", target: "c" },
    { source: "b", target: "d" }, { source: "c", target: "d" },
    { source: "d", target: "check" }, { source: "d", target: "check" },
    { source: "isolated", target: "unrelated" },
  ];
  return state;
}

describe("dependency graph", () => {
  it("includes changed components, direct tests and transitive dependents", () => {
    const impact = getAffectedNodes(createInitialProjectState(), ["motor-controller"]);
    expect(new Set(impact.affectedComponentIds)).toEqual(new Set([
      "motor-controller", "front-left-motor", "front-right-motor", "drivetrain", "navigation",
    ]));
    expect(new Set(impact.affectedTestIds)).toEqual(new Set([
      "motor-controller-check", "drivetrain-calibration", "navigation-localization",
    ]));
  });

  it("deduplicates roots, diamond paths, and duplicate edges", () => {
    expect(getAffectedNodes(diamond(), ["a", "a", "c"])).toEqual({
      affectedComponentIds: ["a", "c", "b", "d"], affectedTestIds: ["check"],
    });
  });

  it("terminates on cycles and self-loops with each node visited once", () => {
    const state = diamond();
    state.dependencies.push({ source: "d", target: "a" }, { source: "a", target: "a" });
    expect(getAffectedNodes(state, ["a"])).toEqual({
      affectedComponentIds: ["a", "b", "c", "d"], affectedTestIds: ["check"],
    });
    expect(getUpstreamComponentIds(state, "check")).toEqual(["a", "b", "c", "d"]);
    expect(explainDependency(state, "a", "check")).toEqual(["a", "b", "d", "check"]);
  });

  it("unions multiple disconnected roots", () => {
    expect(getAffectedNodes(diamond(), ["a", "isolated"]).affectedTestIds)
      .toEqual(["unrelated", "check"]);
  });

  it("returns empty impact for no changes", () => {
    expect(getAffectedNodes(diamond(), [])).toEqual({ affectedComponentIds: [], affectedTestIds: [] });
  });

  it("returns a shortest explanation including endpoints", () => {
    const state = diamond();
    state.dependencies.push({ source: "a", target: "check" });
    expect(explainDependency(state, "a", "check")).toEqual(["a", "check"]);
    expect(explainDependency(state, "a", "a")).toEqual(["a"]);
    expect(explainDependency(state, "check", "a")).toBeNull();
    expect(explainDependency(state, "a", "unrelated")).toBeNull();
    expect(explainDependency(state, "missing", "check")).toBeNull();
    expect(explainDependency(state, "a", "missing")).toBeNull();
  });

  it("snapshots every upstream component, including indirect ancestors", () => {
    expect(getUpstreamComponentIds(diamond(), "check")).toEqual(["a", "b", "c", "d"]);
    expect(getUpstreamComponentIds(diamond(), "unrelated")).toEqual(["isolated"]);
  });

  it("rejects unknown change roots and tests used as component roots", () => {
    expect(() => getAffectedNodes(diamond(), ["missing"])).toThrow(/Unknown component/);
    expect(() => getAffectedNodes(diamond(), ["check"])).toThrow(/Unknown component/);
    expect(() => getUpstreamComponentIds(diamond(), "a")).toThrow(/Unknown verification test/);
  });

  it("rejects malformed edges and globally duplicate IDs", () => {
    const state = diamond();
    state.dependencies.push({ source: "unknown", target: "check" });
    expect(() => getAffectedNodes(state, ["a"])).toThrow(/Invalid dependency/);
    state.dependencies.pop();
    state.dependencies.push({ source: "check", target: "a" });
    expect(() => getAffectedNodes(state, ["a"])).toThrow(/Invalid dependency/);
    state.dependencies.pop();
    state.tests[0].id = "a";
    expect(() => getAffectedNodes(state, ["a"])).toThrow(/duplicate node ID/);
  });

  it("handles a deep cyclic graph without recursion or quadratic queue shifting", () => {
    const state = diamond();
    state.components = Array.from({ length: 15000 }, (_, index) => ({
      id: `node-${index}`, name: "node", description: "", category: "test", version: 1,
    }));
    state.dependencies = state.components.slice(1).map((component, index) => ({
      source: `node-${index}`, target: component.id,
    }));
    state.dependencies.push(
      { source: "node-14999", target: "node-0" },
      { source: "node-14999", target: "check" },
    );
    const impact = getAffectedNodes(state, ["node-0"]);
    expect(impact.affectedComponentIds).toHaveLength(15000);
    expect(impact.affectedTestIds).toEqual(["check"]);
    expect(explainDependency(state, "node-0", "check")).toHaveLength(15001);
  });
});
