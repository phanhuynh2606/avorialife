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

/** Cộng các công việc chạy song song để tiến độ hình học không che tiến độ tải nhân vật. */
export function createPreparationProgress() {
  let currentScene = -1;
  let assets = 0;
  let geometry = 0;
  let avatar = false;
  return (
    scene: number,
    update: { assets?: number; geometry?: number; avatar?: boolean },
  ) => {
    if (scene < currentScene) return;
    if (scene > currentScene) {
      currentScene = scene;
      assets = 0;
      geometry = 0;
      avatar = false;
    }
    if (update.assets !== undefined)
      assets = Math.max(assets, Math.min(1, Math.max(0, update.assets)));
    if (update.geometry !== undefined)
      geometry = Math.max(geometry, Math.min(1, Math.max(0, update.geometry)));
    avatar ||= update.avatar ?? false;
    if (avatar) assets = 1;
    // Leave 64–78% for async shader preparation instead of hiding it behind completed geometry.
    return 12 + assets * 12 + geometry * 36 + (avatar ? 2 : 0);
  };
}
