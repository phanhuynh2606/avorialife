import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";

const require = createRequire(resolve(process.argv[2], "package.json"));
const { Document, NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS, EXTMeshoptCompression } = require("@gltf-transform/extensions");
const { MeshoptEncoder } = require("meshoptimizer");
const sharp = require("sharp");
await MeshoptEncoder.ready;
for (const name of process.argv.slice(3).flatMap((person) => [person, person + "-far"])) {
const { colors, masks, indices, frames } = require(`./${name}.json`);
const doc = new Document();
const buffer = doc.createBuffer();
const attr = (type, data) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(data);
const prim = doc.createPrimitive().setIndices(attr("SCALAR", Uint16Array.from(indices)));
const width = frames[0].length;
const rows = frames.flat(1).flatMap(([x,y,z]) => [(x+.5)*255, y*128, (z+.75)*170]);
assert(rows.every(n => n >= 0 && n <= 255));
const png = await sharp(Buffer.from(rows.map(Math.round)), {
  raw: { width, height: frames.length, channels: 3 },
}).png().toBuffer();
// A linear texture stores one full cycle. UV.y marks skin, shirt or pants.
prim.setMaterial(doc.createMaterial().setBaseColorTexture(
  doc.createTexture().setImage(png).setMimeType("image/png"),
));
prim.setAttribute("POSITION", attr("VEC3", Float32Array.from(frames[0].flat())));
prim.setAttribute("COLOR_0", attr("VEC3", Uint8Array.from(colors.flat(),
  c => Math.round(255 * (c/255)**2.2))).setNormalized(true));
const uv = masks.flatMap((mask, i) => [(i+.5)/width, mask/2]);
prim.setAttribute("TEXCOORD_0", attr("VEC2",
  Uint16Array.from(uv, n => Math.round(n*65535))).setNormalized(true));
doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:"FILTER"});
const dir = "apps/web/public/models/npcs/walkers";
mkdirSync(dir, {recursive:true});
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
}).write(`${dir}/${name}.glb`, doc);
}
