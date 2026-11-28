import { Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";

import type { RobotRegionId } from "./robot-model";
import { initialOrbit, NAVIGATION_ANCHORS, projectRobot, projection, type Orbit } from "./robot-scene";
import styles from "./visualization.module.css";

export type PartAppearance = {
  "data-modified": boolean;
  "data-affected": boolean;
  "data-hypothetical": boolean;
  "data-related": boolean;
  "data-selected": boolean;
  "data-hovered": boolean;
};

type RobotOrbitProps = {
  parts: ReadonlySet<RobotRegionId>;
  appearance(id: RobotRegionId): PartAppearance;
  select(id: RobotRegionId): void;
  hover(id?: RobotRegionId): void;
};

type Drag = { x: number; y: number; orbit: Orbit; moved: boolean; part?: RobotRegionId };

export function RobotOrbit({ parts, appearance, select, hover }: RobotOrbitProps) {
  const [orbit, setOrbit] = useState(initialOrbit);
  const [scale, setScale] = useState(1);
  const drag = useRef<Drag | null>(null);
  const faces = useMemo(() => projectRobot(orbit, scale), [orbit, scale]);
  const project = projection(orbit, scale);
  const navigation = appearance("navigation");
  const showLinks = Object.values(navigation).some(Boolean);

  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    const target = (event.target as Element).closest<SVGElement>("[data-robot-part]");
    const part = target?.dataset.robotPart as RobotRegionId | undefined;
    drag.current = { x: event.clientX, y: event.clientY, orbit, moved: false, part };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current;
    if (!current || !event.isPrimary) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < 4) return;
    current.moved = true;
    hover();
    setOrbit({
      yaw: current.orbit.yaw + dx * 0.013,
      pitch: Math.max(0.23, Math.min(1.38, current.orbit.pitch + dy * 0.009)),
    });
  }

  function pointerUp(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary) return;
    const current = drag.current;
    drag.current = null;
    if (current?.part && !current.moved) select(current.part);
  }

  return (
    <div className={styles.orbit}>
      <svg className={styles.orbitScene} viewBox="0 0 420 382" aria-label="3D model of the competition robot"
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
        onPointerCancel={() => { drag.current = null; }}>
        <ellipse cx="211" cy="225" rx="140" ry="82" fill="#0b1423" opacity=".55" pointerEvents="none" />
        {faces.map(({ id, part, points, color, shade }) => {
          const tracked = part && parts.has(part) ? part : undefined;
          return (
            <polygon key={id} points={points} className={styles.orbitFace}
              style={{ "--face-palette": color, "--face-shade": `${shade}%` } as CSSProperties}
              data-robot-part={tracked}
              {...(tracked && appearance(tracked))}
              onPointerEnter={tracked ? () => { if (!drag.current) hover(tracked); } : undefined}
              onPointerLeave={tracked ? () => { if (!drag.current) hover(); } : undefined} />
          );
        })}
        {parts.has("navigation") && (
          <g className={styles.orbitNavigation} data-robot-part="navigation" {...navigation}
            onPointerEnter={() => hover("navigation")} onPointerLeave={() => hover()}>
            {showLinks && NAVIGATION_ANCHORS.map((anchor, index) => {
              const { x, y } = project(anchor);
              return <path key={index} className={styles.navigationOutline} d={`M331 38H314L${x} ${y}`} />;
            })}
            <rect className={styles.regionPlate} x="331" y="26" width="60" height="22" rx="5" />
            <text x="361" y="41" textAnchor="middle" className={styles.svgLabel}>NAV</text>
          </g>
        )}
      </svg>
      <div className={styles.orbitControls} role="group" aria-label="3D model controls">
        <button type="button" aria-label="Rotate robot left" title="Rotate left" onClick={() => setOrbit(({ yaw, pitch }) => ({ yaw: yaw - 0.38, pitch }))}><RotateCcw size={14} /></button>
        <button type="button" aria-label="Rotate robot right" title="Rotate right" onClick={() => setOrbit(({ yaw, pitch }) => ({ yaw: yaw + 0.38, pitch }))}><RotateCw size={14} /></button>
        <button type="button" aria-label="Zoom robot out" title="Zoom out" disabled={scale <= 0.72} onClick={() => setScale(Math.max(0.72, scale - 0.14))}><Minus size={14} /></button>
        <button type="button" aria-label="Zoom robot in" title="Zoom in" disabled={scale >= 1.42} onClick={() => setScale(Math.min(1.42, scale + 0.14))}><Plus size={14} /></button>
        <button type="button" onClick={() => { setOrbit(initialOrbit); setScale(1); }}>Reset view</button>
      </div>
    </div>
  );
}
