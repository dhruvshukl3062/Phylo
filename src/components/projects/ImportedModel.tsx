"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Color, MathUtils, Vector3, type Material, type Mesh, type PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { loadModel, type LoadedModel } from "./load-model";
import { readModel } from "./store";

type TintMaterial = Material & { color?: Color; emissive?: Color; emissiveIntensity?: number };

class RenderBoundary extends Component<{ children: ReactNode; onUnavailable: (message: string) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onUnavailable("3D rendering is unavailable. Use the parts list below."); }
  render() { return this.state.failed ? null : this.props.children; }
}

function CameraFrame({ radius, reset }: { radius: number; reset: number }) {
  const { camera, size, invalidate } = useThree();
  const [controls, setControls] = useState<OrbitControlsImpl | null>(null);
  const framed = useRef<{ controls: OrbitControlsImpl; reset: number } | undefined>(undefined);
  useLayoutEffect(() => {
    if (!controls || !size.width || !size.height) return;
    if (framed.current?.controls === controls && framed.current?.reset === reset) return;
    framed.current = { controls, reset };
    const fov = MathUtils.degToRad((camera as PerspectiveCamera).fov / 2);
    const halfAngle = Math.atan(Math.tan(fov) * Math.min(1, size.width / size.height));
    const distance = radius / Math.sin(halfAngle) * 1.22;
    camera.position.copy(new Vector3(1.2, 0.9, 1.45).normalize().multiplyScalar(distance));
    controls.target.set(0, 0, 0);
    controls.update();
    controls.saveState();
    invalidate();
  }, [camera, controls, invalidate, radius, reset, size.height, size.width]);
  return <OrbitControls ref={setControls} enableDamping minDistance={0.04} maxDistance={80} />;
}

function ModelScene({ model, tones, reset, onSelect, onHover, onUnavailable }: {
  model: LoadedModel;
  tones: ReadonlyMap<number, string>;
  reset: number;
  onSelect: (index: number) => void;
  onHover: (index?: number) => void;
  onUnavailable: (message: string) => void;
}) {
  const { gl, invalidate } = useThree();
  useEffect(() => {
    const lost = (event: Event) => {
      event.preventDefault();
      onUnavailable("The 3D context was lost. Use the parts list below.");
    };
    gl.domElement.addEventListener("webglcontextlost", lost);
    return () => gl.domElement.removeEventListener("webglcontextlost", lost);
  }, [gl, onUnavailable]);

  useLayoutEffect(() => {
    const restore: (() => void)[] = [];
    for (const [mesh, index] of model.meshes) {
      const tone = tones.get(index);
      if (!tone) continue;
      const original = mesh.material;
      const color = new Color(tone);
      const tint = (material: Material) => {
        const next: TintMaterial = material.clone();
        next.color?.lerp(color, 0.58);
        if (next.emissive) {
          next.emissive.copy(color);
          next.emissiveIntensity = 0.47;
        }
        restore.push(() => next.dispose());
        return next;
      };
      mesh.material = Array.isArray(original) ? original.map(tint) : tint(original);
      restore.push(() => { mesh.material = original; });
    }
    invalidate();
    return () => restore.forEach((undo) => undo());
  }, [invalidate, model, tones]);

  const dimensions = model.bounds.getSize(new Vector3());
  const scale = 3.4 / Math.max(dimensions.x, dimensions.y, dimensions.z);
  const offset = model.bounds.getCenter(new Vector3()).multiplyScalar(-scale);
  return (
    <>
      <ambientLight intensity={1.35} />
      <directionalLight position={[4, 6, 5]} intensity={2.5} />
      <directionalLight position={[-4, 2, -5]} color="#afc8ff" intensity={1.2} />
      <gridHelper args={[18, 30, "#323c4c", "#242c37"]} position={[0, -dimensions.y * scale / 2 - 0.025, 0]} />
      <group position={offset} scale={scale}>
        <primitive object={model.scene} dispose={null}
          onClick={(event: ThreeEvent<MouseEvent>) => {
            if (event.delta > 4) return;
            const index = model.meshes.get(event.object as Mesh);
            if (index !== undefined) { event.stopPropagation(); onSelect(index); }
          }}
          onPointerOver={(event: ThreeEvent<PointerEvent>) => {
            const index = model.meshes.get(event.object as Mesh);
            if (index !== undefined) { event.stopPropagation(); onHover(index); }
          }}
          onPointerOut={() => onHover()} />
      </group>
      <CameraFrame radius={dimensions.length() * scale / 2} reset={reset} />
    </>
  );
}

export function ImportedModel({ assetId, tones, reset, onHover, onSelect, onUnavailable }: {
  assetId: string;
  tones: ReadonlyMap<number, string>;
  reset: number;
  onHover: (index?: number) => void;
  onSelect: (index: number) => void;
  onUnavailable: (message: string) => void;
}) {
  const [model, setModel] = useState<LoadedModel>();
  useEffect(() => {
    // Check before parsing to keep the parts list responsive on machines without WebGL 2.
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) {
        onUnavailable("WebGL 2 is unavailable. Use the parts list below.");
        return;
      }
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      onUnavailable("WebGL 2 is unavailable. Use the parts list below.");
      return;
    }
    let cancelled = false;
    let loaded: LoadedModel | undefined;
    void readModel(assetId).then(loadModel).then((result) => {
      if (cancelled) { result.dispose(); return; }
      loaded = result;
      setModel(result);
    }).catch((error: unknown) => {
      if (!cancelled) onUnavailable(error instanceof Error ? error.message : "Could not open the saved model.");
    });
    return () => { cancelled = true; loaded?.dispose(); };
  }, [assetId, onUnavailable]);

  return model ? (
    <RenderBoundary onUnavailable={onUnavailable}>
      <Canvas frameloop="demand" dpr={[1, 1.5]} gl={{ antialias: true }}
        camera={{ position: [4, 4, 5], fov: 36, near: 0.01, far: 150 }}
        fallback={<p className="p-4 text-xs text-muted">WebGL 2 is unavailable. Use the parts list below.</p>}>
        <ModelScene model={model} tones={tones} reset={reset} onSelect={onSelect} onHover={onHover} onUnavailable={onUnavailable} />
      </Canvas>
    </RenderBoundary>
  ) : <div role="status" className="grid h-full place-items-center text-xs text-muted">Opening 3D model…</div>;
}
