import { useId, type ReactNode } from "react";

import type { RobotRegionId } from "./robot-model";
import styles from "./visualization.module.css";

const motorPositions = [
  { id: "front-left-motor", x: 118, label: "FL" },
  { id: "front-right-motor", x: 248, label: "FR" },
] as const;

const wheelPositions = [[78, 88], [291, 88], [78, 245], [291, 245]] as const;

function Fasteners({ points }: { points: [number, number][] }) {
  return points.map(([x, y]) => (
    <g key={`${x}-${y}`} pointerEvents="none">
      <circle cx={x} cy={y} r="2.4" fill="#101c2d" stroke="#61748b" strokeWidth="0.65" />
      <path d={`M${x - 1.1} ${y}h2.2`} stroke="#6c7f98" strokeWidth="0.6" />
    </g>
  ));
}

interface RobotSchematicProps {
  region(id: RobotRegionId, children: ReactNode, transform?: string): ReactNode;
}

export function RobotSchematic({ region }: RobotSchematicProps) {
  const svgId = useId();
  return (
    <svg className={styles.robotSvg} viewBox="0 0 400 382" xmlns="http://www.w3.org/2000/svg" aria-label="Top-down competition robot with labeled components">
      <defs>
        <pattern id={`${svgId}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0v5" stroke="#52627b" opacity=".24" />
        </pattern>
      </defs>

      <g aria-hidden="true">
        <path d="M200 37v321M58 191h284" stroke="#304563" strokeDasharray="5 5" strokeWidth=".7" />
        <path d="M79 65v-7m242 7v-7M79 61h242M79 319v22m242-22v22M79 337h242M200 328v16" fill="none" stroke="#425671" strokeWidth=".7" />
        <path d="m79 64 6-6m230 6 6-6M79 340l6-6m230 6 6-6m-124 6 6-6" stroke="#637994" strokeWidth=".75" />
        <path d="m195 37 5-6 5 6" fill="none" stroke="#8babd6" strokeWidth="1.15" />
        <text x="200" y="23" textAnchor="middle" className={styles.svgLabel}>FRONT</text>
      </g>

      {region("chassis", <>
        <path className={styles.regionPlate} d="M135 68h130l24 23v201l-24 24H135l-24-24V91z" />
        <path d="M140 77h120l20 21v185l-21 23H141l-21-23V98z" fill="none" stroke="#4f6988" pointerEvents="none" />
        <path d="M145 79h110v12H145zm0 214h110v11H145z" fill={`url(#${svgId}-hatch)`} stroke="#536b88" strokeWidth=".75" pointerEvents="none" />
        <path d="M144 95h112v194H144z" fill="none" stroke="#4a6282" strokeDasharray="3 5" pointerEvents="none" />
        <Fasteners points={[[137,83],[263,83],[137,300],[263,300],[150,158],[250,158],[150,242],[250,242]]} />
      </>)}

      {region("drivetrain", <>
        <path className={styles.regionPlate} d="M118 133h19v104h-19zM263 133h19v104h-19zM145 75h110v15H145z" />
        <path d="M124 139v91m7-91v91m138-91v91m7-91v91M151 82h98" stroke="#657b98" strokeWidth=".75" fill="none" pointerEvents="none" />
        <path d="M120 156h15m-15 20h15m-15 20h15m-15 20h15m130-60h15m-15 20h15m-15 20h15m-15 20h15" stroke="#536b88" strokeWidth=".7" pointerEvents="none" />
      </>)}

      <g aria-hidden="true">
        {wheelPositions.map(([x, y]) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
            <rect width="30" height="54" rx="7" fill="#202c3e" stroke="#617590" />
            <path d="M29 20h13v14H29zM6 4v46m18-46v46m-14-44 10 6m-10 2 10 6m-10 2 10 6m-10 2 10 6m-10 2 10 6m-10 2 7 4"
              transform={x > 200 ? "translate(30) scale(-1 1)" : undefined}
              fill="none" stroke="#647995" strokeWidth=".75" />
          </g>
        ))}
      </g>

      {motorPositions.map(({ id, x, label }) => region(id, <>
        <rect className={styles.regionPlate} width="34" height="32" rx="4" />
        <path d="M8 4v24m5-24v24m5-24v24m5-24v24m5-24v24" fill="none" stroke="#87a0bf" strokeWidth=".75" pointerEvents="none" />
        <Fasteners points={[[4,4],[30,28]]} />
        <text x="17" y="-6" textAnchor="middle" className={styles.svgLabel}>{label}</text>
      </>, `translate(${x} 99)`))}

      {region("wheel-encoder", <>
        <circle className={styles.regionPlate} cx="123" cy="270" r="12" />
        <circle cx="123" cy="270" r="6" fill="none" stroke="#9cb2ce" strokeDasharray="2 2" pointerEvents="none" />
        <path d="M123 266v8m-4-4h8" stroke="#adc8e7" pointerEvents="none" />
      </>)}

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

      {region("motor-controller", <>
        <rect className={styles.regionPlate} x="166" y="254" width="68" height="33" rx="4" />
        <path d="M175 259v23m7-23v23m7-23v23m7-23v23m7-23v23m7-23v23m7-23v23m7-23v23" stroke="#7188a6" strokeWidth=".85" pointerEvents="none" />
        <Fasteners points={[[171,259],[229,282]]} />
        <path d="M175 288v5m7-5v5m35-5v5m7-5v5" stroke="#6886a9" pointerEvents="none" />
      </>)}

      {region("robotic-arm", <>
        <path className={styles.regionPlate} d="M181 131a19 19 0 1 0 38 0 19 19 0 0 0-38 0z" />
        <path className={styles.regionPlate} d="M174 77h20l15 49-9 10-12-4z" />
        <path d="m183 84 14 43m-9-44 14 40" fill="none" stroke="#7b93b1" strokeWidth=".8" pointerEvents="none" />
        <circle className={styles.regionPlate} cx="185" cy="79" r="12" />
        <circle cx="185" cy="79" r="4.5" fill="#152236" stroke="#829dbb" pointerEvents="none" />
        <Fasteners points={[[188,136],[211,129],[200,132]]} />
      </>)}

      {region("gripper", <>
        <path className={styles.regionPlate} d="M174 70V54l8-8h21v8h-17l-4 4v12zm17 0V60l5-4h13v7h-10v7z" />
        <path d="M198 49h5m1 10h5" stroke="#a4bfdc" pointerEvents="none" />
      </>)}

      {region("arm-controller", <>
        <rect className={styles.regionPlate} x="140" y="162" width="24" height="48" rx="4" />
        <path d="M145 170h14m-14 6h14m-14 6h14m-14 6h14m-14 6h14m-14 6h14"
          stroke="#7895b5" strokeWidth=".8" pointerEvents="none" />
      </>)}

      {region("safety-controller", <>
        <rect className={styles.regionPlate} x="239" y="230" width="43" height="32" rx="4" />
        <circle cx="260" cy="246" r="7" fill="#273753" stroke="#aa98a1" pointerEvents="none" />
        <path d="M256 246h8" stroke="#cca4a8" pointerEvents="none" />
      </>)}

      {region("lidar", <>
        <circle className={styles.regionPlate} cx="235" cy="84" r="13" />
        <circle cx="235" cy="84" r="8" fill="none" stroke="#9cb2ce" strokeDasharray="2 2" pointerEvents="none" />
        <circle cx="235" cy="84" r="2.5" fill="#9ab3d2" pointerEvents="none" />
      </>)}

      {region("camera", <>
        <rect className={styles.regionPlate} x="228" y="137" width="34" height="20" rx="4" />
        <circle cx="245" cy="147" r="6" fill="#283b58" stroke="#a4bfdc" pointerEvents="none" />
        <circle cx="245" cy="147" r="2.3" fill="#9ab3d2" pointerEvents="none" />
      </>)}

      {region("imu", <>
        <rect className={styles.regionPlate} x="233" y="102" width="28" height="29" rx="3" />
        <path d="M240 109h14v15h-14zm-4 1h4m-4 4h4m-4 5h4m-4 4h4m14-13h4m-4 4h4m-4 5h4m-4 4h4" stroke="#7a93b4" strokeWidth=".8" fill="none" pointerEvents="none" />
        <path d="M244 119v-6h6m-6 6h6" stroke="#a0bde2" strokeWidth=".7" fill="none" pointerEvents="none" />
      </>)}

      {region("navigation", <>
        <path className={styles.navigationOutline} d="M219 68h34l17 20v61l-10 13h-36" />
        <path className={styles.navigationOutline} d="M268 115h20l19-12h10" />
        <rect className={styles.regionPlate} x="317" y="95" width="32" height="15" rx="3" />
        <text x="333" y="105.5" className={styles.svgLabel} textAnchor="middle">NAV</text>
      </>)}

      <g className={styles.callouts} aria-hidden="true" pointerEvents="none">
        <path d="M174 58h-30l-10-12h-30M167 220h-57l-14 14H54m180 36h59l13 16h43m-79-40h29l12-13h25" />
        <text x="101" y="45" textAnchor="end">GRIP</text>
        <text x="51" y="237" textAnchor="end">BATT</text>
        <text x="340" y="236">SAFE</text>
        <text x="353" y="289">ESC</text>
      </g>
    </svg>
  );
}
