"use client";

import { Box, Compass, Crosshair } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useId, useMemo, useState, type ReactNode } from "react";

import { conflictingComponents, getPropagation, getTestDisplay, latestCommit } from "./graph-model";
import { useNodeSelection, type VisualizationProps } from "./interaction";
import { RobotSchematic } from "./RobotSchematic";
import { matchRobotRegions, NAVIGATION_HARDWARE, type PartAppearance, type RobotRegionId } from "./robot-model";
import { usePropagationTimeline } from "./use-propagation";
import styles from "./visualization.module.css";

const RobotOrbit = dynamic(() => import("./RobotOrbit").then((module) => module.RobotOrbit), {
  ssr: false,
  loading: () => <div className={styles.sceneLoading}>Loading 3D assembly…</div>,
});

export function RobotModel(props: VisualizationProps) {
  const { state, highlightedNodeIds } = props;
  const tooltipId = useId();
  const [mode, setMode] = useState<"2d" | "3d">("3d");
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [hoveredId, setHoveredId] = useState<RobotRegionId>();
  const [focusedId, setFocusedId] = useState<RobotRegionId>();
  const { selectedId, select } = useNodeSelection(props);
  const matched = matchRobotRegions(state.components);
  const commit = useMemo(() => latestCommit(state), [state]);
  const propagation = useMemo(() => getPropagation(state.dependencies, commit), [commit, state.dependencies]);
  const timeline = usePropagationTimeline(state, commit, propagation.lastStage);
  const modified = propagation.modified;
  const affected = new Set(commit?.affectedComponentIds);
  const conflicts = useMemo(() => conflictingComponents(state.testRuns), [state.testRuns]);
  const hypothetical = new Set(highlightedNodeIds);
  const inspected = [...matched.values()].find(({ id }) => id === selectedId);
  const externallySelected = state.tests.find(({ id }) => id === selectedId) ?? state.components.find(({ id }) => id === selectedId);
  const testDisplays = useMemo(() => getTestDisplay(state), [state]);
  const verification = selectedId === undefined ? undefined : testDisplays.get(selectedId);
  const tooltipRegion = focusedId ?? hoveredId;
  const tooltip = tooltipRegion ? matched.get(tooltipRegion) : undefined;
  const inspectNavigation = selectedId === "navigation" || tooltipRegion === "navigation";
  const navigationNames = NAVIGATION_HARDWARE.flatMap((id) => matched.get(id)?.name ?? []);
  const returnToSchematic = useCallback(() => {
    setHoveredId(undefined);
    setFocusedId(undefined);
    setWebglUnavailable(true);
    setMode("2d");
  }, []);

  function arrived(id: RobotRegionId) {
    const stage = propagation.nodeStages.get(id);
    return stage !== undefined && stage <= timeline.phase;
  }

  function appearance(id: RobotRegionId): PartAppearance {
    return {
      "data-modified": modified.has(id),
      "data-affected": affected.has(id) && !modified.has(id) && arrived(id),
      "data-hypothetical": hypothetical.has(id),
      "data-conflict": conflicts.has(id),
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
        aria-label={`${part.name}, version ${part.version}${modified.has(id) ? ", modified" : ""}${hypothetical.has(id) ? ", what-if impact" : ""}${conflicts.has(id) ? ", verification conflict" : ""}`}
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
            <button key={view} type="button" aria-pressed={mode === view} onClick={() => {
              hover();
              if (view === "3d") setWebglUnavailable(false);
              setMode(view);
            }}>{view.toUpperCase()}</button>
          ))}
        </div>
        <select aria-label="Inspect robot component" value={inspected?.id ?? ""} onChange={(event) => {
          if (event.target.value) select(event.target.value);
        }}>
          <option value="" disabled>Inspect a component</option>
          {[...matched].map(([id, part]) => <option key={id} value={id}>{part.name}</option>)}
        </select>
      </div>
      {webglUnavailable && <div className={styles.fallbackNotice} role="status">WebGL is unavailable. Showing the 2D schematic.</div>}
      <div className={styles.schematic} data-mode={mode}>
        <span className={styles.schematicOrientation} aria-hidden="true"><Compass size={15} />{mode === "2d" ? "Top view" : "Drag to orbit · Right-drag to pan"}</span>
        {mode === "2d" ? <RobotSchematic region={region} /> : (
          <RobotOrbit parts={matched} selectedId={selectedId} appearance={appearance}
            pulse={(id) => arrived(id) ? timeline.animateId : undefined} select={select} hover={hover}
            reduceMotion={timeline.reduceMotion} onUnavailable={returnToSchematic} />
        )}
        {tooltip && mode === "2d" && (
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
                {conflicts.has(inspected.id) && <span data-conflict="true">Verification conflict</span>}
              </div>
            </div>
          </>
        ) : (
          <>
            <span className={styles.inspectorIcon}><Crosshair size={17} aria-hidden="true" /></span>
            <div>
              <div className={styles.inspectorHeading}><strong>{externallySelected?.name ?? "Inspect a component"}</strong></div>
              <p>{externallySelected ? "This node has no region in the robot model." : "Select a part to see its version and details."}</p>
              {verification && (
                <div className={styles.inspectorTestStatus}>
                  <span className={styles.status} data-status={verification.status}>{verification.status}</span>
                  {verification.runConflict && <span className={styles.conflictBadge}>Conflict</span>}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
