// Offline lab only. See docs/handoff/vehicles/strada-lab.md for the pinned sources.
import assert from "node:assert/strict";
import {
  copyFile,
  mkdir,
  readFile,
  mkdtemp,
  writeFile,
  unlink,
  rmdir,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const [, , source, prefix = source] = process.argv;
assert(
  source,
  "Usage: node scripts/build-strada-lab.mjs <external Strada checkout> [npm-prefix]",
);
const require = createRequire(resolve(prefix, "package.json"));
const { Document, NodeIO } = require("@gltf-transform/core");
const { EXTMeshoptCompression } = require("@gltf-transform/extensions");
const { MeshoptEncoder, MeshoptDecoder } = require("meshoptimizer");
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression])
  .registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
    "meshopt.decoder": MeshoptDecoder,
  });
// node scripts/build-strada-lab.mjs ../Strada ../Strada <temp-dir> --strale
const strale = process.argv[5] === "--strale";
const swatches = strale
  ? [
      ...(await readFile(resolve(source, "art/cockpit.py"), "utf8"))
        .split("swatches = [")[1]
        .split("]")[0]
        .matchAll(/0x[0-9a-f]{6}/gi),
    ].map(([color]) => Number(color))
  : null;
const out = resolve(
  process.argv[4] ?? "apps/web/public/models/vehicles/lab/imported",
);
await mkdir(out, { recursive: true });
await copyFile(resolve(source, "LICENSE"), resolve(out, "LICENSE.txt"));
const { vehicleData } = await import(
  pathToFileURL(resolve(source, "src/motor.js")).href
);
const { unpackCockpits } = await import(
  pathToFileURL(resolve(source, "src/cockpit.js")).href
);
const file = (name) => readFile(resolve(source, "public/models", name));
// Use the upstream parser in Node, serving only the named local packets.
globalThis.fetch = async (path) => {
  assert.match(path, /^\.\/models\/[0-5](-lite)?\.car$/);
  return new Response(await file(path.slice(9)));
};
const palette = [
  0xc84c24, 0x213746, 0x17191c, 0x0b0c0d, 0xaeb3ba, 0xdadada, 0x252528,
  0x930d16, 0xfe2425, 0xff3233, 0xe0f5ff, 0xe0ddcf, 0x15368c, 0xff9a13,
  0x313238, 0x505157, 0xe13317, 0xbebdb2, 0x38393c,
];
const paints = [0x758598, 0xc64019, 0x397c71, 0x6286a2, 0x958b7b, 0xd2cdbd];

