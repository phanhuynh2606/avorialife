import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const modulePath = process.env.MESHOPT_MODULE ?? resolve(
  root, "node_modules/.pnpm/meshoptimizer@1.1.1/node_modules/meshoptimizer/index.js",
);
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await import(pathToFileURL(modulePath));
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const extension = "EXT_meshopt_compression";
const [mode, input, output, triangleBudget] = process.argv.slice(2);
const source = readFileSync(input);
const end = 20 + source.readUInt32LE(12);
const doc = JSON.parse(source.subarray(20, end));
const bin = source.subarray(end + 8);
const chunks = [];
let length = 0;
const append = (bytes) => {
  const start = length;
  const pad = (4 - bytes.length % 4) % 4;
  chunks.push(bytes, Buffer.alloc(pad));
  length += bytes.length + pad;
  return start;
};
const slice = ({ byteOffset = 0, byteLength }) => bin.subarray(byteOffset, byteOffset + byteLength);

if (mode === "decode") {
  const decodedViews = [];
  for (const view of doc.bufferViews) {
    const compressed = view.extensions?.[extension];
    const data = compressed ? Buffer.alloc(view.byteLength) : slice(view);
    if (compressed) {
      MeshoptDecoder.decodeGltfBuffer(data, compressed.count, compressed.byteStride,
        slice(compressed), compressed.mode, compressed.filter);
      delete view.extensions;
    }
    view.buffer = 0;
    view.byteOffset = append(data);
    decodedViews.push(data);
  }
  if (triangleBudget) simplifyGeometry(Number(triangleBudget), decodedViews);
  for (const key of ["extensionsUsed", "extensionsRequired"]) {
    doc[key] = (doc[key] ?? []).filter((name) => name !== extension);
    if (!doc[key].length) delete doc[key];
  }
  doc.buffers = [{ byteLength: length }];
} else if (mode === "encode") {
  const accessors = new Map(doc.accessors.map((a) => [a.bufferView, a]));
  const semantics = new Map(doc.meshes.flatMap((mesh) => mesh.primitives.flatMap((p) =>
    Object.entries(p.attributes).map(([semantic, index]) => [doc.accessors[index].bufferView, semantic]),
  )));
  let fallback = 0;
  doc.bufferViews.forEach((view, id) => {
    const data = slice(view);
    const accessor = accessors.get(id);
    if (!accessor) {
      view.byteOffset = append(data);
      return;
    }
    const count = accessor.count;
    const stride = view.byteLength / count;
    const mode = view.target === 34963 ? "TRIANGLES" : "ATTRIBUTES";
    const semantic = semantics.get(id);
    const bits = semantic === "NORMAL" ? 14 : semantic?.startsWith("TEXCOORD_") ? 16 : undefined;
    const floats = bits ? new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4) : undefined;
    const input = floats ? MeshoptEncoder.encodeFilterExp(floats, count, stride, bits, "Separate") : data;
    const filter = floats ? "EXPONENTIAL" : undefined;
    const compressed = MeshoptEncoder.encodeGltfBuffer(input, count, stride, mode, 0);
    const decoded = Buffer.alloc(data.length);
    MeshoptDecoder.decodeGltfBuffer(decoded, count, stride, compressed, mode, filter);
    // The triangle codec may rotate triangle indices without changing winding.
    if (floats) {
      const epsilon = 2 ** (1 - bits);
      for (let i = 0; i < floats.length; i++) {
        if (Math.abs(decoded.readFloatLE(i * 4) - floats[i]) > epsilon)
          throw Error(`Meshopt changed ${semantic} beyond its precision budget`);
      }
    } else if (mode === "ATTRIBUTES" && !data.equals(decoded)) {
      throw Error("Meshopt round trip changed positions");
    }
    view.extensions = { [extension]: {
      buffer: 0, byteOffset: append(compressed), byteLength: compressed.length,
      byteStride: stride, count, mode, filter,
    } };
    view.buffer = 1;
    view.byteOffset = fallback;
    fallback += (view.byteLength + 3) & ~3;
  });
  for (const key of ["extensionsUsed", "extensionsRequired"]) (doc[key] ??= []).push(extension);
  doc.buffers = [{ byteLength: length }, { byteLength: fallback, extensions: { [extension]: { fallback: true } } }];
} else {
  throw Error(`Unknown meshopt operation: ${mode}`);
}

