"use client";

// TEMPORARY stand-in for Developer 3's RobotModel schematic.
import { Bot } from "lucide-react";

import type { VisualizationProps } from "../visualization";

export function RobotModelPlaceholder({ state, highlightedNodeIds = [], selectedNodeId }: VisualizationProps) {
  const selected = state.components.find((c) => c.id === selectedNodeId);
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <Bot size={28} className="text-faint" />
        <p className="text-[13px] text-fg">Robot schematic</p>
        <p className="max-w-xs text-[12px] text-muted">
          Placeholder for RobotModel (Developer 3). Receives {state.components.length} components,{" "}
          {highlightedNodeIds.length} highlighted{selected ? `, selected: ${selected.name}` : ""}.
        </p>
      </div>
    </div>
  );
}
