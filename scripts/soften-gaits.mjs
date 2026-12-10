// node scripts/soften-gaits.mjs <original-anims.glb> <current-anims.glb> <output.glb>
// Original = uncorrected Meshy walk (e.g. before 65d6f495). Only walk changes; all other
// accessor bytes, nodes and timelines stay intact. Bump ANIMATIONS_URL after baking.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(
  new URL("../packages/game-client/package.json", import.meta.url),
);
const { AnimationMixer, Object3D, Group, Vector3, Quaternion } = await import(
  pathToFileURL(require.resolve("three/webgpu"))
);
const [sourcePath, currentPath, outputPath] = process.argv.slice(2);
assert(outputPath, "Expected original, current and output GLB paths");
const read = async (path) => {
  const bytes = await readFile(resolve(path));
  const length = bytes.readUInt32LE(12);
  return {
    json: JSON.parse(bytes.subarray(20, 20 + length)),
    bin: bytes.subarray(28 + length),
  };
};
const source = await read(sourcePath);
const current = await read(currentPath);
const GAITS = new Set(["walk"]);
const array = ({ json, bin }, index) => {
  const accessor = json.accessors[index];
  const view = json.bufferViews[accessor.bufferView];
  assert.equal(accessor.componentType, 5126);
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
  return new Float32Array(
    bin.buffer,
    bin.byteOffset + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0),
    accessor.count * size,
  );
};
const untouched = current.json.animations
  .filter((a) => !GAITS.has(a.name))
  .flatMap((a) => a.samplers.flatMap((s) => [s.input, s.output]))
  .map((index) => ({
    index,
    bytes: Buffer.from(
      Buffer.from(
        array(current, index).buffer,
        array(current, index).byteOffset,
        array(current, index).byteLength,
      ),
    ),
  }));
const { GLTFLoader } = await import(
  pathToFileURL(require.resolve("three/addons/loaders/GLTFLoader.js"))
);
const sourceBytes = await readFile(sourcePath);
const { animations } = await new GLTFLoader().parseAsync(
  sourceBytes.buffer.slice(
    sourceBytes.byteOffset,
    sourceBytes.byteOffset + sourceBytes.byteLength,
  ),
  "",
);
const root = new Group();
const bones = source.json.nodes.map((node) => {
  const bone = new Object3D();
  bone.name = (node.name ?? "").replaceAll(":", "");
  if (node.translation) bone.position.fromArray(node.translation);
  if (node.rotation) bone.quaternion.fromArray(node.rotation);
  if (node.scale) bone.scale.fromArray(node.scale);
  return bone;
});
source.json.nodes.forEach((node, i) =>
  node.children?.forEach((child) => bones[i].add(bones[child])),
);
bones.filter((bone) => !bone.parent).forEach((bone) => root.add(bone));

