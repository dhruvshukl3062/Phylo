import { describe, expect, it } from "vitest";
import { applyCommit, completeTest, getReportedTestResult, simulateCommit, startTest } from "../../engine";
import { blankProject, editProject, replaceProjectModel, type ProjectModel } from "./project";

const mount = { name: "Mount", category: "Structure", description: "" };
const calibration = { name: "Calibration", durationMinutes: 4.5, description: "" };
const model: ProjectModel = { assetId: "mounts-glb", fileName: "mounts.glb", parts: [{ index: 3, name: "Mount" }, { index: 7, name: "Mount" }], bindings: {} };
const timestamp = "2026-01-01T00:00:00.000Z";

function workspace() {
  const blank = blankProject("project", "Bench", "");
  const part = editProject(blank, { type: "add-part", id: "mount", details: mount });
  const test = editProject(part, { type: "add-test", id: "calibration", details: calibration });
  return editProject(test, { type: "add-dependency", edge: { source: "mount", target: "calibration" } });
}

describe("local engineering projects", () => {
  it("starts empty with a local engineer and versions graph edits independently of commits", () => {
    const blank = blankProject("project", " Bench ", "");
    expect(blank.name).toBe("Bench");
    expect(blank.state).toMatchObject({ revision: 0, stateVersion: 0, components: [], dependencies: [], tests: [], commits: [] });
    expect(blank.state.engineers[0].name).toBe("Local engineer");
    const { state } = workspace();
    expect(state).toMatchObject({ revision: 0, stateVersion: 3, components: [{ version: 1 }], tests: [{ status: "pending", durationMinutes: 4.5 }] });
  });

  it("keeps simulation read-only and uses engine results for concurrent test conflicts", () => {
    const project = workspace();
    const original = structuredClone(project.state);
    const changes = [{ componentId: "mount", action: "replaced" }];
    expect(simulateCommit(project.state, changes)).toMatchObject({ affectedTestIds: ["calibration"], estimatedRetestMinutes: 4.5 });
    expect(project.state).toEqual(original);

    const engineerId = project.state.engineers[0].id;
    const started = startTest(project.state, { action: "start", engineerId, testId: "calibration", expectedStateVersion: 3 }, { id: "run", timestamp });
    expect(() => editProject({ ...project, state: started.state }, { type: "remove-dependency", edge: { source: "mount", target: "calibration" } })).toThrow(/running tests/);
    const committed = applyCommit(started.state, {
      engineerId, expectedStateVersion: 4, changes, message: "Replace mount",
    }, { id: "commit", timestamp });
    const completed = completeTest(committed.state, {
      action: "complete", engineerId, expectedStateVersion: 5, runId: started.run.id, result: "passed",
    }, { timestamp });
    expect(completed.state).toMatchObject({ revision: 1, stateVersion: 6, components: [{ version: 2 }], tests: [{ status: "stale" }] });
    expect(completed.run).toMatchObject({ status: "conflict", conflictingComponentIds: ["mount"], componentVersions: { mount: 1 } });
    expect(getReportedTestResult(structuredClone(completed.run))).toBe("passed");
  });

  it("only stales verified tests whose upstream set changes and preserves their snapshot", () => {
    const project = workspace();
    const { state: { engineers: [engineer] } } = project;
    const running = startTest(project.state, { action: "start", engineerId: engineer.id, testId: "calibration", expectedStateVersion: 3 }, { id: "run", timestamp });
    const completion = completeTest(running.state, { action: "complete", engineerId: engineer.id, runId: "run", result: "passed", expectedStateVersion: 4 }, { timestamp });
    const added = editProject({ ...project, state: completion.state }, { type: "add-part", id: "brace", details: mount });
    const another = editProject(added, { type: "add-test", id: "unused", details: calibration });
    const unrelated = editProject(another, { type: "add-dependency", edge: { source: "brace", target: "unused" } });
    expect(unrelated.state.tests.map((test) => test.status)).toEqual(["valid", "pending"]);
    const affected = editProject(unrelated, { type: "add-dependency", edge: { source: "brace", target: "mount" } });
    expect(affected.state.tests.map((test) => test.status)).toEqual(["stale", "pending"]);
    expect(affected.state.tests[0].verifiedVersions).toEqual({ mount: 1 });
    expect(affected.state.testRuns).toEqual(completion.state.testRuns);
    expect(affected.state.revision).toBe(0);
  });

  it("binds separate instances by index and replaces the model without discarding the graph", () => {
    const attached = replaceProjectModel(workspace(), model);
    const linked = editProject(attached, { type: "bind-part", assetId: model.assetId, index: 3, componentId: "mount" });
    const shared = editProject(linked, { type: "bind-part", assetId: model.assetId, index: 7, componentId: "mount" });
    expect(shared.model?.bindings).toEqual({ 3: "mount", 7: "mount" });
    expect(attached.model?.bindings).toEqual({});
    const next = replaceProjectModel(shared, { ...model, assetId: "replacement" });
    expect(next.model?.bindings).toEqual({});
    expect(next.state).toEqual({ ...shared.state, stateVersion: shared.state.stateVersion + 1 });
    expect(() => editProject(next, { type: "bind-part", assetId: model.assetId, index: 3, componentId: "mount" })).toThrow(/no longer available/);
  });
});
