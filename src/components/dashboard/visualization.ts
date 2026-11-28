// Integration seam for Developer 3's components. When the visualization branch
// is merged, replace these two exports with:
//   export { DependencyGraph } from "../visualization/DependencyGraph";
//   export { RobotModel } from "../visualization/RobotModel";
// Both share the props below, so nothing else in the dashboard changes.
import type { ProjectState } from "../../types";

export interface VisualizationProps {
  state: ProjectState;
  highlightedNodeIds?: string[];
  selectedNodeId?: string;
  onNodeSelect?: (id: string) => void;
}

export { DependencyGraphPlaceholder as DependencyGraph } from "./placeholders/DependencyGraphPlaceholder";
export { RobotModelPlaceholder as RobotModel } from "./placeholders/RobotModelPlaceholder";
