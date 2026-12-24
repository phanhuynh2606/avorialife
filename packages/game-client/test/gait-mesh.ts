import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { dirname, join } from "node:path";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Box3,
  SkinnedMesh,
} from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { clone } from "three/addons/utils/SkeletonUtils.js";
import { mergedBody } from "../src/avatar/merge-parts";
import { clipFitter } from "../src/avatar/retarget";
import { relaxHands } from "../src/avatar/relax-hands";

export const MODELS = new URL(
  "../../../apps/web/public/models/characters/",
  import.meta.url,
);
const require = createRequire(import.meta.url);
const dracoDir = join(
  dirname(require.resolve("three")),
  "../examples/jsm/libs/draco/gltf",
);
const module = { exports: undefined };
runInNewContext(
  await readFile(join(dracoDir, "draco_wasm_wrapper.js"), "utf8"),
  {
    module,
    exports: {},
    require,
    __dirname: dracoDir,
    process,
    console,
    Buffer,
    WebAssembly,
    TextDecoder,
    TextEncoder,
    setTimeout,
    clearTimeout,
  },
);
// The decoder bundled with Three has no declarations. Interop stays in this test loader.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const decoderModule = await (module.exports as any)({
  wasmBinary: await readFile(join(dracoDir, "draco_decoder.wasm")),
});

export async function loadGaitGlb(url: URL) {
  const bytes = await readFile(url);
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString());
  delete json.images;
  delete json.textures;
  delete json.materials;
  for (const mesh of json.meshes ?? [])
    for (const primitive of mesh.primitives) delete primitive.material;
  const bin = bytes.subarray(28 + length);
  const metadata = Buffer.from(JSON.stringify(json));
  const jsonLength = Math.ceil(metadata.length / 4) * 4;
  const glb = Buffer.alloc(28 + jsonLength + bin.length);
  bytes.copy(glb, 0, 0, 12);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(jsonLength, 12);
  glb.write("JSON", 16);
  glb.fill(32, 20, 20 + jsonLength);
  metadata.copy(glb, 20);
  glb.writeUInt32LE(bin.length, 20 + jsonLength);
  glb.write("BIN\0", 24 + jsonLength);
  bin.copy(glb, 28 + jsonLength);
  const draco = new DRACOLoader();
  draco.preload = () => draco;
  draco.decodeDracoFile = (buffer, callback, attributeIDs) => {
    const d = decoderModule;
    const decoder = new d.Decoder();
    const mesh = new d.Mesh();
    const status = decoder.DecodeArrayToMesh(
      new Int8Array(buffer),
      buffer.byteLength,
      mesh,
    );
    if (!status.ok()) throw new Error(status.error_msg());
    const geometry = new BufferGeometry();
    const indices = new d.DracoInt32Array();
    const faces: number[] = [];
    for (let i = 0; i < mesh.num_faces(); i++) {
      decoder.GetFaceFromMesh(mesh, i, indices);
      faces.push(indices.GetValue(0), indices.GetValue(1), indices.GetValue(2));
    }
    geometry.setIndex(faces);
    for (const [name, id] of Object.entries(attributeIDs ?? {})) {
      const attribute = decoder.GetAttributeByUniqueId(mesh, id);
      const data = new d.DracoFloat32Array();
      decoder.GetAttributeFloatForAllPoints(mesh, attribute, data);
      geometry.setAttribute(
        name,
        new Float32BufferAttribute(
          Float32Array.from({ length: data.size() }, (_, i) =>
            data.GetValue(i),
          ),
          attribute.num_components(),
        ),
      );
      d.destroy(data);
    }
    d.destroy(indices);
    d.destroy(mesh);
    d.destroy(decoder);
    callback(geometry);
    return Promise.resolve(geometry);
  };
  const gltf = await new GLTFLoader()
    .setDRACOLoader(draco)
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(
      glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength),
      "",
    );
  gltf.scene.updateMatrixWorld(true);
  if (json.meshes?.length) {
    const box = new Box3().setFromObject(gltf.scene);
    gltf.scene.scale.multiplyScalar(1.6 / (box.max.y - box.min.y));
    gltf.scene.updateMatrixWorld(true);
  }
  return gltf;
}

/** Thân người chơi mặc đồ, chuẩn bị như lúc vào game: tay thả lỏng, `fit` khớp động tác chung sang thân này. */
export async function loadBody(body: "nam" | "nu") {
  const base = await loadGaitGlb(new URL(`wardrobe/${body}/base.glb`, MODELS));
  const scene = clone(mergedBody(base.scene, clone));
  const ref = (await loadGaitGlb(new URL("rest-skeleton.glb", MODELS))).scene;
  relaxHands(scene, ref);
  return { scene, fit: clipFitter(scene, ref) };
}

export function shoeVertices(mesh: SkinnedMesh, side: string) {
  const joints = new Set(
    mesh.skeleton.bones.flatMap((bone, i) =>
      bone.name.endsWith(`${side}Foot`) || bone.name.endsWith(`${side}ToeBase`)
        ? [i]
        : [],
    ),
  );
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const result: number[] = [];
  for (let i = 0; i < position!.count; i++) {
    let weight = 0;
    for (let c = 0; c < 4; c++)
      if (joints.has(skinIndex!.getComponent(i, c)))
        weight += skinWeight!.getComponent(i, c);
    if (weight > 0.9) result.push(i);
  }
  return result;
}
