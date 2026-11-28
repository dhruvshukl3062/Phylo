import type { ComponentVersions, ProjectState } from "../types";

/** Missing components also conflict with a captured version. Unrelated ones do not. */
export function getConflictingComponentIds(
  state: ProjectState,
  capturedVersions: ComponentVersions,
): string[] {
  const current = new Map(state.components.map((component) => [component.id, component.version]));
  return Object.keys(capturedVersions).filter((id) => capturedVersions[id] !== current.get(id));
}
