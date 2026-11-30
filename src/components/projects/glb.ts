import { z } from "zod";

export const MAX_GLB_BYTES = 25 * 1024 * 1024;
const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const exportHint = "Re-export a static glTF 2.0 .glb with embedded buffers and textures.";

const index = z.number().int().nonnegative();
const nodeSchema = z.object({ mesh: index.optional(), children: z.array(index).optional(), name: z.string().optional() });
const manifestSchema = z.object({
  asset: z.object({ version: z.literal("2.0"), minVersion: z.literal("2.0").optional() }),
  extensionsUsed: z.array(z.string()).optional(),
  extensionsRequired: z.array(z.string()).optional(),
  buffers: z.array(z.object({ uri: z.unknown().optional(), byteLength: index })).max(1).optional(),
  bufferViews: z.array(z.object({ buffer: z.literal(0), byteLength: index, byteOffset: index.optional() })).optional(),
  images: z.array(z.object({ uri: z.unknown().optional(), bufferView: index.optional(), mimeType: z.string().optional() })).optional(),
  skins: z.array(z.unknown()).optional(),
  animations: z.array(z.unknown()).optional(),
  meshes: z.array(z.object({
    primitives: z.array(z.object({ attributes: z.object({ POSITION: index }), mode: index.optional() })).min(1),
    weights: z.array(z.number()).optional(),
  })).min(1),
  nodes: z.array(nodeSchema),
  scenes: z.array(z.object({ nodes: z.array(index).optional() })).min(1),
  scene: index.optional(),
});

const compressed = /^(KHR_draco_mesh_compression|[A-Z]+_meshopt_compression|KHR_texture_basisu)$/;
const staticExtensions = new Set([
  "EXT_materials_bump", "EXT_materials_diffuse_roughness", "EXT_mesh_gpu_instancing", "EXT_texture_avif", "EXT_texture_webp",
  "KHR_lights_punctual", "KHR_materials_anisotropy", "KHR_materials_clearcoat", "KHR_materials_dispersion",
  "KHR_materials_emissive_strength", "KHR_materials_ior", "KHR_materials_iridescence", "KHR_materials_sheen",
  "KHR_materials_specular", "KHR_materials_transmission", "KHR_materials_unlit", "KHR_materials_volume",
  "KHR_mesh_quantization", "KHR_texture_transform",
]);

function invalid(message: string): never {
  throw new Error(`${message} ${exportHint}`);
}

/** Validate the container and allow only embedded resources before invoking the renderer's loader. */
export function inspectGlb(bytes: ArrayBuffer) {
  if (bytes.byteLength > MAX_GLB_BYTES) throw new Error("Choose a GLB of 25 MiB or smaller.");
  const view = new DataView(bytes);
  if (view.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC
    || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== view.byteLength
    || view.getUint32(16, true) !== JSON_CHUNK) {
    invalid("This file is not a valid GLB 2.0 container.");
  }
  let json: unknown;
  let binarySize = 0;
  let hasBinary = false;
  for (let offset = 12; offset < view.byteLength;) {
    if (offset + 8 > view.byteLength) invalid("This GLB has a truncated chunk.");
    const size = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (size % 4 || start + size > view.byteLength) invalid("This GLB has an invalid chunk length.");
    if (type === JSON_CHUNK) {
      if (offset !== 12) invalid("This GLB has multiple JSON chunks.");
      try {
        json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes, start, size)));
      } catch {
        invalid("This GLB has invalid JSON.");
      }
    } else if (type === BIN_CHUNK) {
      if (hasBinary || offset !== 20 + view.getUint32(12, true)) invalid("This GLB has misplaced binary data.");
      hasBinary = true;
      binarySize = size;
    }
    offset = start + size;
  }

  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) invalid("This GLB has an invalid manifest or contains no mesh to display.");
  const manifest = parsed.data;
  if (manifest.buffers?.some((buffer) => buffer.uri !== undefined) || manifest.images?.some((image) => image.uri !== undefined)) {
    invalid("This GLB uses separate buffers or textures.");
  }
  if ([...(manifest.extensionsUsed ?? []), ...(manifest.extensionsRequired ?? [])].some((extension) => compressed.test(extension))
    || manifest.images?.some((image) => image.mimeType === "image/ktx2")) {
    invalid("Draco, Meshopt and KTX2 compression are unsupported. Turn compression off.");
  }
  const unsupported = manifest.extensionsRequired?.find((extension) => !staticExtensions.has(extension));
  if (unsupported) invalid(`This GLB requires the unsupported extension ${unsupported}.`);
  if (manifest.animations?.length || manifest.skins?.length || manifest.meshes.some((mesh) => mesh.weights?.length)) {
    invalid("This GLB contains animation, skinning or morph weights. Export the static assembly.");
  }
  const buffer = manifest.buffers?.[0];
  if (!buffer || buffer.byteLength > binarySize || binarySize - buffer.byteLength > 3
    || manifest.bufferViews?.some((entry) => (entry.byteOffset ?? 0) + entry.byteLength > buffer.byteLength)
    || manifest.images?.some((image) => image.bufferView === undefined || !manifest.bufferViews?.[image.bufferView])) {
    invalid("This GLB has missing or invalid embedded data.");
  }

  // A valid glTF node hierarchy is a forest. Reject loops and out-of-range references before Three traverses them.
  const children = new Set<number>();
  for (const node of manifest.nodes) {
    if (node.mesh !== undefined && !manifest.meshes[node.mesh]) invalid("This GLB references a missing mesh.");
    for (const child of node.children ?? []) {
      if (!manifest.nodes[child] || children.has(child)) invalid("This GLB has an invalid node hierarchy.");
      children.add(child);
    }
  }
  const roots = manifest.nodes.flatMap((_, node) => children.has(node) ? [] : [node]);
  const stack = [...roots];
  let visited = 0;
  while (stack.length) {
    const node = manifest.nodes[stack.pop()!];
    visited++;
    for (const child of node.children ?? []) stack.push(child);
  }
  if (visited !== manifest.nodes.length) invalid("This GLB contains a cyclic hierarchy.");
  if (manifest.scenes.some((scene) => scene.nodes?.some((node) => !manifest.nodes[node] || children.has(node)))) {
    invalid("This GLB references an invalid scene root.");
  }
  const scene = manifest.scenes[manifest.scene ?? 0];
  if (!scene?.nodes?.length) invalid("This GLB does not have a default scene to display.");
  return manifest;
}
