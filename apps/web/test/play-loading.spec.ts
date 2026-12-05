import { describe, expect, it } from "vitest";
import { getPlayLoadingState } from "../src/lib/play-loading";

const ready = {
  place: "farm",
  destinationKnown: true,
  profilePending: false,
  farmPending: false,
  sceneReady: true,
  sceneLoading: false,
  sceneFade: false,
} as const;

describe("màn tải và hộp thoại hướng dẫn", () => {
  it("mở thoại khi cảnh và dữ liệu đã sẵn sàng", () => {
    expect(getPlayLoadingState(ready)).toEqual({
      showLoading: false,
      dialogSceneReady: true,
    });
  });

  it.each([
    { place: "toCity" },
    { destinationKnown: false },
    { profilePending: true },
    { farmPending: true },
    { sceneReady: false },
    { sceneLoading: true },
  ] as const)("giữ màn tải và chặn thoại khi %j", (pending) => {
    expect(getPlayLoadingState({ ...ready, ...pending })).toEqual({
      showLoading: true,
      dialogSceneReady: false,
    });
  });

  it("chờ hết màn tối chuyển phòng dù màn tải đã tắt", () => {
    expect(getPlayLoadingState({ ...ready, sceneFade: true })).toEqual({
      showLoading: false,
      dialogSceneReady: false,
    });
  });
});
