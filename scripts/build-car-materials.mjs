// Final offline pass after door, wheel and hood generation. Input snapshot 141542fa.
// npm install --prefix <tools> @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 draco3dgltf@1.5.9 meshoptimizer@1.3.0 sharp@0.35.6
// node scripts/build-car-materials.mjs <tools> <original-glbs> apps/web/public/models/vehicles
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { statSync } from "node:fs";
assert(
  process.argv.length === 5,
  "Expected tools, original GLBs and output directories",
);
assert.notEqual(
  resolve(process.argv[3]),
  resolve(process.argv[4]),
  "Keep original GLBs separate",
);
const require = createRequire(resolve(process.argv[2], "package.json"));
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { MeshoptDecoder, MeshoptEncoder } = require("meshoptimizer");
const draco = require("draco3dgltf");
const sharp = require("sharp");
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco.createDecoderModule(),
    "draco3d.encoder": await draco.createEncoderModule(),
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
const { compactPrimitive, prune, dedup } = require("@gltf-transform/functions");
const cars =
  "car_hatchback jeep fullsize-suv classic coupe muscle sedan_ev sport supercar supercar_ev suv".split(
    " ",
  );

// Coordinates on 320px atlas previews. Classify the whole triangle so seams keep their UVs.
function atlas(id, x, y, r, g, b) {
  if (id === "sedan_ev") {
    if (
      ((y > 181 && y < 236 && x > 104 && x < 299) ||
        (y > 290 && x > 127 && x < 257)) &&
      r < 90
    )
      return "Glass";
    if (y < 86 && x < 82 && r > g * 1.6) return "Light";
    return r > g * 1.24 && r > 50 ? "Body_Paint" : "Trim";
  }
  if (id === "suv") {
    if (
      (x > 42 && x < 149 && y > 79 && y < 120) ||
      (x > 108 && x < 283 && y > 270 && y < 304 && g > 92)
    )
      return "Glass";
    if (
      (x < 40 && y < 46 && r > g * 1.4) ||
      (x > 130 && x < 155 && y > 41 && y < 67)
    )
      return "Light";
    return (y > 135 || (x < 85 && y > 73)) && g > 17 && g < 145
      ? "Body_Paint"
      : "Trim";
  }
  if (id === "coupe") {
    if (
      (y > 183 && y < 256 && x > 118 && x < 286 && g < 105) ||
      (x > 154 && x < 247 && y > 291 + (x - 154) * 0.055 && y < 313 && g < 180)
    )
      return "Glass";
    if (r > g * 1.2 || (x > 157 && x < 209 && y > 35 && y < 76)) return "Light";
    return g > 82 && b + 7 >= r ? "Body_Paint" : "Trim";
  }
  if (id === "classic") {
    if (x > 166 && x < 201 && y < 40) return "Glass";
    if (x < 25 && y > 92 && y < 117) return "Light";
    return (r > b + 2 && r > 53) || (y > 188 && x < 53 && g > 90)
      ? "Body_Paint"
      : "Trim";
  }
  assert.equal(id, "fullsize-suv");
  return g >= 8 && g < 55 ? "Body_Paint" : "Trim";
}

// Low-poly wheels have one triangle fan across both the rim and sidewall.
function splitDisc(p, ratio) {
  const pos = p.getAttribute("POSITION"),
    uv = p.getAttribute("TEXCOORD_0");
  const attrs = p.listAttributes().map((a) => [a, Array.from(a.getArray())]);
  const ids = p.getIndices().getArray(),
    rim = [],
    tire = [],
    ring = new Map();
  function cut(center, end) {
    if (!ring.has(end)) {
      ring.set(end, attrs[0][1].length / 3);
      for (const [a, values] of attrs) {
        const start = a.getElement(center, []);
        a.getElement(end, []).forEach((v, i) =>
          values.push(start[i] + (v - start[i]) * ratio),
        );
      }
    }
    return ring.get(end);
  }
  for (let i = 0; i < ids.length; i += 3) {
    const face = ids.slice(i, i + 3);
    const c = face.findIndex(
      (k) =>
        Math.hypot(...pos.getElement(k, []).slice(1)) < 0.01 &&
        uv.getElement(k, [])[1] < 0.35,
    );
    if (c < 0) {
      tire.push(...face);
      continue;
    }
    const center = face[c],
      a = face[(c + 1) % 3],
      b = face[(c + 2) % 3];
    const left = cut(center, a),
      right = cut(center, b);
    rim.push(center, left, right);
    tire.push(left, a, b, left, b, right);
  }
  for (const [a, values] of attrs) a.setArray(new Float32Array(values));
  return new Map([
    ["Rim", rim],
    ["Tire", tire],
  ]);
}

