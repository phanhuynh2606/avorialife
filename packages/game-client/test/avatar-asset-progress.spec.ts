import { expect, it, vi } from "vitest";
import {
  avatarLoadProgress,
  subscribeAvatarLoadProgress,
  trackAvatarFiles,
  trackAvatarLoader,
} from "../src/avatar/asset-progress";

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
