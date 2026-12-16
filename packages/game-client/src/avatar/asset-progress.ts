import type { Loader } from "three";

const configured = new WeakSet<object>();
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

/** Dùng ProgressEvent sẵn có của loader, không giữ thêm ArrayBuffer. */
export function trackAvatarLoader<T>(loader: Pick<Loader<T>, "load">) {
  if (configured.has(loader)) return;
  configured.add(loader);
  const load = loader.load;
  loader.load = function (url, onLoad, onProgress, onError) {
    const progress = (event: ProgressEvent) => {
      onProgress?.(event);
      if (!urls.includes(url)) return;
      files.set(url, {
        loaded: event.loaded,
        total: event.lengthComputable ? event.total : 0,
      });
      publish();
    };
    // Giữ promise của Suspense đang chờ, tránh lưu lỗi mạng vào cache của useLoader.
    const retry = () => load.call(this, url, onLoad, progress, onError);
    // Trình duyệt có thể báo online trước khi service worker nối mạng lại.
    const resume = () =>
      setTimeout(() => {
        if (navigator.onLine) retry();
        else window.addEventListener("online", resume, { once: true });
      }, 250);
    return load.call(this, url, onLoad, progress, (error) => {
      if (typeof window === "undefined") return onError?.(error);
      if (
        !navigator.onLine ||
        error instanceof TypeError ||
        error instanceof Event
      ) {
        resume();
      } else {
        onError?.(error);
      }
    });
  };
}
