import { describe, expect, it } from "vitest";
import {
  POIS,
  JOBS_CONFIG,
  PARK_POI_CODE,
  POI_SERVICE,
  isCityPoiInteractive,
} from "@avoria/game-config";
import {
  jobPins,
  sideQuestPins,
  newlyAvailableSideQuests,
} from "./city-discovery";

describe("Khám phá việc ngoài phố", () => {
  it("liệt kê mọi nơi nhận ca, dùng chung số ca và giữ khoá theo từng việc", () => {
    const jobs = jobPins(JOBS_CONFIG.cleanup.unlockLevel, 1);
    expect(jobs).toHaveLength(6);
    expect(
      jobs.filter((p) => p.job === "cleanup").map((p) => p.poi.code),
    ).toEqual(JOBS_CONFIG.cleanup.areas);
    expect(jobs.find((p) => p.poi.code === PARK_POI_CODE)).toMatchObject({
      locked: false,
      remaining: JOBS_CONFIG.shiftsPerDay - 1,
    });
    expect(jobs.find((p) => p.job === "paper")).toMatchObject({
      locked: true,
      unlockLevel: JOBS_CONFIG.paper.unlockLevel,
    });
    expect(jobPins(1, 100).every((p) => p.remaining === 0)).toBe(true);
    expect(jobPins(1, undefined).every((p) => p.remaining === null)).toBe(true);
  });

  it("chọn POI đúng lịch, phân biệt việc mới và việc xong, giữ nơi hẹn khi NPC vắng", () => {
    const quests = [
      { code: "x", npc: "co_hoa", status: "AVAILABLE" },
      { code: "y", npc: "ong_nam", status: "CLAIMABLE" },
      { code: "z", npc: "chi_ngan", status: "LOCKED" },
    ] as const;
    const pins = sideQuestPins(quests, 18);
    expect(pins.map(({ poi, mark }) => [poi.code, mark])).toEqual([
      ["quang_truong", "!"],
      ["khu_cau_ca", "?"],
      ["tiem_goi_dau", undefined],
    ]);
    expect(
      sideQuestPins(quests, 22).find((p) => p.quest.npc === "ong_nam"),
    ).toMatchObject({ present: false });
    expect(newlyAvailableSideQuests([], quests)).toHaveLength(0);
    expect(
      newlyAvailableSideQuests([{ ...quests[0], status: "LOCKED" }], quests),
    ).toEqual([quests[0]]);
  });

  it("chỉ mở POI có chức năng và Văn phòng Phường có dịch vụ riêng", () => {
    const ward = POIS.find((p) =>
      p.services?.includes(POI_SERVICE.WARD_OFFICE),
    );
    expect(ward?.npc).toBe("npc_co_hoa");
    const inactive = POIS.filter((p) => !isCityPoiInteractive(p));
    expect(inactive.map((p) => p.code)).toEqual(["cong_xom_vuon"]);
    expect(
      isCityPoiInteractive({
        ...ward!,
        code: "canh-quan",
        services: [],
        npc: undefined,
      }),
    ).toBe(false);
  });
});
