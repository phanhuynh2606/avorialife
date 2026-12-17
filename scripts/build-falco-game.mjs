// Uses the same npm prefix and pinned dependencies as build-strada-lab.mjs.
import assert from "node:assert/strict";
import { copyFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(
  resolve(process.argv[2] ?? "../Strada", "package.json"),
);
const { NodeIO } = require("@gltf-transform/core");
const { EXTMeshoptCompression } = require("@gltf-transform/extensions");
const { MeshoptEncoder, MeshoptDecoder } = require("meshoptimizer");
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression])
  .registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
    "meshopt.decoder": MeshoptDecoder,
  });
const dir = "apps/web/public/models/vehicles";
const doc = await io.read(resolve(dir, "lab/imported/falco.glb"));
const [car] = doc.getRoot().listScenes()[0].listChildren();
assert.deepEqual(car.getRotation(), [0, 1, 0, 0]);
car.setRotation([0, 0, 0, 1]);
const turn = ([x, y, z]) => [-x, y, -z];
for (const node of car.listChildren()) {
  const name = node.getName();
  const mesh = node.getMesh();
  const [p] = mesh.listPrimitives();
  const pos = turn(node.getTranslation());
  if (name.startsWith("wheel_")) {
    // Keep the animated X/Y pivot free of the static rim orientation.
    const scale = turn(node.getScale());
    pos[1] = -p.getAttribute("POSITION").getMin([])[1] * scale[1];
    assert.equal(pos[2] > 0, name.startsWith("wheel_f_"));
    node
      .setMesh(null)
      .setScale([1, 1, 1])
      .addChild(doc.createNode().setMesh(mesh).setScale(scale));
  } else {
    for (const key of ["POSITION", "NORMAL"]) {
      const attr = p.getAttribute(key);
      for (let i = 0; i < attr.getCount(); i++)
        attr.setElement(i, turn(attr.getElement(i, [])));
    }
    // COLOR_0 already contains the paint and glass. Remove the stock rear plate under the live one.
    const finish = p.getAttribute("_FINISH");
    if (name === "body") {
      node.setName("Body");
      const indices = p.getIndices();
      const vertices = p.getAttribute("POSITION");
      const keep = [];
      const ids = indices.getArray();
      for (let i = 0; i < ids.length; i += 3) {
        const tri = ids.subarray(i, i + 3);
        const plate = tri.every((id) => {
          const [x, y, z] = vertices.getElement(id, []);
          return (
            Math.abs(x) < 0.26 &&
            y < 0.5 &&
            z < -2.31 &&
            ([11, 12].includes(finish.getScalar(id)) ||
              (finish.getScalar(id) === 3 && z < -2.34))
          );
        });
        if (!plate) keep.push(...tri);
      }
      assert(keep.length < indices.getCount());
      indices.setArray(new ids.constructor(keep));
    } else {
      assert.equal(pos[0] > 0, name === "door_driver");
      const side = Math.sign(pos[0]);
      const a = p.getAttribute("POSITION");
      // Thin the return lip near the pillars so it clears the sloped roof as the door swings.
      const paint = [];
      for (let i = 0; i < a.getCount(); i++)
        if (finish.getScalar(i) === 0) paint.push(a.getElement(i, []));
      for (let i = 0; i < a.getCount(); i++) {
        const [x, y, z] = a.getElement(i, []);
        const inner =
          finish.getScalar(i) === 2 &&
          paint.some(
            ([u, v, w]) =>
              Math.abs(u - x - side * 0.032) < 1e-5 && v === y && w === z,
          );
        const rise = Math.min(1, Math.max(0, (y + 0.1) / 0.2));
        const taper = inner ? 0.031 * rise : 0;
        // Recess the rear deck edge and leave a narrow seam around the panel.
        const bevel =
          z < -1.1 && y < 0.19
            ? 0.14 * Math.max(0, 0.87 - Math.abs(x + pos[0]))
            : 0;
        a.setElement(i, [
          x + side * (taper + 0.003 * rise),
          y * 0.995,
          (z + 0.6) * 0.994 - 0.6 + bevel,
        ]);
      }
      // Place the hinge on the outer skin in the leading 5 cm, preserving the closed pose.
      const front = a.getMax([])[2];
      let outer = -Infinity;
      for (let i = 0; i < a.getCount(); i++) {
        const [x, , z] = a.getElement(i, []);
        if (z >= front - 0.05) outer = Math.max(outer, side * x);
      }
      for (let i = 0; i < a.getCount(); i++) {
        const [x, y, z] = a.getElement(i, []);
        a.setElement(i, [x - side * outer, y, z - front]);
      }
      pos[0] += side * outer;
      pos[2] += front;
    }

    finish.dispose();
    node.setExtras({});
  }
  node.setTranslation(pos);
}
const output = resolve(dir, "supercar_ev.glb");
await io.write(output, doc);
await copyFile(
  resolve(dir, "lab/imported/LICENSE.txt"),
  resolve(dir, "LICENSE-strada.txt"),
);
