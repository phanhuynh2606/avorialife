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
