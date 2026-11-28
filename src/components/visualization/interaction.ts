"use client";

import { useState } from "react";

import type { ProjectState } from "../../types";

export interface VisualizationProps {
  state: ProjectState;
  /** Node IDs returned by a hypothetical simulation. */
  highlightedNodeIds?: string[];
  selectedNodeId?: string;
  onNodeSelect?: (id: string) => void;
}

export function useNodeSelection(props: VisualizationProps) {
  const [localSelection, setLocalSelection] = useState<string>();
  const controlled = "selectedNodeId" in props;

  return {
    selectedId: controlled ? props.selectedNodeId : localSelection,
    select(id: string) {
      if (!controlled) setLocalSelection(id);
      props.onNodeSelect?.(id);
    },
  };
}
