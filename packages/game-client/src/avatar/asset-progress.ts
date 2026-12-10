import type { useGLTF } from "@react-three/drei";

type Loader = Parameters<NonNullable<Parameters<typeof useGLTF.preload>[3]>>[0];
const configured = new WeakSet<Loader>();
const listeners = new Set<() => void>();
const files = new Map<string, { loaded: number; total: number }>();
let urls: readonly string[] = [];
let snapshot = { loaded: 0, total: 0, known: false };

function publish() {
  const progress = urls.map((url) => files.get(url));
  snapshot = {
    loaded: progress.reduce((sum, file) => sum + (file?.loaded ?? 0), 0),
    total: progress.reduce((sum, file) => sum + (file?.total ?? 0), 0),
    known:
      progress.length > 0 && progress.every((file) => file && file.total > 0),
  };
  listeners.forEach((listener) => listener());
}

export function trackAvatarFiles(paths: readonly string[]) {
  urls = paths;
  publish();
}
export const avatarLoadProgress = () => snapshot;
export function subscribeAvatarLoadProgress(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Dùng ProgressEvent sẵn có của GLTFLoader, không tải lại hoặc giữ thêm ArrayBuffer. */
export function trackAvatarLoader(loader: Loader) {
  if (configured.has(loader)) return;
  configured.add(loader);
  const load = loader.load;
  loader.load = function (url, onLoad, onProgress, onError) {
    return load.call(
      this,
      url,
      onLoad,
      (event) => {
        onProgress?.(event);
        if (!urls.includes(url)) return;
        files.set(url, {
          loaded: event.loaded,
          total: event.lengthComputable ? event.total : 0,
        });
        publish();
      },
      onError,
    );
  };
}
