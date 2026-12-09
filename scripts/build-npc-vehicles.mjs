import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Build tools stay outside the workspace, as in build-helmet-hair.mjs.
assert(
  process.argv[2],
  "Usage: node scripts/build-npc-vehicles.mjs <npm-prefix>",
);
const require = createRequire(resolve(process.argv[2], "package.json"));
const { NodeIO } = require("@gltf-transform/core");
const {
  ALL_EXTENSIONS,
  KHRDracoMeshCompression,
} = require("@gltf-transform/extensions");
const {
  getBounds,
  weld,
  dequantize,
  compactPrimitive,
  prune,
  meshopt,
} = require("@gltf-transform/functions");
const { createDecoderModule } = require("draco3dgltf");
const {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} = require("meshoptimizer");
await Promise.all([
  MeshoptDecoder.ready,
  MeshoptEncoder.ready,
  MeshoptSimplifier.ready,
]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await createDecoderModule(),
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
const directory = resolve("apps/web/public/models/vehicles");
await mkdir(resolve(directory, "npc"), { recursive: true });
for (const name of [
  "npc_lp2",
  "npc_lp3",
  "npc_lp4",
  "npc_lp7",
  "npc_lp8",
  "npc_lp9",
  "npc_lp10",
  "bicycle",
  "ebike",
]) {
  const car = name.startsWith("npc_");
  const doc = await io.read(
    resolve(directory, car ? `lab/${name}.glb` : `${name}.glb`),
  );
  doc
    .getRoot()
    .listExtensionsUsed()
    .find((extension) => extension instanceof KHRDracoMeshCompression)
    ?.dispose();
  const scene = doc.getRoot().listScenes()[0];
  if (name === "ebike") {
    await doc.transform(dequantize(), weld());
    for (const mesh of doc.getRoot().listMeshes())
      for (const primitive of mesh.listPrimitives()) {
        const node = doc
          .getRoot()
          .listNodes()
          .find((node) => node.getMesh() === mesh);
        if (node.getName() === "steer") {
          const matrix = node.getWorldMatrix();
          const positions = primitive.getAttribute("POSITION").getArray();
          const indices = primitive.getIndices().getArray();
          const kept = [];
          const worldY = (i) =>
            matrix[1] * positions[i * 3] +
            matrix[5] * positions[i * 3 + 1] +
            matrix[9] * positions[i * 3 + 2] +
            matrix[13];
          // The non-mirror handlebar tops at 1.021 m; remove both mirrors above it before decimation.
          for (let i = 0; i < indices.length; i += 3)
            if (
              [indices[i], indices[i + 1], indices[i + 2]].every(
                (vertex) => worldY(vertex) <= 1.025,
              )
            )
              kept.push(indices[i], indices[i + 1], indices[i + 2]);
          assert(
            kept.length < indices.length,
            "Expected to remove ebike mirrors",
          );
          primitive.setIndices(
            primitive.getIndices().clone().setArray(new Uint32Array(kept)),
          );
          compactPrimitive(primitive);
        }
        const positions = primitive.getAttribute("POSITION").getArray();
        const normals = primitive.getAttribute("NORMAL").getArray();
        const uv = primitive.getAttribute("TEXCOORD_0").getArray();
        const attributes = new Float32Array((positions.length / 3) * 5);
        for (let i = 0; i < positions.length / 3; i++) {
          attributes.set(normals.subarray(i * 3, i * 3 + 3), i * 5);
          attributes.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3);
        }
        const indices = primitive.getIndices().getArray();
        // Permit seam collapses, while weighting UVs/normals to preserve the painted silhouette.
        const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
          indices,
          positions,
          3,
          attributes,
          5,
          [0.05, 0.05, 0.05, 0.1, 0.1],
          null,
          Math.floor((indices.length * 0.08) / 3) * 3,
          0.08,
          ["Permissive"],
        );
        primitive.setIndices(primitive.getIndices().clone().setArray(reduced));
        compactPrimitive(primitive);
      }
    await doc.transform(prune());
  }
  const { min, max } = getBounds(scene);
  const origin = doc
    .createNode("ground-origin")
    .setTranslation([
      car ? -(min[0] + max[0]) / 2 : 0,
      -min[1],
      car ? -(min[2] + max[2]) / 2 : 0,
    ]);
  for (const child of scene.listChildren()) origin.addChild(child);
  scene.addChild(origin);
  const triangles = doc
    .getRoot()
    .listMeshes()
    .reduce(
      (sum, mesh) =>
        sum +
        mesh
          .listPrimitives()
          .reduce(
            (n, p) =>
              n +
              (p.getIndices()?.getCount() ??
                p.getAttribute("POSITION").getCount()) /
                3,
            0,
          ),
      0,
    );
  assert(
    triangles <= 3000,
    `${name}: ${triangles} triangles exceeds NPC budget`,
  );
  const bounds = getBounds(scene);
  if (name === "ebike")
    assert(
      bounds.max[1] < 1.03,
      "NPC ebike still contains geometry above the mirror-free handlebar",
    );
  assert(Math.abs(bounds.min[1]) < 0.002, `${name}: wheels must touch ground`);
  if (!car)
    for (const wheel of ["wheel_front", "wheel_rear"])
      assert(
        doc
          .getRoot()
          .listNodes()
          .some((node) => node.getName() === wheel),
        `${name}: missing ${wheel}`,
      );
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const output = resolve(directory, `npc/${name}.glb`);
  await io.write(output, doc);
  const exported = await io.read(output);
  assert(exported.getRoot().listMeshes().length > 0, `${name}: empty export`);
  if (!car)
    for (const wheel of ["wheel_front", "wheel_rear"])
      assert(
        exported
          .getRoot()
          .listNodes()
          .some((node) => node.getName() === wheel),
        `${name}: exported wheel name changed`,
      );
  console.log(JSON.stringify({ name, triangles, bounds, output }));
}
