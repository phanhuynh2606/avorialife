// node scripts/replace-run.mjs <current-library.glb> <baked-run.glb> <output.glb>
// Append only run and its transition. Preserve every other animation's accessor bytes.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(
  new URL("../packages/game-client/package.json", import.meta.url),
);
const { Quaternion } = await import(
  pathToFileURL(require.resolve("three/webgpu"))
);
const { GLTFLoader } = await import(
  pathToFileURL(require.resolve("three/addons/loaders/GLTFLoader.js"))
);
const [libraryPath, runPath, outputPath] = process.argv.slice(2);
assert(outputPath, "Expected library, baked run and output paths");
async function read(path) {
  const bytes = await readFile(path);
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length));
  const bin = bytes.subarray(28 + length);
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
  return { json, bin, gltf };
}
const library = await read(libraryPath);
const baked = await read(runPath);
const run = baked.gltf.animations.find((a) => a.name === "run");
const walk = library.gltf.animations.find((a) => a.name === "walk");
assert(run && walk);
const transition = walk.clone();
transition.name = "run_to_walk";
// Contact phases: new jog left/right 0.33/0.84; walk left/right 0.27/0.78.
for (const track of transition.tracks) {
  const running = run.tracks.find((t) => t.name === track.name);
  if (!running) continue;
  const w = track.InterpolantFactoryMethodLinear();
  const r = running.InterpolantFactoryMethodLinear();
  const size = track.getValueSize();
  const values = new Float32Array(track.values.length);
  track.times.forEach((time, frame) => {
    const phase = time / transition.duration;
    const blend = (1 - phase) ** 2;
    const a = w.evaluate(time);
    const b = r.evaluate(((phase + 0.06) % 1) * run.duration);
    if (size === 4)
      new Quaternion()
        .fromArray(a)
        .slerp(new Quaternion().fromArray(b), blend)
        .toArray(values, frame * size);
    else
      for (let c = 0; c < size; c++)
        values[frame * size + c] = a[c] * (1 - blend) + b[c] * blend;
  });
  track.values = values;
}
const json = library.json;
const chunks = [library.bin];
let length = library.bin.length;
function append(values, size) {
  const view = json.bufferViews.length;
  const data = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
  json.bufferViews.push({
    buffer: 0,
    byteOffset: length,
    byteLength: data.length,
  });
  chunks.push(data);
  length += data.length;
  const index = json.accessors.length;
  const accessor = {
    bufferView: view,
    componentType: 5126,
    count: values.length / size,
    type: { 1: "SCALAR", 3: "VEC3", 4: "VEC4" }[size],
  };
  if (size === 1) {
    accessor.min = [values[0]];
    accessor.max = [values.at(-1)];
  }
  json.accessors.push(accessor);
  return index;
}
for (const clip of [run, transition]) {
  const animation = { name: clip.name, samplers: [], channels: [] };
  for (const track of clip.tracks) {
    const [name, property] = track.name.split(".");
    const node = json.nodes.findIndex(
      (n) => n.name?.replaceAll(":", "") === name,
    );
    assert(node >= 0, `Unknown bone ${name}`);
    const sampler = animation.samplers.length;
    animation.samplers.push({
      input: append(track.times, 1),
      output: append(track.values, track.getValueSize()),
      interpolation: "LINEAR",
    });
    animation.channels.push({
      sampler,
      target: {
        node,
        path: {
          quaternion: "rotation",
          position: "translation",
          scale: "scale",
        }[property],
      },
    });
  }
  const index = json.animations.findIndex((a) => a.name === clip.name);
  assert(index >= 0);
  json.animations[index] = animation;
}
json.buffers[0].byteLength = length;
const metadata = Buffer.from(JSON.stringify(json));
const jsonLength = Math.ceil(metadata.length / 4) * 4;
const output = Buffer.alloc(28 + jsonLength + length);
output.write("glTF");
output.writeUInt32LE(2, 4);
output.writeUInt32LE(output.length, 8);
output.writeUInt32LE(jsonLength, 12);
output.write("JSON", 16);
output.fill(32, 20, 20 + jsonLength);
metadata.copy(output, 20);
output.writeUInt32LE(length, 20 + jsonLength);
output.write("BIN\0", 24 + jsonLength);
Buffer.concat(chunks).copy(output, 28 + jsonLength);
assert(
  output
    .subarray(28 + jsonLength, 28 + jsonLength + library.bin.length)
    .equals(library.bin),
);
await writeFile(outputPath, output);
console.log(
  `Replaced run (${run.duration}s) and run_to_walk (${transition.duration}s); preserved walk and 12 other clips byte-for-byte`,
);
