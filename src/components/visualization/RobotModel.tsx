"use client";

import { Box, Compass, Crosshair } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { latestCommit } from "./graph-model";
import { useNodeSelection, type VisualizationProps } from "./interaction";
import { RobotOrbit, type PartAppearance } from "./RobotOrbit";
import { RobotSchematic } from "./RobotSchematic";
import { matchRobotRegions, NAVIGATION_HARDWARE, type RobotRegionId } from "./robot-model";
import styles from "./visualization.module.css";

export function RobotModel(props: VisualizationProps) {
  const { state, highlightedNodeIds } = props;
  const tooltipId = useId();
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [hoveredId, setHoveredId] = useState<RobotRegionId>();
  const [focusedId, setFocusedId] = useState<RobotRegionId>();
  const { selectedId, select } = useNodeSelection(props);
  const matched = matchRobotRegions(state.components);
  const matchedIds = new Set(matched.keys());
  const commit = latestCommit(state);
  const modified = new Set(commit?.changes.map(({ componentId }) => componentId));
  const affected = new Set(commit?.affectedComponentIds);
  const hypothetical = new Set(highlightedNodeIds);
  const inspected = [...matched.values()].find(({ id }) => id === selectedId);
  const externallySelected = state.tests.find(({ id }) => id === selectedId) ?? state.components.find(({ id }) => id === selectedId);
  const tooltipRegion = focusedId ?? hoveredId;
  const tooltip = tooltipRegion ? matched.get(tooltipRegion) : undefined;
  const inspectNavigation = selectedId === "navigation" || tooltipRegion === "navigation";
  const navigationNames = NAVIGATION_HARDWARE.flatMap((id) => matched.get(id)?.name ?? []);

  function appearance(id: RobotRegionId): PartAppearance {
    return {
      "data-modified": modified.has(id),
      "data-affected": affected.has(id) && !modified.has(id),
      "data-hypothetical": hypothetical.has(id),
      "data-related": inspectNavigation && NAVIGATION_HARDWARE.includes(id),
      "data-selected": selectedId === id,
      "data-hovered": tooltipRegion === id,
    };
  }

  function hover(id?: RobotRegionId) {
    setFocusedId(undefined);
    setHoveredId(id);
  }

  function region(id: RobotRegionId, children: ReactNode, transform?: string) {
    const part = matched.get(id);
    if (!part) return <g key={id} transform={transform} aria-hidden="true">{children}</g>;
    return (
      <g key={id} transform={transform} className={styles.robotRegion} role="button" tabIndex={0}
        {...appearance(id)} aria-pressed={selectedId === id}
        aria-label={`${part.name}, version ${part.version}${modified.has(id) ? ", modified" : ""}${hypothetical.has(id) ? ", what-if impact" : ""}`}
        aria-describedby={tooltip?.id === id ? tooltipId : undefined}
        onPointerEnter={() => hover(id)}
        onPointerLeave={() => setHoveredId((current) => current === id ? undefined : current)}
        onFocus={() => setFocusedId(id)}
        onBlur={() => setFocusedId((current) => current === id ? undefined : current)}
        onClick={() => select(id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            select(id);
          }
        }}>
        {children}
      </g>
    );
  }

  return (
    <div className={styles.robot} role="region" aria-label="Robot visualization">
      <div className={styles.robotToolbar}>
        <div className={styles.modeButtons} role="group" aria-label="Robot view">
          {(["2d", "3d"] as const).map((view) => (
            <button key={view} type="button" aria-pressed={mode === view} onClick={() => { hover(); setMode(view); }}>{view.toUpperCase()}</button>
          ))}
        </div>
        <select aria-label="Inspect robot component" value={inspected?.id ?? ""} onChange={(event) => {
          if (event.target.value) select(event.target.value);
        }}>
          <option value="" disabled>Inspect a component</option>
          {[...matched].map(([id, part]) => <option key={id} value={id}>{part.name}</option>)}
        </select>
      </div>
      <div className={styles.schematic}>
        <span className={styles.schematicOrientation} aria-hidden="true"><Compass size={15} />{mode === "2d" ? "Top view" : "Drag to orbit"}</span>
        {mode === "2d" ? <RobotSchematic region={region} /> : (
          <RobotOrbit parts={matchedIds} appearance={appearance} select={select} hover={hover} />
        )}
        {tooltip && (
          <div role="tooltip" id={tooltipId} className={styles.robotTooltip}>
            <strong>{tooltip.name}</strong>
            <span>v{tooltip.version}{modified.has(tooltip.id) ? " · Modified" : ""}{hypothetical.has(tooltip.id) ? " · What-if" : ""}</span>
          </div>
        )}
      </div>
      <div className={styles.robotInspector} aria-live="polite">
        {inspected ? (
          <>
            <span className={styles.inspectorIcon}><Box size={17} aria-hidden="true" /></span>
            <div>
              <div className={styles.inspectorHeading}><strong>{inspected.name}</strong><span>v{inspected.version}</span></div>
              <p>{inspected.description}</p>
              {inspected.id === "navigation" && navigationNames.length > 0 && <p>{navigationNames.join(" · ")}</p>}
              <div className={styles.inspectorMeta}>
                {inspected.category}
                {modified.has(inspected.id) ? <span>Modified</span> : affected.has(inspected.id) && <span>Downstream impact</span>}
                {hypothetical.has(inspected.id) && <span data-hypothetical="true">What-if impact</span>}
              </div>
            </div>
          </>
        ) : (
          <>
            <span className={styles.inspectorIcon}><Crosshair size={17} aria-hidden="true" /></span>
            <div>
              <div className={styles.inspectorHeading}><strong>{externallySelected?.name ?? "Inspect a component"}</strong></div>
              <p>{externallySelected ? "This node has no region in the robot model." : "Select a part to see its version and details."}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
