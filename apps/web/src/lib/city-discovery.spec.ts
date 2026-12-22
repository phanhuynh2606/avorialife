import { describe, expect, it } from "vitest";
import {
  POIS,
  JOBS_CONFIG,
  PARK_POI_CODE,
  POI_SERVICE,
  HANOI_PORTALS,
  NPCS,
  WARD_CONTACT_NPC,
  npcShiftAt,
  cityPoiShortcut,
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
    // 4 khu dọn rác + 1 nơi cho mỗi việc còn lại; thêm việc mới thì đổi số này có chủ ý.
    expect(jobs).toHaveLength(10);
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
    expect(sideQuestPins([{ ...quests[2], status: "AVAILABLE" }], 18)[0]).toMatchObject({
      present: true, mark: "!", streetNpc: undefined, poi: { code: "tiem_goi_dau" },
    });
    expect(sideQuestPins([{ code: "vet", npc: "bac_si_tam", status: "CLAIMABLE" }], 18)[0]).toMatchObject({
      mark: "?", streetNpc: undefined, poi: { code: "thu_y" },
    });
    const pins = sideQuestPins(quests, 18);
    expect(pins.map(({ poi, mark }) => [poi.code, mark])).toEqual([
      ["quang_truong", "!"],
      ["khu_cau_ca", "?"],
      ["tiem_goi_dau", undefined],
    ]);
    expect(
      sideQuestPins(quests, 23).find((p) => p.quest.npc === "ong_nam"),
    ).toMatchObject({ present: true, mark: "?", streetNpc: "npc_ong_nam", poi: { code: "khu_cau_ca" } });
    expect(sideQuestPins(quests, 16)[0]?.poi.code).toBe("nha_van_hoa");
    expect(sideQuestPins(quests, 17)[0]?.poi.code).toBe("quang_truong");
    expect(
      sideQuestPins(quests, 4).find((p) => p.quest.npc === "ong_nam"),
    ).toMatchObject({ present: false });
    expect(newlyAvailableSideQuests([], quests)).toHaveLength(0);
    expect(
      newlyAvailableSideQuests([{ ...quests[0], status: "LOCKED" }], quests),
    ).toEqual([quests[0]]);
  });

  it("mọi POI trên bản đồ đều mở bảng dịch vụ hoặc có cổng về vườn", () => {
    const ward = POIS.find((p) =>
      p.services?.includes(POI_SERVICE.WARD_OFFICE),
    );
    expect(ward).toBeDefined();
    for (const poi of POIS) {
      if (poi.code === "cong_xom_vuon") {
        expect(
          HANOI_PORTALS.some(
            ({ at }) => at.x === poi.at.x && at.y === poi.at.y,
          ),
        ).toBe(true);
      } else {
        expect(isCityPoiInteractive(poi), poi.name).toBe(true);
        expect(cityPoiShortcut(poi, false)?.code).toBe(poi.code);
      }
    }
    expect(
      isCityPoiInteractive({
        ...ward!,
        code: "canh-quan",
        services: [],
        npc: WARD_CONTACT_NPC,
      }),
    ).toBe(false);
  });

  it("bảng phường không đánh dấu Cô Hòa đang đứng tại văn phòng", () => {
    const ward = POIS.find((poi) =>
      poi.services?.includes(POI_SERVICE.WARD_OFFICE),
    );
    const contact = NPCS.find((npc) => npc.code === WARD_CONTACT_NPC)!;
    expect(ward?.npc).toBeUndefined();
    expect(npcShiftAt(contact, 5)).toBeUndefined();
    expect(npcShiftAt(contact, 6)?.poi).toBe("nha_van_hoa");
    expect(npcShiftAt(contact, 17)?.poi).toBe("quang_truong");
    expect(contact.schedule.some((shift) => shift.poi === ward?.code)).toBe(
      false,
    );
  });
});
