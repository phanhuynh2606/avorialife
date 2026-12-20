import * as THREE from "three/webgpu";
export { SHOWROOM_ENVIRONMENT } from "@avoria/assets-manifest";
export { lightAt } from "./daylight";

const prepared = new WeakMap<
  THREE.WebGPURenderer,
  {
    source: THREE.Texture;
    result: Promise<THREE.RenderTarget>;
  }
>();

/** One prefiltered environment per renderer; shader linking finishes before the real PMREM draws. */
export function prepareEnvironment(
  renderer: THREE.WebGPURenderer,
  source: THREE.Texture,
) {
  const cached = prepared.get(renderer);
  if (cached?.source === source) return cached.result;
  if (cached)
    void cached.result.then(
      (target) => target.dispose(),
      () => {},
    );
  const result = buildEnvironment(renderer, source);
  prepared.set(renderer, { source, result });
  void result.catch(() => {
    if (prepared.get(renderer)?.result === result) prepared.delete(renderer);
  });
  return result;
}

async function buildEnvironment(
  renderer: THREE.WebGPURenderer,
  source: THREE.Texture,
) {
  await renderer.init();
  let compiling = true;
  const jobs: Promise<unknown>[] = [];
  const programs = new Set<string>();
  // Use the generator's actual meshes, materials, camera and render targets, without a private Three API.
  const compiler = new Proxy(renderer, {
    get(target, property) {
      if (property === "render")
        return (object: THREE.Object3D, camera: THREE.Camera) => {
          if (!compiling) return target.render(object, camera);
          const mesh = object as THREE.Mesh;
          const output = target.getRenderTarget();
          // PMREM's LOD meshes share attributes and shader code; compile each material/target format once.
          const key = `${Array.isArray(mesh.material) ? mesh.material.map((m) => m.uuid).join(":") : mesh.material.uuid}:${output?.texture.type}:${output?.texture.format}:${output?.samples}`;
          if (programs.has(key)) return;
          programs.add(key);
          jobs.push(target.compileAsync(object, camera));
        };
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const generator = new THREE.PMREMGenerator(compiler);
  let target: THREE.RenderTarget | undefined;
  try {
    target = generator.fromEquirectangular(source);
    await Promise.all(jobs);
    compiling = false;
    // Repeat the identical filter with the linked programs; only this pass produces pixels.
    generator.fromEquirectangular(source, target);
    return target;
  } catch (error) {
    await Promise.allSettled(jobs);
    target?.dispose();
    throw error;
  } finally {
    generator.dispose();
  }
}
