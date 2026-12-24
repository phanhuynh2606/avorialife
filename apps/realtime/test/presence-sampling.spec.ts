import { describe, expect, it, vi } from "vitest";
import {
  DRIVING_FORMER_B,
  DRIVING_GROUND,
  DRIVING_YARDS,
  HANG_HANH,
  INTERIORS,
  playerPlace,
  PRESENCE_SAMPLE_PREFIX,
  summarizePresence,
  toHanoiWorld,
} from "@avoria/game-config";
import { samplePresence } from "../src/presence-sampling";

const outdoor = (x: number, y: number) =>
  JSON.stringify(toHanoiWorld({ x, y }));
const indoor = (interiorCode: string) =>
  JSON.stringify({ indoors: true, interiorCode });

describe("Vị trí dùng chung của Admin", () => {
  it.each([
    [0, -400, "Phố cổ"],
    [100, 0, "Ven Hồ Hoàn Kiếm"],
    [-100, 100, "Khu Nhà Thờ Lớn"],
    [0, 300, "Khu Tràng Tiền"],
    [300, 0, "Khu phố Pháp phía đông"],
  ])("phân khu từ tọa độ bản đồ %s %s", (x, y, name) => {
    expect(playerPlace(outdoor(x, y), false)?.name).toBe(name);
  });

  it("phân biệt hai sân sát hạch B", () => {
    expect(playerPlace(indoor(DRIVING_FORMER_B.code), false)?.name).toBe(
      "Sân sát hạch B (sân cũ)",
    );
    expect(playerPlace(indoor(DRIVING_YARDS.B.code), false)?.name).toBe(
      "Sân sát hạch B",
    );
  });

  it("ưu tiên phố hoặc nội thất và chỉ đếm mỗi người một lần", () => {
    const result = summarizePresence(
      new Map([
        ["presence-api:garden", "1"],
        ["presence-api:street", "1"],
        ["presence-api:shop", "1"],
        ["presence:street", outdoor(100, 0)],
        ["presence:shop", indoor("showroom_oto")],
        ["presence:exam", indoor(DRIVING_GROUND.code)],
        ["presence:old", indoor(HANG_HANH)],
      ]),
    );
    expect(result).toMatchObject({ total: 5, indoors: 1 });
    expect(
      result.places
        .filter((place) => place.online > 0)
        .map((place) => [place.name, place.online]),
    ).toEqual(
      expect.arrayContaining([
        ["Vườn nhà", 1],
        ["Ven Hồ Hoàn Kiếm", 1],
        [INTERIORS.showroom_oto!.name, 1],
        [DRIVING_GROUND.name, 1],
        [INTERIORS[HANG_HANH]!.name, 1],
      ]),
    );
    expect(playerPlace("{", true)?.name).toBe("Vườn nhà");
    expect(playerPlace(null, false)).toBeNull();
  });
});

describe("Lấy mẫu số người trực tuyến", () => {
  it("hai tiến trình chỉ lưu một mẫu mỗi nhịp và mẫu có TTL", async () => {
    const keys = new Map([
      ["presence-api:p", "1"],
      ["presence:p", outdoor(100, 0)],
    ]);
    const insert = vi.fn(async (key: string, value: string) => {
      if (keys.has(key)) return null;
      keys.set(key, value);
      return "OK";
    });
    const redis = {
      get: async (key: string) => keys.get(key) ?? null,
      scan: async (_cursor: string, _match: string, pattern: string) => [
        "0",
        [...keys.keys()].filter((key) => key.startsWith(pattern.slice(0, -1))),
      ],
      mget: async (batch: string[]) =>
        batch.map((key) => keys.get(key) ?? null),
      set: insert,
    } as unknown as Parameters<typeof samplePresence>[0];
    await Promise.all([
      samplePresence(redis, 301_000),
      samplePresence(redis, 320_000),
    ]);
    const key = PRESENCE_SAMPLE_PREFIX + 300_000;
    expect(JSON.parse(keys.get(key)!)).toMatchObject({
      at: 300_000,
      total: 1,
      places: [{ name: "Ven Hồ Hoàn Kiếm", online: 1 }],
    });
    expect(insert).toHaveBeenCalledWith(
      key,
      expect.any(String),
      "EX",
      86_400,
      "NX",
    );
    await samplePresence(redis, 400_000);
    expect(
      [...keys.keys()].filter((value) =>
        value.startsWith(PRESENCE_SAMPLE_PREFIX),
      ),
    ).toEqual([key]);
  });

  it("lỗi Redis không ghi mẫu 0 người", async () => {
    const redis = {
      get: vi.fn().mockRejectedValue(new Error("Redis offline")),
      set: vi.fn(),
    };
    await expect(
      samplePresence(
        redis as unknown as Parameters<typeof samplePresence>[0],
        301_000,
      ),
    ).rejects.toThrow("Redis offline");
    expect(redis.set).not.toHaveBeenCalled();
  });
});