for (const name of ["walk"]) {
  const original = source.json.animations.find((a) => a.name === name);
  const target = current.json.animations.find((a) => a.name === name);
  assert.deepEqual(original.channels, target.channels);
  // Restore natural pelvis, knee and ankle animation before widening the steps.
  target.samplers.forEach((sampler, i) => {
    const values = array(source, original.samplers[i].output);
    assert.equal(array(current, sampler.output).length, values.length);
    array(current, sampler.output).set(values);
  });
  const clip = animations.find((a) => a.name === name).clone();
  clip.tracks = clip.tracks.filter(
    (track) =>
      !/(?:Foot|ToeBase|Toe_End)\.(?:position|scale)$/.test(track.name),
  );
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip).play();
  action.clampWhenFinished = true;
  action.setLoop(2200, 1); // LoopOnce; do not wrap the transition's final frame.
  for (const [side, sign] of [
    ["Left", 1],
    ["Right", -1],
  ]) {
    const thigh = root.getObjectByName(`mixamorig${side}UpLeg`);
    const foot = root.getObjectByName(`mixamorig${side}Foot`);
    const toe = root.getObjectByName(`mixamorig${side}ToeBase`);
    const channel = (bone) =>
      target.channels.find(
        (c) =>
          current.json.nodes[c.target.node].name.replaceAll(":", "") ===
            bone.name && c.target.path === "rotation",
      );
    const upper = target.samplers[channel(thigh).sampler];
    const ankle = target.samplers[channel(foot).sampler];
    const times = array(current, upper.input);
    assert.deepEqual(times, array(current, ankle.input));
    times.forEach((time, frame) => {
      action.paused = false;
      mixer.setTime(Math.min(time, clip.duration - 1e-7));
      root.updateMatrixWorld(true);
      const start = thigh.getWorldPosition(new Vector3());
      const end = foot.getWorldPosition(new Vector3());
      const originalAnkle = foot.getWorldQuaternion(new Quaternion());
      const direction = end.clone().sub(start);
      // An offset preserves the source's curved swing and lateral weight transfer.
      // It does not clamp every ankle to the same rail as the old minimum lane did.
      const offset = 0.052;
      const desired = direction.clone();
      desired.x += sign * offset;
      const swing = new Quaternion().setFromUnitVectors(
        direction.clone().normalize(),
        desired.normalize(),
      );
      assert(
        swing.angleTo(new Quaternion()) < 0.45,
        `${name}: excessive thigh correction`,
      );
      const parent = thigh.parent.getWorldQuaternion(new Quaternion());
      thigh.quaternion.premultiply(
        parent.clone().invert().multiply(swing).multiply(parent),
      );
      thigh.quaternion
        .normalize()
        .toArray(array(current, upper.output), frame * 4);
      root.updateMatrixWorld(true);
      // Retain heel lift/banking, reduce source toe-in without locking swing yaw.
      const forward = toe
        .getWorldPosition(new Vector3())
        .sub(foot.getWorldPosition(new Vector3()));
      const yaw = Math.atan2(forward.x, forward.z);
      const turn = Math.abs(yaw) < Math.PI / 3 ? -yaw * 0.7 : 0;
      const world = new Quaternion()
        .setFromAxisAngle(new Vector3(0, 1, 0), turn)
        .multiply(originalAnkle);
      foot.parent
        .getWorldQuaternion(parent)
        .invert()
        .multiply(world)
        .normalize()
        .toArray(array(current, ankle.output), frame * 4);
    });
  }
  mixer.stopAllAction();
}

for (const { index, bytes } of untouched) {
  const values = array(current, index);
  assert(
    bytes.equals(
      Buffer.from(values.buffer, values.byteOffset, values.byteLength),
    ),
    `Unrelated accessor ${index} changed`,
  );
}

// Refresh accessor bounds; no repacking/re-export of unrelated animations.
for (const a of current.json.animations.filter((a) => a.name === "walk")) {
  for (const index of new Set(a.samplers.flatMap((s) => [s.input, s.output]))) {
    const accessor = current.json.accessors[index];
    const values = array(current, index);
    const size = values.length / accessor.count;
    for (const field of ["min", "max"])
      if (accessor[field]) {
        accessor[field] = Array.from({ length: size }, (_, c) => {
          const channel = Array.from(
            { length: accessor.count },
            (_, i) => values[i * size + c],
          );
          return field === "min" ? Math.min(...channel) : Math.max(...channel);
        });
      }
  }
}
const metadata = Buffer.from(JSON.stringify(current.json));
const jsonLength = Math.ceil(metadata.length / 4) * 4;
const output = Buffer.alloc(28 + jsonLength + current.bin.length);
output.write("glTF");
output.writeUInt32LE(2, 4);
output.writeUInt32LE(output.length, 8);
output.writeUInt32LE(jsonLength, 12);
output.write("JSON", 16);
output.fill(32, 20, 20 + jsonLength);
metadata.copy(output, 20);
output.writeUInt32LE(current.bin.length, 20 + jsonLength);
output.write("BIN\0", 24 + jsonLength);
current.bin.copy(output, 28 + jsonLength);
await writeFile(outputPath, output);
console.log("Updated only walk:", outputPath);
