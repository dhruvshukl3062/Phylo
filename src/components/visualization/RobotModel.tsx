"use client";

import { Box, Compass, Crosshair } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { latestCommit } from "./graph-model";
import { useNodeSelection, type VisualizationProps } from "./interaction";
import { matchRobotRegions, type RobotRegionId } from "./robot-model";
import styles from "./visualization.module.css";

const motorPositions = [
  { id: "motor-fl", x: 79, y: 88, side: "left", label: "FL" },
  { id: "motor-fr", x: 248, y: 88, side: "right", label: "FR" },
  { id: "motor-rl", x: 79, y: 245, side: "left", label: "RL" },
  { id: "motor-rr", x: 248, y: 245, side: "right", label: "RR" },
] as const;

function Fasteners({ points }: { points: [number, number][] }) {
  return points.map(([x, y]) => (
    <g key={`${x}-${y}`}>
      <circle cx={x} cy={y} r="2.4" fill="#101c2d" stroke="#61748b" strokeWidth="0.65" />
      <path d={`M${x - 1.1} ${y}h2.2`} stroke="#6c7f98" strokeWidth="0.6" />
    </g>
  ));
}

export function RobotModel(props: VisualizationProps) {
  const { state, highlightedNodeIds } = props;
  const svgId = useId();
  const tooltipId = useId();
  const [hoveredId, setHoveredId] = useState<string>();
  const [focusedId, setFocusedId] = useState<string>();
  const { selectedId, select } = useNodeSelection(props);
  const matched = matchRobotRegions(state.components);
  const mappedIds = new Set([...matched.values()].map(({ id }) => id));
  const modified = new Set(latestCommit(state)?.changes.map(({ componentId }) => componentId));
  const hypothetical = new Set(highlightedNodeIds);
  const inspected = state.components.find(({ id }) => id === selectedId && mappedIds.has(id));
  const externallySelected = state.tests.find(({ id }) => id === selectedId) ?? state.components.find(({ id }) => id === selectedId);
  const tooltip = state.components.find(({ id }) => id === (focusedId ?? hoveredId) && mappedIds.has(id));

  function region(slot: RobotRegionId, children: ReactNode, transform?: string) {
    const part = matched.get(slot);
    if (!part) return <g key={slot} transform={transform} aria-hidden="true">{children}</g>;
    return (
      <g key={slot} transform={transform} className={styles.robotRegion} role="button" tabIndex={0}
        data-hypothetical={hypothetical.has(part.id)} data-modified={modified.has(part.id)}
        data-hovered={hoveredId === part.id} aria-pressed={selectedId === part.id}
        aria-label={`${part.name}, version ${part.version}${modified.has(part.id) ? ", modified" : ""}${hypothetical.has(part.id) ? ", what-if impact" : ""}`}
        aria-describedby={tooltip?.id === part.id ? tooltipId : undefined}
        onPointerEnter={() => {
          setFocusedId(undefined);
          setHoveredId(part.id);
        }}
        onPointerLeave={() => setHoveredId((current) => current === part.id ? undefined : current)}
        onFocus={() => setFocusedId(part.id)}
        onBlur={() => setFocusedId((current) => current === part.id ? undefined : current)}
        onClick={() => select(part.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            select(part.id);
          }
        }}>
        {children}
      </g>
    );
  }

  return (
    <div className={styles.robot} role="region" aria-label="Robot schematic">
      <div className={styles.schematic}>
        <span className={styles.schematicOrientation} aria-hidden="true"><Compass size={15} /> Top view</span>
        <svg className={styles.robotSvg} viewBox="0 0 400 382" xmlns="http://www.w3.org/2000/svg" aria-label="Top-down competition robot with labeled components">
          <defs>
            <pattern id={`${svgId}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <path d="M0 0v5" stroke="#52627b" opacity=".24" />
            </pattern>
            <linearGradient id={`${svgId}-deck`} x2="0" y2="1">
              <stop stopColor="#263851" stopOpacity=".68" />
              <stop offset="1" stopColor="#121e30" stopOpacity=".89" />
            </linearGradient>
          </defs>

          <g aria-hidden="true">
            <path d="M200 37v321M58 191h284" stroke="#304563" strokeDasharray="5 5" strokeWidth=".7" />
            <path d="M79 65v-7m242 7v-7M79 61h242M79 319v22m242-22v22M79 337h242M200 328v16" fill="none" stroke="#425671" strokeWidth=".7" />
            <path d="m79 64 6-6m230 6 6-6M79 340l6-6m230 6 6-6m-124 6 6-6" stroke="#637994" strokeWidth=".75" />
            <path d="m195 37 5-6 5 6" fill="none" stroke="#8babd6" strokeWidth="1.15" />
            <text x="200" y="23" textAnchor="middle" className={styles.svgLabel}>FRONT</text>
            <path d="M135 68h130l24 23v201l-24 24H135l-24-24V91z" fill={`url(#${svgId}-deck)`} stroke="#7191b5" strokeWidth="1.3" />
            <path d="M140 77h120l20 21v185l-21 23H141l-21-23V98z" fill="none" stroke="#405773" />
            <path d="M145 79h110v12H145zm0 214h110v11H145z" fill={`url(#${svgId}-hatch)`} stroke="#425875" strokeWidth=".75" />
            <path d="M144 95h112v194H144z" fill="none" stroke="#304762" strokeDasharray="3 5" />
            <path d="M110 144H95m195 0h15M110 242H95m195 0h15M136 166h128m-128 73h128" fill="none" stroke="#3b536e" />
            <Fasteners points={[[137,83],[263,83],[137,300],[263,300],[150,158],[250,158],[150,242],[250,242]]} />
          </g>

          {region("drivetrain", <>
            <path className={styles.regionPlate} d="M118 133h19v104h-19zM263 133h19v104h-19zM145 75h110v15H145z" />
            <path d="M124 139v91m7-91v91m138-91v91m7-91v91M151 82h98" stroke="#657b98" strokeWidth=".75" fill="none" pointerEvents="none" />
            <path d="M120 156h15m-15 20h15m-15 20h15m-15 20h15m130-60h15m-15 20h15m-15 20h15m-15 20h15" stroke="#536b88" strokeWidth=".7" pointerEvents="none" />
          </>)}

          {motorPositions.map(({ id, x, y, side, label }) => region(id, <>
            <g transform={side === "right" ? "translate(73 0) scale(-1 1)" : undefined}>
              <rect className={styles.regionPlate} x="0" y="0" width="30" height="54" rx="7" />
              <path d="M6 4v46m18-46v46m-14-44 10 6m-10 2 10 6m-10 2 10 6m-10 2 10 6m-10 2 10 6m-10 2 7 4" stroke="#6b83a0" strokeWidth=".75" fill="none" pointerEvents="none" />
              <path d="M29 20h13v14H29z" fill="#2a3e56" stroke="#697e99" strokeWidth=".8" />
              <rect className={styles.regionPlate} x="39" y="11" width="34" height="32" rx="4" />
              <path d="M47 15v24m5-24v24m5-24v24m5-24v24m5-24v24" fill="none" stroke="#677f9e" strokeWidth=".75" pointerEvents="none" />
              <Fasteners points={[[43,15],[69,39]]} />
            </g>
            <text x={side === "right" ? 60 : 14} y="-7" textAnchor="middle" className={styles.svgLabel}>{label}</text>
          </>, `translate(${x} ${y})`))}

          {region("power-distribution", <>
            <path d="M240 152v109h-28m-50-59h-14v62h40" fill="none" stroke="#7087a2" strokeDasharray="3 3" strokeWidth="1" pointerEvents="none" />
            <rect className={styles.regionPlate} x="232" y="166" width="21" height="57" rx="3" />
            <path d="M237 173h11m-11 7h11m-11 7h11m-11 7h11m-11 7h11m-11 7h11m-11 7h11" stroke="#758ca9" strokeWidth=".75" pointerEvents="none" />
          </>)}

          {region("battery", <>
            <rect className={styles.regionPlate} x="167" y="166" width="62" height="80" rx="5" />
            <path d="M175 174h46v64h-46zM183 178v56m10-56v56m10-56v56m10-56v56" fill="none" stroke="#526e8f" strokeWidth=".75" pointerEvents="none" />
            <path d="M165 183h66v5h-66zm0 41h66v5h-66z" fill="#19283d" stroke="#748ba9" strokeWidth=".8" pointerEvents="none" />
            <path d="M181 165v-4h9v4m13 0v-4h9v4" stroke="#85a1c3" fill="none" pointerEvents="none" />
            <path d="m201 192-9 12h7l-3 12 10-15h-7z" fill="#84a0c5" pointerEvents="none" />
          </>)}

          {region("drive-controller", <>
            <rect className={styles.regionPlate} x="166" y="254" width="68" height="33" rx="4" />
            <path d="M175 259v23m7-23v23m7-23v23m7-23v23m7-23v23m7-23v23m7-23v23m7-23v23" stroke="#7188a6" strokeWidth=".85" pointerEvents="none" />
            <Fasteners points={[[171,259],[229,282]]} />
            <path d="M175 288v5m7-5v5m35-5v5m7-5v5" stroke="#6886a9" pointerEvents="none" />
          </>)}

          {region("arm", <>
            <path className={styles.regionPlate} d="M181 131a19 19 0 1 0 38 0 19 19 0 0 0-38 0z" />
            <path className={styles.regionPlate} d="M174 77h20l15 49-9 10-12-4z" />
            <path d="m183 84 14 43m-9-44 14 40" fill="none" stroke="#7b93b1" strokeWidth=".8" pointerEvents="none" />
            <circle className={styles.regionPlate} cx="185" cy="79" r="12" />
            <path className={styles.regionPlate} d="M176 73V55l7-8h19v7h-15l-3 4v15zm14 0V60l5-4h12v6h-9v11z" />
            <circle cx="185" cy="79" r="4.5" fill="#152236" stroke="#829dbb" pointerEvents="none" />
            <Fasteners points={[[188,136],[211,129],[200,132]]} />
          </>)}

          {region("imu", <>
            <rect className={styles.regionPlate} x="233" y="102" width="28" height="29" rx="3" />
            <path d="M240 109h14v15h-14zm-4 1h4m-4 4h4m-4 5h4m-4 4h4m14-13h4m-4 4h4m-4 5h4m-4 4h4" stroke="#7a93b4" strokeWidth=".8" fill="none" pointerEvents="none" />
            <path d="M244 119v-6h6m-6 6h6" stroke="#a0bde2" strokeWidth=".7" fill="none" pointerEvents="none" />
          </>)}

          <g className={styles.callouts} aria-hidden="true" pointerEvents="none">
            <path d="M176 58h-32l-10-12h-30m157 71h38l12-11h35M167 204h-57l-14 14H54m180 52h59l13 16h43" />
            <text x="101" y="45" textAnchor="end">ARM</text>
            <text x="350" y="109">IMU</text>
            <text x="51" y="221" textAnchor="end">BATT</text>
            <text x="353" y="289">ESC</text>
          </g>
        </svg>
        {tooltip && <div role="tooltip" id={tooltipId} className={styles.robotTooltip}>
          <strong>{tooltip.name}</strong><span>v{tooltip.version}{modified.has(tooltip.id) ? " · Modified" : ""}{hypothetical.has(tooltip.id) ? " · What-if" : ""}</span>
        </div>}
      </div>
      <div className={styles.robotInspector} aria-live="polite">
        {inspected ? (
          <>
            <span className={styles.inspectorIcon}><Box size={17} aria-hidden="true" /></span>
            <div>
              <div className={styles.inspectorHeading}><strong>{inspected.name}</strong><span>v{inspected.version}</span></div>
              <p>{inspected.description}</p>
              <div className={styles.inspectorMeta}>{inspected.category}{modified.has(inspected.id) && <span>Modified</span>}{hypothetical.has(inspected.id) && <span data-hypothetical="true">What-if impact</span>}</div>
            </div>
          </>
        ) : (
          <>
            <span className={styles.inspectorIcon}><Crosshair size={17} aria-hidden="true" /></span>
            <div><div className={styles.inspectorHeading}><strong>{externallySelected?.name ?? "Inspect a component"}</strong></div>
              <p>{externallySelected ? "This node has no region in the schematic." : "Select a part to see its version and details."}</p></div>
          </>
        )}
      </div>
    </div>
  );
}
