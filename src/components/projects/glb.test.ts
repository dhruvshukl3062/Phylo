import { describe, expect, it } from "vitest";
import { inspectGlb, MAX_GLB_BYTES } from "./glb";
import { loadModel } from "./load-model";

function assembly(overrides: Record<string, unknown> = {}) {
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: "2.0" },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ name: "Assembly", children: [1, 2] }, { name: "Bracket", mesh: 0 }, { name: "Bracket", mesh: 0, translation: [2, 0, 0] }],
    scenes: [{ nodes: [0] }],
    ...overrides,
  }));
  const jsonLength = Math.ceil(json.byteLength / 4) * 4;
  const bytes = new ArrayBuffer(28 + jsonLength + 36);
  const view = new DataView(bytes);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.byteLength, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(bytes, 20, jsonLength).fill(32);
  new Uint8Array(bytes, 20).set(json);
  view.setUint32(20 + jsonLength, 36, true);
  view.setUint32(24 + jsonLength, 0x004e4942, true);
  new Float32Array(bytes, 28 + jsonLength).set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  return bytes;
}

describe("static GLB imports", () => {
  it("maps duplicated names and shared geometry by original node index", async () => {
    const model = await loadModel(new Blob([assembly()]));
    try {
      expect(model.parts).toEqual([{ index: 1, name: "Bracket" }, { index: 2, name: "Bracket" }]);
      expect([...model.meshes.values()].sort()).toEqual([1, 2]);
      expect(model.bounds.max.x).toBe(3);
    } finally {
      model.dispose();
    }
  });

  it("reports a corrupt or oversized GLB before decoding", () => {
    expect(() => inspectGlb(assembly().slice(0, 32))).toThrow(/GLB 2.0/);
    expect(() => inspectGlb(new ArrayBuffer(MAX_GLB_BYTES + 1))).toThrow(/25 MiB/);
  });

  it.each([
    { buffers: [{ byteLength: 36, uri: "separate.bin" }] },
    { images: [{ uri: "remote.png" }] },
    { images: [{ uri: "data:image/png;base64,AA==" }] },
  ])("rejects non-binary resources before the loader runs", (overrides) => {
    expect(() => inspectGlb(assembly(overrides))).toThrow(/separate buffers or textures/);
  });

  it.each(["KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_meshopt_compression", "KHR_texture_basisu"])(
    "gives re-export guidance for %s",
    (extension) => expect(() => inspectGlb(assembly({ extensionsUsed: [extension] }))).toThrow(/Turn compression off/),
  );

  it("rejects invalid data ranges, cycles, and non-static models", () => {
    expect(() => inspectGlb(assembly({ bufferViews: [{ buffer: 0, byteLength: 40 }] }))).toThrow(/invalid embedded data/);
    expect(() => inspectGlb(assembly({ nodes: [{ mesh: 0, children: [0] }] }))).toThrow(/cyclic hierarchy/);
    expect(() => inspectGlb(assembly({ animations: [{}] }))).toThrow(/static assembly/);
    expect(() => inspectGlb(assembly({ extensionsRequired: ["VENDOR_custom"] }))).toThrow(/unsupported extension/);
  });
});
