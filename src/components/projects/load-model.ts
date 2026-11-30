import { Box3, LoadingManager, Vector3, type Material, type Mesh, type Object3D, type Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { inspectGlb, MAX_GLB_BYTES } from "./glb";
import type { ModelPart, ProjectModel } from "./project";

export interface LoadedModel {
  scene: Object3D;
  parts: ModelPart[];
  bounds: Box3;
  meshes: Map<Mesh, number>;
  dispose: () => void;
}

export async function loadModel(asset: Blob): Promise<LoadedModel> {
  if (asset.size > MAX_GLB_BYTES) throw new Error("Choose a GLB of 25 MiB or smaller.");
  const bytes = await asset.arrayBuffer();
  const manifest = inspectGlb(bytes);
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    // The loader creates blob URLs for embedded images. Never fetch URLs supplied by a file.
    if (!url.startsWith("blob:")) throw new Error("Only embedded GLB resources are supported.");
    return url;
  });

  const gltf = await new GLTFLoader(manager).parseAsync(bytes, "").catch(() => {
    throw new Error("The model could not be decoded. Re-export a static GLB with embedded, uncompressed geometry and textures.");
  });
  const meshes = new Map<Mesh, number>();
  const parts = new Map<number, ModelPart>();
  const dispose = () => disposeScenes(gltf.scenes);
  gltf.scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.geometry.getAttribute("position")?.count) return;
    for (let node: Object3D | null = object; node; node = node.parent) {
      const index = gltf.parser.associations.get(node)?.nodes;
      if (index === undefined || manifest.nodes[index]?.mesh === undefined) continue;
      parts.set(index, { index, name: manifest.nodes[index].name?.trim() || `Part ${index + 1}` });
      meshes.set(mesh, index);
      break;
    }
  });

  const bounds = new Box3().setFromObject(gltf.scene);
  const size = bounds.getSize(new Vector3());
  if (!parts.size || bounds.isEmpty() || ![...bounds.min, ...bounds.max, ...size].every(Number.isFinite)
    || Math.max(size.x, size.y, size.z) <= 0) {
    dispose();
    throw new Error("No usable 3D parts were found in the default scene. Export an assembly containing triangle meshes.");
  }
  return { scene: gltf.scene, parts: [...parts.values()].sort((a, b) => a.index - b.index), bounds, meshes, dispose };
}

export async function prepareModel(file: File): Promise<ProjectModel> {
  if (!file.name.toLowerCase().endsWith(".glb")) throw new Error("Choose a .glb file exported as glTF 2.0.");
  const model = await loadModel(file);
  try {
    return { assetId: crypto.randomUUID(), fileName: file.name, parts: model.parts, bindings: {} };
  } finally {
    model.dispose();
  }
}

function disposeScenes(scenes: Object3D[]) {
  const geometries = new Set<Mesh["geometry"]>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const bitmaps = new Set<ImageBitmap>();
  for (const scene of scenes) scene.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    }
  });
  for (const material of materials) {
    for (const property of Object.values(material)) {
      if (property?.isTexture) textures.add(property);
    }
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
    texture.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}
