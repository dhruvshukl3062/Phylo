"use client";

import { CameraControls, ContactShadows, Environment, Grid, Html, Lightformer, Outlines } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Boxes, Crosshair, Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { Component as ErrorBoundaryBase, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Color, Vector3, type Group, type MeshStandardMaterial, type PerspectiveCamera } from "three";

import type { Component } from "../../types";
import { NAVIGATION_HARDWARE, partTone, type PartAppearance, type RobotRegionId } from "./robot-model";
import { assemblyBounds, buildRobotAssembly, finishes, frameAssembly, type AssemblyPart } from "./robot-scene";
import styles from "./visualization.module.css";

const defaultDirection = new Vector3(6.8, 5.8, 8.8).normalize();
type CameraAction = "reset" | "left" | "right" | "zoom-in" | "zoom-out";

type RobotOrbitProps = {
  parts: ReadonlyMap<RobotRegionId, Component>;
  selectedId?: string;
  appearance(id: RobotRegionId): PartAppearance;
  pulse(id: RobotRegionId): string | undefined;
  select(id: RobotRegionId): void;
  hover(id?: RobotRegionId): void;
  reduceMotion: boolean;
  onUnavailable(): void;
};

class RenderBoundary extends ErrorBoundaryBase<{ onUnavailable(): void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface PieceProps {
  part: AssemblyPart;
  component?: Component;
  appearance?: PartAppearance;
  pulseKey?: string;
  exploded: boolean;
  reduceMotion: boolean;
  select(): void;
  hover(active: boolean): void;
}

function Piece({ part, component, appearance, pulseKey, exploded, reduceMotion, select, hover }: PieceProps) {
  const group = useRef<Group>(null);
  const materials = useRef(new Map<string, MeshStandardMaterial>());
  const pulse = useRef(0);
  const invalidate = useThree((state) => state.invalidate);
  const target = useMemo(() => new Vector3(...part.origin).addScaledVector(new Vector3(...part.offset), exploded ? 1 : 0),
    [exploded, part]);
  const tone = partTone(appearance);
  const outline = appearance?.["data-hovered"] || appearance?.["data-selected"];
  const baseEmission = tone ? .32 : 0;

  useEffect(() => {
    pulse.current = pulseKey && !reduceMotion ? 1.05 : 0;
    invalidate();
  }, [invalidate, pulseKey, reduceMotion]);

  useEffect(() => {
    invalidate();
  }, [invalidate, target, tone, outline]);

  useFrame((_, elapsed) => {
    const delta = Math.min(elapsed, .05);
    const assemblyGroup = group.current;
    const moving = assemblyGroup && assemblyGroup.position.distanceToSquared(target) > .00001;
    if (moving) {
      if (reduceMotion) assemblyGroup.position.copy(target);
      else assemblyGroup.position.lerp(target, 1 - Math.exp(-delta * 7.5));
    }
    pulse.current *= Math.exp(-delta * 3.5);
    if (pulse.current < .012) pulse.current = 0;
    for (const material of materials.current.values()) material.emissiveIntensity = baseEmission + pulse.current;
    if ((!reduceMotion && moving) || pulse.current > 0) invalidate();
  });

  const labelPosition = part.box.getCenter(new Vector3());
  labelPosition.y = part.box.max.y + .14;

  return (
    <group ref={group} position={part.origin} name={part.id ?? part.key}
      onPointerOver={component ? (event) => { event.stopPropagation(); hover(true); } : undefined}
      onPointerOut={component ? () => hover(false) : undefined}
      onClick={component ? (event) => {
        event.stopPropagation();
        if (event.delta < 5) select();
      } : undefined}>
      {part.batches.map(({ finish, geometry }) => {
        const material = finishes[finish];
        const color = tone ? new Color(material.color).lerp(new Color(tone), .24) : material.color;
        return (
          <mesh key={finish} geometry={geometry}>
            <meshStandardMaterial {...material} color={color} emissive={tone ?? "#000000"} emissiveIntensity={baseEmission}
              ref={(surface) => { if (surface) materials.current.set(finish, surface); else materials.current.delete(finish); }} />
            {outline && finish === part.outline && (
              <Outlines thickness={1.3} color={tone ?? "#a9deff"} />
            )}
          </mesh>
        );
      })}
      {component && appearance?.["data-hovered"] && (
        <Html center position={labelPosition} zIndexRange={[6, 1]} style={{ pointerEvents: "none" }}>
          <span className={styles.sceneLabel}>{component.name} <b>v{component.version}</b></span>
        </Html>
      )}
    </group>
  );
}

function CameraRig({ assembly, exploded, selectedId, reduceMotion, command }: {
  assembly: AssemblyPart[];
  exploded: boolean;
  selectedId?: string;
  reduceMotion: boolean;
  command?: { action: CameraAction };
}) {
  const controls = useRef<CameraControls>(null);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { width, height } = useThree((state) => state.size);
  const lastFit = useRef<{ exploded: boolean; selectedId?: string; width: number; height: number } | undefined>(undefined);
  const assembledBounds = useMemo(() => assemblyBounds(assembly, false), [assembly]);
  const explodedBounds = useMemo(() => assemblyBounds(assembly, true), [assembly]);

  function fit(direction: Vector3, focus?: string, animated = true) {
    const navigationIds = focus === "navigation" ? NAVIGATION_HARDWARE : focus ? [focus] : undefined;
    const pieces = navigationIds ? assembly.filter(({ id }) => id && navigationIds.includes(id)) : [];
    const focused = pieces.length > 0;
    const box = focused ? assemblyBounds(pieces, exploded) : exploded ? explodedBounds : assembledBounds;
    const corners = (focused ? pieces : assembly).map((part) => assemblyBounds([part], exploded));
    const { position, target } = frameAssembly(box, direction, camera.fov, width / height, focused ? .74 : .85, corners);
    void controls.current?.setLookAt(...position.toArray(), ...target.toArray(), animated && !reduceMotion);
  }

  useLayoutEffect(() => {
    const control = controls.current;
    if (!control || !width || !height) return;
    const previous = lastFit.current;
    const resized = !previous || previous.width !== width || previous.height !== height;
    const explodedChanged = previous?.exploded !== exploded;
    const selectionChanged = previous?.selectedId !== selectedId;
    lastFit.current = { exploded, selectedId, width, height };
    if (!previous) fit(defaultDirection, undefined, false);
    else if (explodedChanged || resized || selectionChanged) {
      const direction = control.getPosition(new Vector3()).sub(control.getTarget(new Vector3())).normalize();
      const focus = explodedChanged ? undefined : selectedId;
      fit(direction, focus, !resized);
    }
  });

  useEffect(() => {
    const control = controls.current;
    if (!control || !command) return;
    switch (command.action) {
      case "reset": fit(defaultDirection); break;
      case "left": void control.rotate(-.45, 0, !reduceMotion); break;
      case "right": void control.rotate(.45, 0, !reduceMotion); break;
      case "zoom-in": void control.dolly(.85, !reduceMotion); break;
      case "zoom-out": void control.dolly(-.85, !reduceMotion); break;
    }
    // A command is a single user action. Scene changes are handled separately above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  return (
    <CameraControls ref={controls} makeDefault minDistance={2.3} maxDistance={36} minPolarAngle={.18}
      maxPolarAngle={Math.PI / 2 - .03} smoothTime={reduceMotion ? .01 : .27} draggingSmoothTime={.09} />
  );
}

function ContextMonitor({ onUnavailable }: Pick<RobotOrbitProps, "onUnavailable">) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    const lost = (event: Event) => {
      event.preventDefault();
      onUnavailable();
    };
    canvas.addEventListener("webglcontextlost", lost);
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [canvas, onUnavailable]);
  return null;
}

