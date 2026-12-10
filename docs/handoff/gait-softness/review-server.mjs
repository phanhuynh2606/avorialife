import { createServer } from "node:http";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve, join, extname } from "node:path";
const root = process.cwd(),
  here = resolve("tmp/gait-softness");
await mkdir(here, { recursive: true });
await writeFile(
  join(here, "before.glb"),
  execFileSync(
    "git",
    ["show", "65d6f495:apps/web/public/models/characters/anims.glb"],
    { maxBuffer: 20e6 },
  ),
);
await copyFile(
  new URL("./review.html", import.meta.url),
  join(here, "review.html"),
);
const req = createRequire(resolve("packages/game-client/package.json"));
const three = resolve(dirname(req.resolve("three")), "..");
const ts = createRequire(resolve("package.json"))("typescript");
const path = "packages/game-client/src/avatar/PresetAvatar.tsx";
const before = execFileSync("git", ["show", `65d6f495:${path}`], {
  encoding: "utf8",
});
const after = await readFile(path, "utf8");
await writeFile(
  join(here, "gait-posture.mjs"),
  ts.transpileModule(
    await readFile("packages/game-client/src/avatar/gait-posture.ts", "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ES2022,
      },
    },
  ).outputText,
);
for (const [label, source] of [
  ["before", before],
  ["after", after],
]) {
  let text = source.slice(
    source.indexOf(
      label === "before"
        ? "function adjustRunningShoes"
        : "export function relaxRunningHands",
    ),
  );
  text = text.replace(
    /^(?:export )?function (adjustRunningShoes|groundClipShoes)/gm,
    "export function $1",
  );
  text =
    `import * as THREE from 'three/webgpu';\nimport {clone} from 'three/addons/utils/SkeletonUtils.js';\nconst WORLD_CONFIG={runSpeed:3.2}; const FOOTSTEP_PHASES={walk:[0.27,0.78],run:[0.33,0.84]}; const FOOT_CLIP={SLOW:'run_to_walk'}; const TOE_ROTATION=/ToeBase\\.quaternion$/; const RUN_SHOE_TOE_BLEND=.44,RUN_SHOE_ANKLE_BLEND=.35,RUN_PLANT_START=.012,RUN_PLANT_END=.04;\n` +
    `const SWING_SHOE_FREEDOM=.35;\n` +
    (label === "after"
      ? "export {alignGaitHead} from './gait-posture.mjs';\n"
      : "") +
    text;
  await writeFile(
    join(here, `${label}-grounding.mjs`),
    ts.transpileModule(text, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ES2022,
      },
    }).outputText,
  );
}
const types = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".html": "text/html",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
};
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "POST" && url.pathname === "/frame") {
      const name = url.searchParams.get("name");
      if (!/^[a-z0-9_-]+$/.test(name)) throw Error("invalid frame");
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      await mkdir(join(here, "frames"), { recursive: true });
      await writeFile(
        join(here, "frames", name + ".png"),
        Buffer.concat(chunks),
      );
      res.end("ok");
      return;
    }
    let path;
    if (url.pathname.startsWith("/three/"))
      path = join(three, url.pathname.slice(7));
    else if (url.pathname.startsWith("/models/"))
      path = join(root, "apps/web/public", url.pathname);
    else path = join(here, url.pathname === "/" ? "review.html" : url.pathname);
    const bytes = await readFile(path);
    res.setHeader(
      "Content-Type",
      types[extname(path)] ?? "application/octet-stream",
    );
    res.end(bytes);
  } catch (e) {
    res.statusCode = 500;
    res.end(String(e));
  }
}).listen(39823, "127.0.0.1", () =>
  console.log("Gait review http://127.0.0.1:39823"),
);
