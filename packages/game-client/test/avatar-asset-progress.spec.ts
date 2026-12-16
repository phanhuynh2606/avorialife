import { expect, it, vi } from "vitest";
import {
  avatarLoadProgress,
  subscribeAvatarLoadProgress,
  trackAvatarFiles,
  trackAvatarLoader,
} from "../src/avatar/asset-progress";

it("keeps parallel asset requests pending offline and retries each once on reconnect", () => {
  vi.useFakeTimers();
  const browser = new EventTarget();
  vi.stubGlobal("window", browser);
  vi.stubGlobal("navigator", { onLine: false });
  try {
    const load = vi.fn(
      (
        url: string,
        done: (value: string) => void,
        _progress?: (event: ProgressEvent) => void,
        fail?: (error: unknown) => void,
      ) => {
        if (navigator.onLine && url.endsWith(".glb")) done(url);
        else fail?.(new Error(url));
      },
    );
    const loader = { load };
    trackAvatarLoader(loader);
    const done = vi.fn();
    const fail = vi.fn();
    loader.load("avatar.glb", done, undefined, fail);
    loader.load("mask.png", done, undefined, fail);
    expect(fail).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { onLine: true });
    browser.dispatchEvent(new Event("online"));
    browser.dispatchEvent(new Event("online"));
    vi.runAllTimers();
    expect(load).toHaveBeenCalledTimes(4);
    expect(done).toHaveBeenCalledWith("avatar.glb");
    expect(fail).toHaveBeenCalledWith(new Error("mask.png"));
    loader.load("missing.png", done, undefined, fail);
    expect(fail).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("waits for online when fetch fails just before the offline event", () => {
  vi.useFakeTimers();
  const browser = new EventTarget();
  vi.stubGlobal("window", browser);
  vi.stubGlobal("navigator", { onLine: true });
  try {
    const load = vi.fn(
      (
        _url: string,
        _done: () => void,
        _progress?: unknown,
        fail?: (error: unknown) => void,
      ) => fail?.(new TypeError("Failed to fetch")),
    );
    const loader = { load };
    trackAvatarLoader(loader);
    const fail = vi.fn();
    loader.load("anims.glb", vi.fn(), undefined, fail);
    vi.stubGlobal("navigator", { onLine: false });
    vi.advanceTimersByTime(30_000);
    expect(load).toHaveBeenCalledOnce();
    expect(fail).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { onLine: true });
    browser.dispatchEvent(new Event("online"));
    expect(load).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(load).toHaveBeenCalledTimes(2);
    expect(fail).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("reports real bytes, preserves loader callbacks, and does not wrap twice", () => {
  let report: ((event: ProgressEvent) => void) | undefined;
  const loader = {
    load: vi.fn(
      (
        _url: string,
        _loaded: unknown,
        progress: (event: ProgressEvent) => void,
      ) => {
        report = progress;
      },
    ),
  };
  trackAvatarFiles(["one.glb", "two.glb"]);
  trackAvatarLoader(loader as never);
  const wrapped = loader.load;
  trackAvatarLoader(loader as never);
  expect(loader.load).toBe(wrapped);
  const listener = vi.fn();
  const stop = subscribeAvatarLoadProgress(listener);
  const progress = vi.fn();
  loader.load("one.glb", () => {}, progress);
  report!({ loaded: 25, total: 100, lengthComputable: true } as ProgressEvent);
  expect(progress).toHaveBeenCalledOnce();
  expect(avatarLoadProgress().known).toBe(false);
  loader.load("two.glb", () => {}, progress);
  report!({ loaded: 50, total: 200, lengthComputable: true } as ProgressEvent);
  expect(avatarLoadProgress()).toEqual({ loaded: 75, total: 300, known: true });
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
});
