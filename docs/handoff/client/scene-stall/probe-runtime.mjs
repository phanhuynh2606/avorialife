export function installProbe(
  compileDelayMs,
  detailedShaders = true,
  tracePipeline = false,
) {
  const bench = (globalThis.sceneBench = {
    events: [],
    tasks: [],
    builds: [],
    compiles: [],
    memory: [],
    errors: [],
    workers: [],
    painted: [],
    frames: [],
    lightKeyWork: { calls: 0, ms: 0 },
    camera: null,
    frameCount: 0,
    visibility: [{ at: performance.now(), state: document.visibilityState }],
    gates: { city: [], farm: [] },
    entries: [],
  });
  document.addEventListener("visibilitychange", () => {
    bench.visibility.push({
      at: performance.now(),
      state: document.visibilityState,
    });
  });
  addEventListener("sceneBenchGate", ({ detail }) => {
    if (detail.to) bench.gates[detail.to].push(detail.at);
    else bench.entries.push(detail);
  });
  let previousFrame = 0;
  function frame(now) {
    bench.frameCount++;
    if (previousFrame)
      bench.frames.push({
        at: now,
        duration: now - previousFrame,
        lightKeyCalls: bench.lightKeyWork.calls,
        lightKeyMs: bench.lightKeyWork.ms,
      });
    if (bench.frames.length > 6000) bench.frames.splice(0, 2000);
    previousFrame = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  new MutationObserver(() => {
    const loading = document.querySelector(".ls");
    const previous = bench.painted.at(-1);
    const background =
      loading?.querySelector(".ls-bg.is-ready")?.getAttribute("src") ?? null;
    if (
      previous?.visible === Boolean(loading) &&
      previous.background === background
    )
      return;
    if (!loading && !previous) return;
    const marker = {
      at: performance.now(),
      visible: Boolean(loading),
      background,
    };
    bench.painted.push(marker);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        marker.frame = performance.now();
      }),
    );
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  const BrowserWorker = globalThis.Worker;
  globalThis.Worker = class extends BrowserWorker {
    constructor(url, options) {
      super(url, options);
      const log = {
        path: String(url).slice(0, 150),
        incoming: [],
        started: performance.now(),
      };
      bench.workers.push(log);
      this.addEventListener("message", ({ data }) => {
        if (log.incoming.length < 12)
          log.incoming.push({
            fields: Object.keys(data ?? {}),
            at: performance.now(),
          });
      });
      this.addEventListener("error", ({ message }) => {
        log.error = message;
      });
    }
  };
  addEventListener("error", ({ message }) => {
    if (message && !bench.errors.includes(message) && bench.errors.length < 12)
      bench.errors.push(message);
  });
  addEventListener("unhandledrejection", (event) => {
    const message = String(event.reason);
    if (!bench.errors.includes(message) && bench.errors.length < 12)
      bench.errors.push(message);
  });
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) {
      if (duration > 100) bench.tasks.push({ startTime, duration });
    }
  }).observe({ type: "longtask", buffered: true });
  addEventListener("sceneBenchEvent", ({ detail }) => {
    bench.events.push({ ...detail, at: performance.now() });
    if (detail.type === "sceneLoading" && !detail.active && bench.gl) {
      bench.memory.push({ ...bench.gl.info.memory });
    }
  });
  addEventListener("sceneBenchRenderer", ({ detail: gl }) => {
    if (bench.gl === gl) return;
    bench.gl = gl;
    const renderObject = gl.renderObject;
    const wrappedLights = new WeakSet();
    gl.renderObject = function (...args) {
      const lights = args[6];
      if (lights?.getCacheKey && !wrappedLights.has(lights)) {
        wrappedLights.add(lights);
        const getCacheKey = lights.getCacheKey;
        lights.getCacheKey = function (...params) {
          const started = performance.now();
          try {
            return getCacheKey.apply(this, params);
          } finally {
            if (params[0] === true) {
              bench.lightKeyWork.calls++;
              bench.lightKeyWork.ms += performance.now() - started;
            }
          }
        };
      }
      return renderObject.apply(this, args);
    };
    gl.backend.device?.addEventListener("uncapturederror", (event) =>
      bench.errors.push(event.error?.message ?? String(event.error)),
    );
    bench.geometryOwners = new WeakMap();
    bench.textureOwners = new WeakMap();
    bench.liveTextures = new Set();
    for (const [method, add] of [
      ["createTexture", true],
      ["destroyTexture", false],
    ]) {
      const original = gl.info[method];
      gl.info[method] = function (texture) {
        if (add) bench.liveTextures.add(texture);
        else bench.liveTextures.delete(texture);
        return original.call(this, texture);
      };
    }
    const initGeometry = gl._geometries.initGeometry;
    gl._geometries.initGeometry = function (renderObject) {
      const names = [];
      for (
        let object = renderObject.object;
        object && names.length < 6;
        object = object.parent
      )
        names.push(object.name || object.type);
      bench.geometryOwners.set(renderObject.geometry, names.join(" / "));
      for (const value of Object.values(renderObject.material))
        if (value?.isTexture) bench.textureOwners.set(value, names.join(" / "));
      return initGeometry.call(this, renderObject);
    };
    const adapter = gl.backend.adapter?.info;
    if (adapter)
      bench.adapter = {
        vendor: adapter.vendor,
        architecture: adapter.architecture,
        description: adapter.description,
        fallback: adapter.isFallbackAdapter,
      };
    if (!detailedShaders) return;
    const device = gl.backend.device;
    if (tracePipeline && device) {
      bench.pipelineWaits = [];
      for (const method of ["createRenderPipelineAsync", "popErrorScope"]) {
        const original = device[method];
        device[method] = function (...args) {
          const start = performance.now();
          const pending = original.apply(this, args);
          const record = () =>
            bench.pipelineWaits.push({ method, start, end: performance.now() });
          pending.then(record, record);
          return pending;
        };
      }
    }
    const compile = gl.compileAsync;
    let nextCompile = 0;
    gl.compileAsync = async function (...args) {
      const id = ++nextCompile;
      const start = performance.now();
      let lightTraversals = 0;
      let lightTraversalMs = 0;
      let submitMs = 0;
      let failure;
      bench.compiles.push({
        id,
        start,
        target: gl.getRenderTarget()?.samples ?? null,
      });
      try {
        if (
          compileDelayMs &&
          bench.events.some((event) => event.type === "ready")
        ) {
          await new Promise((resolve) => setTimeout(resolve, compileDelayMs));
        }
        const scene = args[2] ?? (args[0]?.isScene ? args[0] : undefined);
        const traverse = scene?.traverseVisible;
        if (traverse)
          scene.traverseVisible = function (visit) {
            const started = performance.now();
            try {
              return traverse.call(this, visit);
            } finally {
              lightTraversals++;
              lightTraversalMs += performance.now() - started;
            }
          };
        let pending;
        const submittedAt = performance.now();
        try {
          pending = compile.apply(this, args);
        } finally {
          submitMs = performance.now() - submittedAt;
          if (traverse) scene.traverseVisible = traverse;
        }
        return await pending;
      } catch (error) {
        failure = String(error);
        throw error;
      } finally {
        bench.compiles.push({
          id,
          end: performance.now(),
          lightTraversals,
          lightTraversalMs,
          submitMs,
          error: failure,
        });
      }
    };
    const create = gl.backend.createNodeBuilder;
    const builderMetadata = new WeakMap();
    const previousCreated = gl.debug.onNodeBuilderCreated;
    const fogIds = new WeakMap();
    let nextFog = 0;
    gl.debug.onNodeBuilderCreated = (builder, renderObject) => {
      previousCreated?.(builder, renderObject);
      if (renderObject.camera?.isPerspectiveCamera)
        bench.camera = renderObject.camera;
      builderMetadata.set(builder, {
        key: renderObject.initialCacheKey,
        materialKey: renderObject.getMaterialCacheKey?.(),
        dynamicKey: renderObject.getDynamicCacheKey?.(),
        objectName: renderObject.object?.name,
        parents: (() => {
          const names = [];
          for (
            let p = renderObject.object?.parent;
            p && names.length < 5;
            p = p.parent
          )
            names.push(p.name || p.type);
          return names;
        })(),
        objectType: renderObject.object?.type,
        materialName: renderObject.material?.name,
        receiveShadow: renderObject.object?.receiveShadow,
        shadowPass: renderObject.material?.isShadowPassMaterial,
        pass: renderObject.passId,
        scene: renderObject.scene?.uuid,
        camera: renderObject.camera?.uuid,
        target:
          renderObject.context?.textures?.map((t) => t.uuid).join(",") ??
          "canvas",
        targetTextures: renderObject.context?.textures?.map((t) => [
          t.name,
          t.type,
          t.format,
        ]),
        samples: renderObject.context?.sampleCount,
        rendererContext: [gl.contextNode?.id, gl.contextNode?.version],
        lighting: renderObject.lightsNode?.getCacheKey?.(),
        mrt: renderObject.context?.mrt?.id,
        env: renderObject.scene?.environment?.uuid,
        fog: (() => {
          const fog = renderObject.scene?.fog;
          if (!fog) return null;
          if (!fogIds.has(fog)) fogIds.set(fog, ++nextFog);
          return [
            fogIds.get(fog),
            Boolean(fog.isFogExp2),
            fog.near,
            fog.far,
            fog.density,
            fog.color.getHexString(),
          ];
        })(),
        sceneName: renderObject.scene?.name,
        color: renderObject.material?.color?.getHexString(),
        map: renderObject.material?.map?.uuid,
        context: renderObject.context?.id,
        materialId: renderObject.material?.uuid,
        meshId: renderObject.object?.uuid,
      });
    };
    gl.backend.createNodeBuilder = function (...args) {
      const builder = create.apply(this, args);
      const build = builder.build;
      builder.build = function () {
        const start = performance.now();
        try {
          return build.call(this);
        } finally {
          bench.builds.push({
            start,
            duration: performance.now() - start,
            material: this.material?.type,
            samples: gl.getRenderTarget()?.samples ?? null,
            rendering: Boolean(gl._currentRenderContext),
            ...builderMetadata.get(this),
          });
        }
      };
      const buildAsync = builder.buildAsync;
      builder.buildAsync = async function () {
        const start = performance.now();
        try {
          return await buildAsync.call(this);
        } finally {
          bench.builds.push({
            start,
            duration: performance.now() - start,
            material: this.material?.type,
            async: true,
            ...builderMetadata.get(this),
          });
        }
      };
      return builder;
    };
  });
}
