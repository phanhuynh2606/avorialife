export function createSceneProgress() {
  let currentScene = -1;
  let currentPercent = -1;
  return (scene: number, percent: number, ready = false) => {
    if (scene < currentScene || !Number.isFinite(percent)) return;
    if (scene > currentScene) {
      currentScene = scene;
      currentPercent = -1;
    }
    const next = ready ? 100 : Math.min(98, Math.max(0, Math.round(percent)));
    if (next <= currentPercent) return;
    currentPercent = next;
    return next;
  };
}

export function waitForCompileProgress(
  onTimeout: () => void,
  idleMs: number,
  maxMs: number,
) {
  const started = performance.now();
  let lastProgress = started;
  let loaded = 0;
  let timer = setTimeout(check, Math.min(idleMs, maxMs));

  function check() {
    const remaining =
      Math.min(lastProgress + idleMs, started + maxMs) - performance.now();
    if (remaining <= 0) onTimeout();
    else timer = setTimeout(check, remaining);
  }

  return {
    progress(next: number) {
      if (next <= loaded) return;
      loaded = next;
      lastProgress = performance.now();
    },
    stop: () => clearTimeout(timer),
  };
}
