import assert from "node:assert/strict";
import { readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

// Install the build tools outside the workspace. Pass their install directory first.
const [toolDir, sourceDir, outputDir] = process.argv.slice(2);
assert(
  toolDir && sourceDir && outputDir,
  "Usage: node scripts/build-helmet-hair.mjs <npm-prefix> <source-dir> <output-dir>",
);
const require = createRequire(resolve(toolDir, "package.json"));
const { Document, NodeIO } = require("@gltf-transform/core");
const {
  EXTMeshoptCompression,
  EXTTextureWebP,
  KHRDracoMeshCompression,
} = require("@gltf-transform/extensions");
const { createDecoderModule } = require("draco3dgltf");
const { mat4, vec3 } = require("gl-matrix");
const { MeshoptEncoder, MeshoptDecoder } = require("meshoptimizer");
const fit = JSON.parse(
  await readFile(new URL("shipper-helmet-fit.json", import.meta.url), "utf8"),
);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions([
    EXTMeshoptCompression,
    EXTTextureWebP,
    KHRDracoMeshCompression,
  ])
  .registerDependencies({
    "draco3d.decoder": await createDecoderModule(),
    "meshopt.decoder": MeshoptDecoder,
  });
const targetName = "HelmetHair";
const presets = [
  "characters/male_01",
  "characters/male_02",
  "characters/female_01",
  "characters/female_02",
  "outfits/male_01_aodai",
  "outfits/female_01_aodai",
];
const MESHOPT = "EXT_meshopt_compression";

function smoothstep(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function encodeGlb(json, bin) {
  const metadata = Buffer.from(JSON.stringify(json));
  const jsonLength = Math.ceil(metadata.length / 4) * 4;
  const binLength = Math.ceil(bin.length / 4) * 4;
  const glb = Buffer.alloc(28 + jsonLength + binLength);
  glb.write("glTF");
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(jsonLength, 12);
  glb.write("JSON", 16);
  glb.fill(32, 20, 20 + jsonLength);
  metadata.copy(glb, 20);
  glb.writeUInt32LE(binLength, 20 + jsonLength);
  glb.write("BIN\0", 24 + jsonLength);
  bin.copy(glb, 28 + jsonLength);
  return glb;
}

async function appendMorph(source, deltas) {
  // Encode only the sparse accessor with glTF Transform so Draco vertex order,
  // original buffers, skins, UVs, and material metadata stay intact.
  const morph = new Document();
  const accessor = morph
    .createAccessor("HelmetHair position deltas", morph.createBuffer())
    .setType("VEC3")
    .setArray(deltas)
    .setSparse(true);
  const primitive = morph
    .createPrimitive()
    .setAttribute("POSITION", accessor)
    .addTarget(
      morph.createPrimitiveTarget().setAttribute("POSITION", accessor),
    );
  morph.createMesh().addPrimitive(primitive);
  const encoded = await io.writeBinary(morph);
  const { json: morphJson, resources } = await io.binaryToJSON(encoded);
  const morphBin = resources["@glb.bin"];
  const { json } = source;
  const vertexAccessor = morphJson.accessors[0];
  assert(vertexAccessor.sparse && vertexAccessor.bufferView === undefined);
  const binOffset = Math.ceil(json.buffers[0].byteLength / 4) * 4;
  const viewOffset = json.bufferViews.length;
  let length = binOffset;
  let fallbackLength = 0;
  const chunks = [];
  for (const [index, view] of morphJson.bufferViews.entries()) {
    const indices = index === vertexAccessor.sparse.indices.bufferView;
    assert(indices || index === vertexAccessor.sparse.values.bufferView);
    const count = vertexAccessor.sparse.count;
    const stride = indices
      ? vertexAccessor.sparse.indices.componentType === 5125
        ? 4
        : 2
      : 12;
    const byteLength = count * stride;
    const bytes = morphBin.subarray(
      view.byteOffset ?? 0,
      (view.byteOffset ?? 0) + byteLength,
    );
    const filtered = indices
      ? bytes
      : MeshoptEncoder.encodeFilterExp(
          new Float32Array(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength / 4,
          ),
          count,
          stride,
          16,
        );
    const mode = indices ? "INDICES" : "ATTRIBUTES";
    const compressed = MeshoptEncoder.encodeGltfBuffer(
      filtered,
      count,
      stride,
      mode,
      0,
    );
    json.bufferViews.push({
      ...view,
      buffer: 1,
      byteLength,
      byteOffset: fallbackLength,
      extensions: {
        [MESHOPT]: {
          buffer: 0,
          byteOffset: length,
          byteLength: compressed.length,
          byteStride: stride,
          count,
          mode,
          filter: indices ? "NONE" : "EXPONENTIAL",
        },
      },
    });
    const padded = Buffer.alloc(Math.ceil(compressed.length / 4) * 4);
    padded.set(compressed);
    chunks.push(padded);
    length += padded.length;
    fallbackLength += Math.ceil(byteLength / 4) * 4;
  }
  vertexAccessor.sparse.indices.bufferView += viewOffset;
  vertexAccessor.sparse.values.bufferView += viewOffset;
  const target = json.accessors.push(vertexAccessor) - 1;
  const mesh = json.meshes.find(({ name }) => name === "output_unwrapped");
  assert(mesh?.primitives.length === 1 && !mesh.primitives[0].targets);
  mesh.primitives[0].targets = [{ POSITION: target }];
  mesh.weights = [0];
  mesh.extras = { ...mesh.extras, targetNames: [targetName] };
  assert(json.buffers.length === 1);
  for (const field of ["extensionsUsed", "extensionsRequired"])
    (json[field] ??= []).push(MESHOPT);
  const original = Buffer.alloc(binOffset);
  original.set(
    source.resources["@glb.bin"].subarray(0, json.buffers[0].byteLength),
  );
  const bin = Buffer.concat([original, ...chunks], length);
  json.buffers[0].byteLength = bin.length;
  json.buffers.push({
    byteLength: fallbackLength,
    extensions: { [MESHOPT]: { fallback: true } },
  });
  return encodeGlb(json, bin);
}

function tuckLongHair(x, y, z, rim, cosine, radius, influence) {
  const [cx, cy, cz] = fit.center;
  const [rx, ry, rz] = fit.radii;
  const depth = y - rim;
  const height = (y - cy) / ry;
  const horizontal = Math.hypot((x - cx) / rx, (z - cz) / rz);
  const limit = Math.sqrt(Math.max(0, 0.98 ** 2 - height ** 2));
  // Fade the tuck across the brow and down the original locks. The crown uses
  // radial projection to keep its curvature at the pole.
  const fringe = 1 - smoothstep((cosine - 0.3) / 0.57);
  const bandDepth = 0.01 + (fit.hairBand - 0.01) * fringe;
  const grip = 1 - smoothstep(Math.max(0, -depth / bandDepth) ** 1.3);
  const start = Math.max(0, limit - 0.035);
  const excess = Math.max(0, horizontal - start);
  // Keep the outer and inner surfaces of each lock in radial order.
  const taper =
    start + (excess * (limit - start)) / (limit - start + excess || 1);
  const tuck = Math.min(1, taper / (horizontal || 1));
  const crown = smoothstep((height - 0.48) / 0.4);
  const radial = Math.min(1, 0.98 / radius);
  const inward =
    1 - ((1 - tuck) * (1 - crown) + (1 - radial) * crown) * grip * influence;
  return [
    cx + (x - cx) * inward,
    y + (cy - y) * (1 - radial) * crown * grip * influence,
    cz + (z - cz) * inward,
  ];
}

async function build(code) {
  const original = await readFile(join(sourceDir, `${code}.glb`));
  const source = await io.binaryToJSON(original);
  const doc = await io.readBinary(original);
  const body = doc
    .getRoot()
    .listNodes()
    .find((node) => node.getName() === "output_unwrapped");
  assert(body?.getSkin() && body.getMesh(), code);
  const mesh = body.getMesh();
  const [primitive] = mesh.listPrimitives();
  assert(mesh.listPrimitives().length === 1, code);
  if (
    primitive.listTargets().some((target) => target.getName() === targetName)
  ) {
    return original;
  }
  const headIndex = body
    .getSkin()
    .listJoints()
    .findIndex((joint) => /^(?:mixamorig:?)?Head$/.test(joint.getName()));
  assert(headIndex >= 0, code);
  const position = primitive.getAttribute("POSITION");
  const joints = primitive.getAttribute("JOINTS_0");
  const weights = primitive.getAttribute("WEIGHTS_0");
  const world = body.getWorldMatrix();
  const inverse = mat4.invert(mat4.create(), world);
  const inverseBind = body
    .getSkin()
    .getInverseBindMatrices()
    .getElement(headIndex, []);
  const head = vec3.transformMat4(
    vec3.create(),
    [0, 0, 0],
    mat4.invert(mat4.create(), inverseBind),
  );
  const vertex = [];
  const point = [];
  const joint = [];
  const weight = [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (let index = 0; index < position.getCount(); index++) {
    vec3.transformMat4(point, position.getElement(index, vertex), world);
    minY = Math.min(minY, point[1]);
    maxY = Math.max(maxY, point[1]);
  }
  const scale = fit.height / (maxY - minY);
  const longHair = code.includes("/female_");
  const delta = new Float32Array(position.getCount() * 3);
  let changed = 0;
  for (let index = 0; index < position.getCount(); index++) {
    joints.getElement(index, joint);
    weights.getElement(index, weight);
    const headWeight = weight.reduce(
      (sum, value, i) => sum + (joint[i] === headIndex ? value : 0),
      0,
    );
    vec3.transformMat4(point, position.getElement(index, vertex), world);
    const [x, y, z] = point.map((value, i) => (value - head[i]) * scale);
    const [cx, cy, cz] = fit.center;
    const [rx, ry, rz] = fit.radii;
    const across = (x - cx) / rx;
    const forward = (z - cz) / rz;
    const cosine = forward / (Math.hypot(across, forward) || 1);
    const rim =
      fit.rim.side +
      cosine *
        (cosine > 0
          ? fit.rim.front - fit.rim.side
          : fit.rim.side - fit.rim.back);
    const radius = Math.hypot(across, (y - cy) / ry, forward);
    if (
      y <= rim - (longHair ? fit.hairBand : 0) ||
      radius <= 0.98 ||
      headWeight <= 0.3
    )
      continue;
    const aboveRim = y - rim;
    const influence = smoothstep((headWeight - 0.3) / 0.4);
    const amount = smoothstep(aboveRim / 0.014) * influence;
    const contraction = Math.min(0, 1 / radius - 1) * amount;
    const compressed = longHair
      ? tuckLongHair(x, y, z, rim, cosine, radius, influence)
      : [x, y, z].map(
          (value, i) => value + (value - fit.center[i]) * contraction,
        );
    if (!longHair) {
      const unseated = smoothstep((radius * (1 + contraction) - 1) / 0.02);
      const underRim = rim - 0.006 * smoothstep(aboveRim / 0.01);
      compressed[1] -=
        Math.max(0, compressed[1] - underRim) * unseated * influence;
    }
    vec3.transformMat4(
      point,
      compressed.map((value, i) => head[i] + value / scale),
      inverse,
    );
    vec3.subtract(point, point, vertex);
    // A fixed 1/8192-unit grid packs losslessly through the meshopt float filter.
    const quantized = point.map(
      (value) => Math.round(value * 8192) / 8192 || 0,
    );
    if (quantized.some(Boolean)) {
      delta.set(quantized, index * 3);
      changed++;
    }
  }
  assert(changed > 0 && changed < position.getCount() / 2, code);
  const output = await appendMorph(source, delta);
  const written = await io.readBinary(output);
  const [result] = written.getRoot().listMeshes()[0].listPrimitives();
  assert.deepEqual(
    result.getAttribute("POSITION").getArray(),
    position.getArray(),
    code,
  );
  assert.deepEqual(
    result.listTargets()[0].getAttribute("POSITION").getArray(),
    delta,
    code,
  );
  console.log(
    `${code}: ${changed}/${position.getCount()} vertices, scale ${scale.toFixed(4)}, ${original.length} -> ${output.length} bytes`,
  );
  return output;
}

for (const code of presets) {
  const output = await build(code);
  const destination = join(outputDir, `${code}.glb`);
  await writeFile(`${destination}.tmp`, output);
  await rename(`${destination}.tmp`, destination);
}
