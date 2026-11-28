import type { ProjectState } from "../types";
import { createInitialProjectState } from "../data/robot";

// Seed comes from the engine team's demo robot (src/data/robot.ts). Every call returns fresh data.
export function createSeedState(): ProjectState {
  return createInitialProjectState();
}