async function splitFalco(body) {
  const dir = await mkdtemp(resolve(tmpdir(), "falco-"));
  const file = resolve(dir, "body.json");
  const { position, normal, finish } = body.attributes;
  const vectors = (a) =>
    Array.from({ length: a.count }, (_, i) => [
      a.getX(i),
      a.getY(i),
      a.getZ(i),
    ]);
  try {
    await writeFile(
      file,
      JSON.stringify({
        position: vectors(position),
        normal: vectors(normal),
        finish: Array.from({ length: finish.count }, (_, i) => finish.getX(i)),
        index: Array.from(body.index.array),
      }),
    );
    execFileSync(
      process.env.BLENDER ?? "blender",
      [
        "--background",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        resolve("scripts/split-falco-doors.py"),
        "--",
        file,
      ],
      { stdio: "inherit" },
    );
    const parts = JSON.parse(await readFile(file, "utf8"));
    return Object.entries(parts).map(([name, p]) => {
      const Attribute = position.constructor;
      const geometry = {
        attributes: {
          position: new Attribute(new Float32Array(p.position), 3),
          normal: new Attribute(new Float32Array(p.normal), 3),
          finish: new Attribute(new Uint8Array(p.finish), 1),
        },
        index: { array: new Uint32Array(p.index) },
      };
      return [name, geometry, p.pivot];
    });
  } finally {
    await unlink(file);
    await rmdir(dir);
  }
}
function model(id, cabin = false) {
  const doc = new Document();
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  const buf = doc.createBuffer();
  const scene = doc.createScene();
  const material = doc
    .createMaterial()
    .setDoubleSided(true)
    .setRoughnessFactor(cabin ? 0.65 : 0.38)
    .setMetallicFactor(cabin ? 0.08 : 0.22);
  function mesh(g, bodyGeometry = false) {
    const { position, normal, finish } = g.attributes;
    const colors = new Uint8Array(position.count * 3);
    const normals = new Float32Array(colors.length);
    for (let i = 0; i < position.count; i++) {
      const m = finish.getX(i);
      const rgb = swatches
        ? swatches[m]
        : cabin
          ? [6, 7, 8, 31, 76].includes(m)
            ? 0xa9afb4
            : [10, 11, 18, 23, 33].includes(m)
              ? 0xd64720
              : [20, 21, 22, 24, 25].includes(m)
                ? 0x122331
                : 0x24232a + (m % 5) * 0x050505
          : m === 0
            ? paints[id]
            : palette[m];
      assert(Number.isInteger(rgb));
      for (let j = 0; j < 3; j++) {
        const v = ((rgb >> (16 - 8 * j)) & 255) / 255;
        colors[i * 3 + j] = Math.round(
          255 * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
        );
        normals[i * 3 + j] = normal.getComponent(i, j);
      }
    }
    const attr = (a) =>
      doc.createAccessor().setBuffer(buf).setType("VEC3").setArray(a);
    const prim = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute("POSITION", attr(position.array))
      .setAttribute("NORMAL", attr(normals))
      .setAttribute("COLOR_0", attr(colors).setNormalized(true))
      .setIndices(doc.createAccessor().setBuffer(buf).setArray(g.index.array));
    if (!cabin && bodyGeometry) {
      const finishIds = Float32Array.from({ length: position.count }, (_, i) =>
        finish.getX(i),
      );
      prim.setAttribute(
        "_FINISH",
        doc.createAccessor().setBuffer(buf).setArray(finishIds),
      );
    }
    return doc.createMesh().addPrimitive(prim);
  }
  const node = (name, geometry) => doc.createNode(name).setMesh(geometry);
  async function save(name) {
    const path = resolve(out, name + ".glb");
    await io.write(path, doc);
    const check = await io.read(path);
    let triangles = 0;
    for (const n of check.getRoot().listNodes()) {
      for (const p of n.getMesh()?.listPrimitives() ?? []) {
        const positions = p.getAttribute("POSITION");
        assert(positions.getArray().every(Number.isFinite));
        assert(
          p
            .getIndices()
            .getArray()
            .every((i) => i < positions.getCount()),
        );
        triangles += p.getIndices().getCount() / 3;
      }
    }
    assert(Number.isInteger(triangles) && triangles > 0);
    console.log(name, triangles, (await readFile(path)).length);
  }
  return { scene, mesh, node, save, doc };
}
for (const [id, name] of [
  "corsa",
  "falco",
  "strale",
  "livia",
  "rocca",
  "borgo",
  "falco-detail",
].entries()) {
  if (strale) break;
  const index = id === 6 ? 1 : id;
  const data = await vehicleData(index, id !== 6);
  const { scene, mesh, node, save, doc } = model(index);
  const car = doc.createNode(name).setRotation([0, 1, 0, 0]);
  scene.addChild(car);
  const parts =
    name === "falco"
      ? await splitFalco(data.body)
      : [["body", data.body, [0, 0, 0]]];
  for (const [part, geometry, pivot] of parts)
    car.addChild(
      node(part, mesh(geometry, true))
        .setTranslation(pivot)
        .setExtras({
          paint: "#" + paints[index].toString(16).padStart(6, "0"),
        }),
    );
  const wheel = mesh(data.wheel);
  for (const front of [true, false])
    for (const side of [-1, 1]) {
      const r = front ? data.frontRadius : data.radius;
      const scale = r / data.radius;
      car.addChild(
        node(
          "wheel_" + (front ? "f" : "r") + "_" + (side < 0 ? "l" : "r"),
          wheel,
        )
          .setTranslation([
            side * data.offset,
            r,
            front ? data.front : data.rear,
          ])
          .setScale([side, scale, side * scale]),
      );
    }
  await save(name);
}
const raw = await file("cockpit.bin");
const bytes = raw[0] === 31 ? gunzipSync(raw) : raw;
const cabin = unpackCockpits(Uint8Array.from(bytes).buffer)[strale ? 2 : 1];
const { scene, mesh, node, save, doc } = model(1, true);
scene.addChild(node("interior", mesh(cabin.cabin)));
scene.addChild(
  doc
    .createNode("column")
    .setTranslation([cabin.x, cabin.y, cabin.z])
    .setRotation([Math.sin(cabin.phi / 2), 0, 0, Math.cos(cabin.phi / 2)])
    .addChild(node("steering_wheel", mesh(cabin.wheel))),
);
await save(strale ? "strale-cabin" : "falco-cabin");