const StudioLighting = memo(function StudioLighting() {
  return (
    <>
      <ambientLight intensity={.63} />
      <hemisphereLight args={["#e5f1ff", "#3c4654", 1.0]} />
      <directionalLight position={[4, 8, 5]} color="#ffecd5" intensity={1.8} />
      <directionalLight position={[-5, 3, -4]} color="#b8d8ff" intensity={1.05} />
      <Environment resolution={128} frames={1} environmentIntensity={.58}>
        <Lightformer intensity={3.3} position={[0, 5, 1]} rotation={[Math.PI / 2, 0, 0]} scale={[7, 4]} />
        <Lightformer intensity={2.2} position={[-4, 2, 0]} rotation={[0, Math.PI / 2, 0]} scale={[4, 3]} />
        <Lightformer intensity={2.3} color="#b8d7ff" position={[1, 2, -5]} rotation={[0, Math.PI, 0]} scale={[5, 2]} />
      </Environment>
    </>
  );
});

const SoftShadow = memo(function SoftShadow() {
  return <ContactShadows position={[0, .004, 0]} opacity={.47} scale={8.2} blur={2.2} far={2.7} resolution={256} frames={1} />;
});

function Scene({ exploded, command, ...props }: RobotOrbitProps & { exploded: boolean; command?: { action: CameraAction } }) {
  const assembly = useMemo(buildRobotAssembly, []);
  useEffect(() => () => {
    for (const part of assembly) for (const { geometry } of part.batches) geometry.dispose();
  }, [assembly]);

  return (
    <>
      <color attach="background" args={["#101926"]} />
      <fog attach="fog" args={["#101926", 14, 33]} />
      <StudioLighting />
      <Grid args={[16, 16]} position={[0, -.012, 0]} cellSize={.35} cellThickness={.55} cellColor="#28405a"
        sectionSize={1.4} sectionThickness={.9} sectionColor="#385672" fadeDistance={9} fadeStrength={1.5} fadeFrom={0} />
      {assembly.map((part) => {
        const id = part.id;
        const component = id && props.parts.get(id);
        return <Piece key={part.key} part={part} component={component || undefined}
          appearance={id && component ? props.appearance(id) : undefined}
          pulseKey={id && component ? props.pulse(id) : undefined} exploded={exploded} reduceMotion={props.reduceMotion}
          select={() => { if (id) props.select(id); }} hover={(active) => props.hover(active ? id : undefined)} />;
      })}
      <group visible={!exploded}>
        <SoftShadow />
      </group>
      <CameraRig assembly={assembly} selectedId={props.selectedId} exploded={exploded} reduceMotion={props.reduceMotion} command={command} />
      <ContextMonitor onUnavailable={props.onUnavailable} />
    </>
  );
}