for (const id of cars) {
  const file = id + ".glb",
    input = resolve(process.argv[3], file),
    output = resolve(process.argv[4], file);
  const doc = await io.read(input),
    root = doc.getRoot();
  assert(
    !root.listMaterials().some((m) => m.getName() === "Body_Paint"),
    "Already processed: " + file,
  );
  // Atlas paint boundaries cross individual faces.
  // OPAQUE ignores alpha for rendering; reuse it for per-pixel paint coverage.
  const atlasMaterial = root.listMaterials()[0];
  const atlasTexture = atlasMaterial.getBaseColorTexture();
  const graphite = id === "fullsize-suv";
  let image;
  if (atlasTexture) {
    const { data, info } = await sharp(atlasTexture.getImage())
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [1024, 1024]);
    image = Buffer.from(data);
    for (let i = 0; i < data.length; i += 4) {
      const x = (((i / 4) % 1024) * 320) / 1024,
        y = (Math.floor(i / 4096) * 320) / 1024;
      const role = atlas(id, x, y, data[i], data[i + 1], data[i + 2]);
      data[i + 3] = role === "Body_Paint" ? 255 : 1;
      if (!graphite) {
        if (role === "Glass" && (id === "suv" || (id === "coupe" && y > 285)))
          data.set([42, 58, 70], i);
      } else {
        // Bake the old linear graphite multiplier once, preserving neutral chrome.
        for (let j = 0; j < 3; j++) {
          const c = data[i + j] / 255;
          const linear = c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          const value = linear * [22, 29, 36][j];
          data[i + j] = Math.min(
            255,
            Math.round(
              255 *
                (value < 0.0031308
                  ? 12.92 * value
                  : 1.055 * value ** (1 / 2.4) - 0.055),
            ),
          );
        }
      }
    }
    atlasTexture.setImage(
      await sharp(data, { raw: info })
        .webp({ quality: graphite ? 90 : 77, alphaQuality: 75 })
        .toBuffer(),
    );
  }
  const materials = new Map();
  const wheels = new Set();
  for (const node of root.listNodes())
    if (node.getName().startsWith("wheel_"))
      node.traverse((child) => wheels.add(child.getMesh()));
  for (const mesh of root.listMeshes()) {
    const wheel = wheels.has(mesh);
    const name = root
      .listNodes()
      .find((n) => n.getMesh() === mesh)
      .getName();
    for (const p of mesh.listPrimitives()) {
      const source = p.getMaterial(),
        key = source.getName();

      const uv = p.getAttribute("TEXCOORD_0"),
        colors = p.getAttribute("COLOR_0");
      const pos = p.getAttribute("POSITION"),
        radius = pos.getMax([])[1];
      function classify(i, j, k) {
        if (
          name === "driver_cabin" ||
          key === "Cabin trim" ||
          key === "Door seal" ||
          (key === "Car_Roof" && name.startsWith("door_"))
        )
          return "Interior";
        if (/^(Car_Paint|Sport red|Supercar orange)$/.test(key))
          return "Body_Paint";
        if (key.startsWith("Glass")) return "Glass";
        if (/DRL|Headlight|Signal|Taillight|Optics/.test(key)) return "Light";
        if (key === "Car_Tire") return "Tire";
        if (key === "Car_Alloy") return "Rim";
        const u = uv?.getElement(i, [])[0];
        if (key === "Automotive trim") {
          const slot = Math.floor(u * 16);
          if (wheel)
            return slot === 0
              ? "Tire"
              : slot === 3 || slot === 4
                ? "Rim"
                : "Trim";
          return slot === 2 ? "Glass" : slot >= 6 ? "Light" : "Trim";
        }
        if (!key) {
          const rgb = colors
            .getElement(i, [])
            .slice(0, 3)
            .map((c) =>
              Math.round(c ** (1 / 2.2) * 255)
                .toString(16)
                .padStart(2, "0"),
            )
            .join("");
          if (wheel)
            return rgb === "2b2b2b"
              ? "Tire"
              : rgb === "ff981c"
                ? "Trim"
                : "Rim";
          if (["3b7b70", "c5421c"].includes(rgb)) return "Body_Paint";
          if (rgb === "273b48") return "Glass";
          return /^(ff|fe|df|e0|91)/.test(rgb) ? "Light" : "Trim";
        }
        if (key === "Car_Wheel")
          return u < 0.2 ? "Tire" : u < 0.6 ? "Rim" : "Trim";
        if (wheel) {
          if (key === "Body_7") return "Rim";
          const distance = Math.max(
            ...[i, j, k].map((a) =>
              Math.hypot(...pos.getElement(a, []).slice(1)),
            ),
          );
          return distance > radius * 0.78 ? "Tire" : "Rim";
        }
        if (!image) return "Trim";
        const points = [i, j, k].map((a) => uv.getElement(a, []));
        function sample(u, v) {
          const [x, y] = [0, 1].map((axis) =>
            Math.floor(
              ((1 +
                points[0][axis] * u +
                points[1][axis] * v +
                points[2][axis] * (1 - u - v)) %
                1) *
                1024,
            ),
          );
          const offset = (y * 1024 + x) * 4;
          return atlas(
            id,
            (x * 320) / 1024,
            (y * 320) / 1024,
            image[offset],
            image[offset + 1],
            image[offset + 2],
          );
        }
        const center = sample(1 / 3, 1 / 3);
        if (center !== "Body_Paint") {
          for (let a = 0; a <= 4; a++)
            for (let b = 0; b <= 4 - a; b++)
              if (sample((a + 0.1) / 4.3, (b + 0.1) / 4.3) === "Body_Paint")
                return "Body_Paint";
        }
        return center;
      }
      const ratio = { classic: 0.67, coupe: 0.74, suv: 0.79, sedan_ev: 0.8 }[
        id
      ];
      const indices = p.getIndices().getArray(),
        buckets = wheel && ratio ? splitDisc(p, ratio) : new Map();
      if (!buckets.size)
        for (let a = 0; a < indices.length; a += 3) {
          const face = indices.subarray(a, a + 3);
          const role = classify(...face);
          if (!buckets.has(role)) buckets.set(role, []);
          buckets.get(role).push(...face);
        }
      for (const [role, ids] of buckets) {
        const tag = key + "/" + role;
        if (!materials.has(tag)) {
          const material = source.clone().setName(role);
          if (role === "Body_Paint") {
            material.setRoughnessFactor(0.36).setMetallicFactor(0.18);
            if (atlasTexture) material.setExtras({ paintMask: true });
          }
          if (role === "Glass")
            material.setRoughnessFactor(0.2).setMetallicFactor(0.18);
          if (key === "Body_7")
            material
              .setMetallicRoughnessTexture(null)
              .setMetallicFactor(0.16)
              .setRoughnessFactor(0.72);
          materials.set(tag, material);
        }
        assert(ids.length > 0 && ids.every((i) => i < 65535), file);
        const part = p.clone().setMaterial(materials.get(tag));
        part.setIndices(p.getIndices().clone().setArray(new Uint16Array(ids)));
        compactPrimitive(part);
        mesh.addPrimitive(part);
      }
      p.dispose();
    }
  }
  for (const role of [
    "Body_Paint",
    "Glass",
    "Rim",
    "Tire",
    "Interior",
    "Trim",
    "Light",
  ])
    assert(
      [...materials.values()].some((m) => m.getName() === role),
      id + " " + role,
    );
  await doc.transform(
    prune({ keepAttributes: true, keepLeaves: true }),
    dedup({ propertyTypes: ["Mesh", "Accessor"] }),
  );
  for (const ext of root.listExtensionsUsed())
    if (ext.extensionName === "KHR_draco_mesh_compression")
      ext.setEncoderOptions({
        quantizationBits: { POSITION: 16, NORMAL: 10, TEX_COORD: 14 },
        encodeSpeed: 0,
        decodeSpeed: 0,
      });
  await io.write(output, doc);
  const rebuilt = (await io.read(output)).getRoot();
  const hierarchy = (root) =>
    root
      .listNodes()
      .map((n) => [
        n.getName(),
        n.getMatrix(),
        n.listChildren().map((c) => c.getName()),
      ]);
  assert.deepEqual(hierarchy(rebuilt), hierarchy(root), file);
  console.log(file, statSync(input).size, statSync(output).size);
}
