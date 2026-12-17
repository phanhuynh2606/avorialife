// node scripts/build-corsa-cabin.mjs ../Strada [npm-prefix như build-strada-lab.mjs]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const [, , source, prefix = source] = process.argv;
const require = createRequire(resolve(prefix, "package.json"));
const { Document, NodeIO } = require("@gltf-transform/core");
const { unpackCockpits } = await import(
  pathToFileURL(resolve(source, "src/cockpit.js")).href
);
const packet = await readFile(resolve(source, "public/models/cockpit.bin"));
// Chỉ số tam giác theo Blender cockpit.py -- --audit --preview --stage, khóa theo bản MIT đã đo.
assert.equal(
  createHash("sha256").update(packet).digest("hex"),
  "07c2455fe9e3dd1af1156ab3a19fc7ff1cd9e3c47e744dbff2ba0fdcfbca0b08",
);
const cabins = unpackCockpits(
  Uint8Array.from(packet[0] === 31 ? gunzipSync(packet) : packet).buffer,
);
const art = await readFile(resolve(source, "art/cockpit.py"), "utf8");
const palette = [
  ...art
    .split("swatches = [")[1]
    .split("]")[0]
    .matchAll(/0x[0-9a-f]{6}/gi),
].map((m) => Number(m[0]));
assert.equal(palette.length, 81);
for (const [index, name] of ["corsa", "falco", "strale"].entries()) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const material = doc
    .createMaterial()
    .setDoubleSided(true)
    .setRoughnessFactor(0.68)
    .setMetallicFactor(0.08);
  function part(name, g, indices) {
    const { position, normal, finish } = g.attributes;
    const colors = new Uint8Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const id = finish.getX(i);
      const rgb = ["interior", "steering_wheel", "exterior"].includes(name)
        ? palette[id]
        : 0xffffff;
      const ao = 0.45 + 0.55 * finish.getY(i);
      for (let j = 0; j < 3; j++) {
        const v = ((rgb >> (16 - 8 * j)) & 255) / 255;
        colors[3 * i + j] = Math.round(255 * ao * Math.pow(v, 2.2));
      }
    }
    const attr = (a) =>
      doc.createAccessor().setBuffer(buffer).setType("VEC3").setArray(a);
    const prim = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute("POSITION", attr(position.array))
      .setAttribute("NORMAL", attr(normal.array).setNormalized(true))
      .setAttribute("COLOR_0", attr(colors).setNormalized(true))
      .setIndices(doc.createAccessor().setBuffer(buffer).setArray(indices));
    scene.addChild(
      doc.createNode(name).setMesh(doc.createMesh().addPrimitive(prim)),
    );
  }
  // Hai phần Mirrors và Bonnet ngay trước Wipers theo --audit của packet đã khóa SHA.
  const exteriorCount = [2554 + 3632, 2554 + 3882, 2566 + 5157][index] * 3;
  const { cabin, wheel, x, y, z } = cabins[index];
  cabin.translate(-x, -y, -z);
  const all = cabin.index.array;
  const end = all.length - 5004 * 3;
  const start = end - exteriorCount;
  // Giữ chân đỡ trên cửa của cabin, tách hai vỏ gương và mặt kính ngoài.
  const [leftEnd, rightStart, rightEnd] = [
    [592, 1272, 1874],
    [598, 1278, 1874],
    [600, 1280, 1886],
  ][index];
  function exterior(i) {
    const triangle = (i - start) / 3;
    return (
      i < end &&
      ((triangle >= leftEnd && triangle < rightStart) || triangle >= rightEnd)
    );
  }
  const ids = all.filter((_, i) => !exterior(i));
  const outside = all.filter((_, i) => exterior(i));
  const finish = cabin.attributes.finish;
  // Mã finish theo cockpit.py, giữ AO cho các vùng nhận màu khi chọn xe.
  function region(id) {
    if (id === 18) return "paint";
    if (id === 22 && index === 0) return null;
    if ([0, 1, 2, 14, 35, 59, 67, 80].includes(id)) return "leather";
    if ([5, 9, 10, 13, 58, 65, 74, 77].includes(id)) return "trim";
    if ([11, 12, 32, 68].includes(id)) return "stitch";
    return "interior";
  }
  for (const key of ["interior", "paint", "leather", "trim", "stitch"]) {
    const indices = ids.filter((v) => region(finish.getX(v)) === key);
    assert(indices.length && indices.length % 3 === 0, key);
    part(key, cabin, indices);
  }
  // Muscle và Falco điện vẫn dùng ngoại thất đi kèm cabin.
  if (index !== 0) {
    part(
      "exterior",
      cabin,
      outside.filter((v) => finish.getX(v) !== 18),
    );
    part(
      "exterior_paint",
      cabin,
      outside.filter((v) => finish.getX(v) === 18),
    );
  }
  part("steering_wheel", wheel, wheel.index.array);
  const dir = await mkdtemp(resolve(tmpdir(), "corsa-"));
  try {
    const raw = resolve(dir, "corsa.glb");
    const out = resolve(`apps/web/public/models/vehicles/${name}-cabin.glb`);
    await new NodeIO().write(raw, doc);
    const win = process.platform === "win32";
    execFileSync(
      win ? process.execPath : "npx",
      [
        ...(win
          ? [
              resolve(
                dirname(process.execPath),
                "node_modules/npm/bin/npx-cli.js",
              ),
            ]
          : []),
        "-y",
        "gltfpack@0.25.0",
        "-i",
        raw,
        "-o",
        out,
        "-kn",
        "-cc",
        "-si",
        name === "strale" ? "0.455" : "0.46",
        "-v",
      ],
      { stdio: "inherit" },
    );
    assert((await readFile(out)).length <= 300000);
  } finally {
    await rm(dir, { recursive: true });
  }
}
