import { getUpstreamComponentIds } from "../../engine/graph";
import { incrementVersion } from "../../engine/versioning";
import type { Component, Dependency, ProjectState, VerificationTest } from "../../types";

export interface ModelPart {
  index: number;
  name: string;
}

export interface ProjectModel {
  assetId: string;
  fileName: string;
  parts: ModelPart[];
  bindings: Record<number, string>;
}

export interface LocalProject {
  id: string;
  name: string;
  state: ProjectState;
  model?: ProjectModel;
}

type PartDetails = Pick<Component, "name" | "category" | "description">;
type TestDetails = Pick<VerificationTest, "name" | "durationMinutes" | "description">;
export type ProjectEdit =
  | { type: "add-part"; id: string; details: PartDetails }
  | { type: "add-test"; id: string; details: TestDetails }
  | { type: "add-dependency" | "remove-dependency"; edge: Dependency }
  | { type: "bind-part"; assetId: string; index: number; componentId?: string; create?: PartDetails };

function required(value: string, field: string) {
  if (!value.trim()) throw new Error(`${field} is required.`);
  return value.trim();
}

export function blankProject(id: string, name: string, engineerName: string): LocalProject {
  return {
    id,
    name: required(name, "Project name"),
    state: {
      revision: 0, stateVersion: 0, components: [], dependencies: [], tests: [], testRuns: [], commits: [],
      engineers: [{ id: `${id}-engineer`, name: engineerName.trim() || "Local engineer", role: "Engineer" }],
    },
  };
}

function addPart(state: ProjectState, id: string, details: PartDetails): ProjectState {
  assertNewId(state, id);
  const component = {
    id, version: 1, name: required(details.name, "Part name"),
    category: required(details.category, "Category"), description: details.description.trim(),
  };
  return { ...state, components: [...state.components, component] };
}

function assertNewId(state: ProjectState, id: string) {
  if (!id || state.components.some((part) => part.id === id) || state.tests.some((test) => test.id === id)) {
    throw new Error("A component or test already uses that ID.");
  }
}

function editDependency(state: ProjectState, edge: Dependency, remove: boolean): ProjectState {
  if (state.testRuns.some((run) => run.status === "running")) {
    throw new Error("Complete all running tests before editing dependencies.");
  }
  if (!state.components.some((part) => part.id === edge.source)
    || ![...state.components, ...state.tests].some((node) => node.id === edge.target)
    || edge.source === edge.target) {
    throw new Error("Choose an upstream part and a different downstream part or test.");
  }
  const matches = (candidate: Dependency) => candidate.source === edge.source && candidate.target === edge.target;
  if (state.dependencies.some(matches) !== remove) {
    throw new Error(remove ? "That dependency no longer exists." : "That dependency already exists.");
  }
  const dependencies = remove ? state.dependencies.filter((candidate) => !matches(candidate)) : [...state.dependencies, edge];
  const next = { ...state, dependencies };
  return {
    ...next,
    tests: state.tests.map((test) => {
      if (test.status !== "valid") return test;
      const before = getUpstreamComponentIds(state, test.id);
      const after = getUpstreamComponentIds(next, test.id);
      // The engine returns both lists in component order.
      return before.length === after.length && before.every((id, index) => id === after[index])
        ? test : { ...test, status: "stale" };
    }),
  };
}

export function editProject(project: LocalProject, edit: ProjectEdit): LocalProject {
  let { state, model } = project;
  switch (edit.type) {
    case "add-part":
      state = addPart(state, edit.id, edit.details);
      break;
    case "add-test": {
      assertNewId(state, edit.id);
      const { name, description, durationMinutes } = edit.details;
      if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) throw new Error("Enter a positive test duration.");
      const test: VerificationTest = {
        id: edit.id, name: required(name, "Test name"), description: description.trim(),
        durationMinutes, status: "pending", verifiedVersions: {},
      };
      state = { ...state, tests: [...state.tests, test] };
      break;
    }
    case "add-dependency":
    case "remove-dependency":
      state = editDependency(state, edit.edge, edit.type === "remove-dependency");
      break;
    case "bind-part": {
      if (!model || model.assetId !== edit.assetId || !model.parts.some((part) => part.index === edit.index)) {
        throw new Error("This model part is no longer available.");
      }
      if (edit.create && edit.componentId) state = addPart(state, edit.componentId, edit.create);
      const bindings = { ...model.bindings };
      if (edit.componentId) {
        if (!state.components.some((part) => part.id === edit.componentId)) throw new Error("Choose an existing tracked part.");
        bindings[edit.index] = edit.componentId;
      } else {
        delete bindings[edit.index];
      }
      model = { ...model, bindings };
      break;
    }
  }
  return { ...project, model, state: { ...state, stateVersion: incrementVersion(state.stateVersion) } };
}

export function replaceProjectModel(project: LocalProject, model: ProjectModel): LocalProject {
  return {
    ...project, model: { ...model, bindings: {} },
    state: { ...project.state, stateVersion: incrementVersion(project.state.stateVersion) },
  };
}
