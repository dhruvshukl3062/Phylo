import type { ComponentChange, ProjectState, SimulationResult } from "../types";
import { getAffectedNodes, getDependencyPaths } from "./graph";
import { validateChanges } from "./versioning";

export function simulateCommit(state: ProjectState, changes: readonly ComponentChange[]): SimulationResult {
  const changedIds = validateChanges(state, changes, true);
  const impact = getAffectedNodes(state, changedIds);
  const affectedTests = new Set(impact.affectedTestIds);
  return {
    ...impact,
    estimatedRetestMinutes: state.tests.reduce(
      (minutes, test) => minutes + (affectedTests.has(test.id) ? test.durationMinutes : 0),
      0,
    ),
    dependencyPaths: getDependencyPaths(state, changedIds),
  };
}