function simplifyGeometry(target, views) {
  const primitives = doc.meshes.flatMap((mesh) => mesh.primitives);
  const triangles = primitives.reduce((sum, p) => sum + doc.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  if (triangles <= target) return;

  function floats(index, components) {
    const a = doc.accessors[index];
    const bytes = views[a.bufferView];
    if (a.componentType !== 5126) throw Error("Expected float geometry");
    const v = doc.bufferViews[a.bufferView];
    const stride = v.byteStride ?? components * 4;
    const out = new Float32Array(a.count * components);
    for (let i = 0; i < a.count; i++) {
      for (let c = 0; c < components; c++) out[i * components + c] = bytes.readFloatLE((a.byteOffset ?? 0) + i * stride + c * 4);
    }
    return out;
  }

  for (const primitive of primitives) {
    if ((primitive.mode ?? 4) !== 4) throw Error("Expected triangle list");
    const positions = floats(primitive.attributes.POSITION, 3);
    const count = positions.length / 3;
    const a = doc.accessors[primitive.indices];
    const typed = a && views[a.bufferView];
    const stride = a?.componentType === 5125 ? 4 : 2;
    const indices = Uint32Array.from({ length: a?.count ?? count }, (_, i) => typed
      ? typed.readUIntLE((a.byteOffset ?? 0) + i * stride, stride) : i);
    if (indices.length < 1200) continue;

    const normals = floats(primitive.attributes.NORMAL, 3);
    const uv = primitive.attributes.TEXCOORD_0 === undefined
      ? new Float32Array(count * 2) : floats(primitive.attributes.TEXCOORD_0, 2);
    const attributes = new Float32Array(count * 5);
    const locks = new Uint8Array(count);
    const min = [0, 0, 0], max = [0, 0, 0];
    const uvMin = [Infinity, Infinity], uvMax = [-Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      attributes.set(normals.subarray(i * 3, i * 3 + 3), i * 5);
      attributes.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3);
      for (let d = 0; d < 3; d++) {
        if (positions[i * 3 + d] < positions[min[d] * 3 + d]) min[d] = i;
        if (positions[i * 3 + d] > positions[max[d] * 3 + d]) max[d] = i;
      }
      for (let d = 0; d < 2; d++) {
        uvMin[d] = Math.min(uvMin[d], uv[i * 2 + d]);
        uvMax[d] = Math.max(uvMax[d], uv[i * 2 + d]);
      }
    }
    // Dedicated unwraps include the storefront artwork. Keep their exact geometry.
    if (primitive.attributes.TEXCOORD_0 !== undefined && uvMax.every((n, d) => n - uvMin[d] <= 1.01)) continue;
    for (const index of [...min, ...max]) locks[index] = 1;
    const limit = Math.max(1200, Math.floor(indices.length / 3 * target / triangles) * 3);
    // The permissive mode collapsed window trim and railings in close street views.
    const maxErrorMeters = 0.035;
    const [simplified] = MeshoptSimplifier.simplifyWithAttributes(
      indices, positions, 3, attributes, 5, [0.06, 0.06, 0.06, 0.02, 0.02],
      locks, limit, maxErrorMeters, ["LockBorder", "ErrorAbsolute"],
    );
    if (simplified.length === indices.length) continue;
    const data = Buffer.from(simplified.buffer, simplified.byteOffset, simplified.byteLength);
    primitive.indices = doc.accessors.length;
    doc.accessors.push({ bufferView: doc.bufferViews.length, componentType: 5125, count: simplified.length, type: "SCALAR" });
    doc.bufferViews.push({ buffer: 0, byteOffset: append(data), byteLength: data.length, target: 34963 });
  }
}

const json = Buffer.from(JSON.stringify(doc));
const jsonPad = Buffer.alloc((4 - json.length % 4) % 4, 0x20);
const header = Buffer.alloc(20);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + json.length + jsonPad.length + length, 8);
header.writeUInt32LE(json.length + jsonPad.length, 12);
header.write("JSON", 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(length);
binHeader.write("BIN", 4);
writeFileSync(output, Buffer.concat([header, json, jsonPad, binHeader, ...chunks]));