let supportsWebGL: boolean | undefined;

export function RobotOrbit(props: RobotOrbitProps) {
  const [ready, setReady] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [command, setCommand] = useState<{ action: CameraAction }>();
  const { onUnavailable } = props;

  useEffect(() => {
    if (supportsWebGL === undefined) {
      try {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl2");
        supportsWebGL = !!gl;
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        supportsWebGL = false;
      }
    }
    if (supportsWebGL) setReady(true);
    else onUnavailable();
  }, [onUnavailable]);

  const nav = props.parts.get("navigation");
  const navState = props.appearance("navigation");
  return (
    <div className={styles.orbit} role="region" aria-label="Interactive 3D robot">
      {ready ? (
        <RenderBoundary onUnavailable={onUnavailable}>
          <Canvas camera={{ position: [6, 5, 8], fov: 34, near: .1, far: 70 }}
            dpr={[1, 1.6]} frameloop="demand" gl={{ antialias: true, powerPreference: "high-performance" }}
            fallback={<span className={styles.sceneLoading}>The 3D view requires WebGL 2.</span>}>
            <Scene {...props} exploded={exploded} command={command} />
          </Canvas>
        </RenderBoundary>
      ) : <span className={styles.sceneLoading}>Loading 3D assembly…</span>}
      {nav && (
        <button type="button" className={styles.navigationControl} {...navState} aria-pressed={navState["data-selected"]}
          title="Highlight the IMU, LiDAR and camera"
          onPointerEnter={() => props.hover("navigation")} onPointerLeave={() => props.hover()}
          onClick={() => props.select("navigation")}>{nav.name}</button>
      )}
      <div className={styles.orbitControls} role="group" aria-label="3D model controls">
        <button type="button" aria-label="Rotate robot left" title="Rotate left" onClick={() => setCommand({ action: "left" })}><RotateCcw size={14} /></button>
        <button type="button" aria-label="Rotate robot right" title="Rotate right" onClick={() => setCommand({ action: "right" })}><RotateCw size={14} /></button>
        <button type="button" aria-label="Zoom robot out" title="Zoom out" onClick={() => setCommand({ action: "zoom-out" })}><Minus size={14} /></button>
        <button type="button" aria-label="Zoom robot in" title="Zoom in" onClick={() => setCommand({ action: "zoom-in" })}><Plus size={14} /></button>
        <button type="button" aria-pressed={exploded} onClick={() => setExploded((value) => !value)} title="Toggle exploded assembly">
          <Boxes size={14} /> Exploded
        </button>
        <button type="button" onClick={() => setCommand({ action: "reset" })} title="Reset camera framing">
          <Crosshair size={13} /> Reset view
        </button>
      </div>
    </div>
  );
}
