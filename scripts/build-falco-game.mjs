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
const {
  BoxGeometry,
  CylinderGeometry,
  BufferGeometry,
  Float32BufferAttribute,
} = createRequire(resolve("apps/web/package.json"))("three");

function addPart(primitive, color, geometry) {
  const offset = primitive.getAttribute("POSITION").getCount();
  function append(attribute, values) {
    const source = attribute.getArray();
    const result = new source.constructor(source.length + values.length);
    result.set(source);
    result.set(values, source.length);
    attribute.setArray(result);
  }
  append(
    primitive.getAttribute("POSITION"),
    geometry.attributes.position.array,
  );
  append(primitive.getAttribute("NORMAL"), geometry.attributes.normal.array);
  append(
    primitive.getAttribute("COLOR_0"),
    Array(geometry.attributes.position.count).fill(color).flat(),
  );
  append(
    primitive.getIndices(),
    Array.from(geometry.index.array, (id) => id + offset),
  );
}

function addJamb(panel, finish, pos, side, color) {
  // Trace the original cut in split-falco-doors.py before tapering the moving panel.
  const vertices = panel.getAttribute("POSITION");
  const ids = panel.getIndices().getArray();
  const positions = [],
    indices = [],
    ids2 = new Map();
  // Share vertices along the strip so normals come out smooth instead of a patchwork of facets.
  const at = (p) => {
    const key = p.map((v) => Math.round(v * 1e4)).join();
    if (!ids2.has(key)) ids2.set(key, positions.push(...p) / 3 - 1);
    return ids2.get(key);
  };
  const seen = new Set();

  const inset = ([x, y, z]) => [x - side * 0.04, y, z];
  const lip = ([x, y, z]) => [x - side * 0.15, y - 0.018, z - 0.23];
  const planes = [
    ([, y]) => y - 0.28,
    ([, y]) => y - 1.166,
    ([, , z]) => z - 0.7,
    ([, , z]) => z + 0.535,
    ([, y, z]) => 0.7 - z - 1.61 * (y - 0.83),
    ([, y, z]) => 0.535 + z - 1.18 * (y - 0.87),
  ];
  for (let i = 0; i < ids.length; i += 3) {
    if (finish.getScalar(ids[i]) > 1) continue;
    const tri = Array.from(ids.subarray(i, i + 3), (id) =>
      vertices.getElement(id, []).map((v, k) => v + pos[k]),
    );
    for (let j = 0; j < 3; j++) {
      let a = tri[j],
        b = tri[(j + 1) % 3];
      if (!planes.some((f) => Math.abs(f(a)) < 1e-5 && Math.abs(f(b)) < 1e-5))
        continue;
      // One winding for every segment; triangles meet a cut edge from either side.
      if (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])) [a, b] = [b, a];
      const ia = at(a),
        ib = at(b);
      const key = ia < ib ? ia + "," + ib : ib + "," + ia;
      if (seen.has(key)) continue;
      seen.add(key);
      const n = [ia, ib, at(inset(b)), at(inset(a))];
      indices.push(n[0], n[1], n[2], n[0], n[2], n[3]);
      // Turn the leading jamb back behind the door so daylight cannot show through the hinge gap.
      if (
        Math.max(a[1], b[1]) < 0.76 &&
        Math.abs(a[2] - 0.7) < 1e-5 &&
        Math.abs(b[2] - 0.7) < 1e-5
      ) {
        const l = [at(lip(b)), at(lip(a))];
        indices.push(n[3], n[2], l[0], n[3], l[0], l[1]);
      }
    }
  }
  assert(indices.length > 0);
  const jamb = new BufferGeometry();
  jamb.setAttribute("position", new Float32BufferAttribute(positions, 3));
  jamb.setIndex(indices);
  jamb.computeVertexNormals();
  addPart(frame, color, jamb);
}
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
const [bodyNode] = car.listChildren();
assert.equal(bodyNode.getName(), "body");
const [body] = bodyNode.getMesh().listPrimitives();
// Rubber seals must not reflect the environment like metallic paint.
const frame = doc
  .createPrimitive()
  .setMaterial(
    doc.createMaterial("Door seal").setDoubleSided(true).setMetallicFactor(0),
  );
for (const key of ["POSITION", "NORMAL", "COLOR_0"]) {
  const source = body.getAttribute(key);
  frame.setAttribute(
    key,
    source.clone().setArray(source.getArray().slice(0, 0)),
  );
}
frame.setIndices(body.getIndices().clone().setArray(new Uint16Array()));
bodyNode.getMesh().addPrimitive(frame);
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
      const trim = finish.getArray().indexOf(2);
      assert(trim >= 0);
      const color = Array.from(
        p
          .getAttribute("COLOR_0")
          .getArray()
          .subarray(trim * 3, trim * 3 + 3),
      );
      addJamb(p, finish, pos, side, color);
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
      const bottom = a.getMin([])[1];
      let glass = Infinity;
      for (let i = 0; i < a.getCount(); i++)
        if (finish.getScalar(i) === 1)
          glass = Math.min(glass, a.getElement(i, [])[1]);
      assert(Number.isFinite(glass) && glass > bottom);
      // Seat the mirror stalk in the painted shoulder below the glass.
      addPart(
        p,
        color,
        new BoxGeometry(0.032, 0.146, 0.04)
          .rotateZ(-side * 0.44)
          .translate(side * 0.933 - pos[0], 0.828 - pos[1], 0.497 - pos[2]),
      );
      // Recess both hinge barrels behind the return, keeping the animation pivot on the skin.
      for (const fraction of [0.25, 0.75]) {
        const y = pos[1] + bottom + (glass - bottom) * fraction;
        const x = side * (fraction === 0.25 ? 0.891 : 0.935);
        addPart(
          frame,
          color,
          new CylinderGeometry(0.004, 0.004, 0.026, 8).translate(x, y, 0.706),
        );
        addPart(
          frame,
          color,
          new BoxGeometry(0.018, 0.016, 0.009).translate(x, y, 0.705),
        );
      }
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
