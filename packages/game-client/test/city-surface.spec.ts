import { describe, expect, it } from "vitest";
import {
  CITY_SPACES,
  LEGACY_CITY_POIS as POIS,
  PIER,
  ROADS,
} from "@avoria/game-config";
import {
  legacyCitySurfaceHeight as citySurfaceHeight,
  CITY_SURFACE,
  CITY_SIDEWALKS,
} from "../src/city-surface";

describe("city foot placement", () => {
  it("uses authored court and garden heights, with roads taking precedence", () => {
    for (const code of [
      "san_chung_tay",
      "vuon_san_chung_tay",
      "san_cho",
      "loi_dao_ven_song",
    ]) {
      const space = CITY_SPACES.find((s) => s.code === code)!;
      expect(
        citySurfaceHeight(
          space.rect.x + space.rect.w / 2,
          space.rect.y + space.rect.h / 2,
        ),
        code,
      ).toBe(CITY_SURFACE[space.kind]);
    }
    expect(citySurfaceHeight(287, 72)).toBe(CITY_SURFACE.road);
  });
  it("sidewalks sit above roads but never cover a road at intersections", () => {
    expect(CITY_SURFACE.sidewalk).toBeGreaterThan(CITY_SURFACE.road);
    for (const walk of CITY_SIDEWALKS)
      for (const road of ROADS) {
        const overlap =
          walk.x < road.x + road.w &&
          walk.x + walk.w > road.x &&
          walk.y < road.y + road.h &&
          walk.y + walk.h > road.y;
        expect(overlap).toBe(false);
      }
  });
  it("uses the visible surface rather than zero on road, sidewalk and their intersections", () => {
    expect(citySurfaceHeight(200, 140)).toBe(CITY_SURFACE.road);
    expect(citySurfaceHeight(196, 140)).toBe(CITY_SURFACE.sidewalk);
    expect(citySurfaceHeight(140, 104)).toBe(CITY_SURFACE.road);
    expect(citySurfaceHeight(250, 80)).toBe(0);
  });

  it("supports park paths, square and fishing pier without lowering road intersections", () => {
    const park = POIS.find((p) => p.code === "cong_vien")!.at;
    const square = POIS.find((p) => p.code === "quang_truong")!.at;
    expect(citySurfaceHeight(park.x + 10, park.y)).toBe(CITY_SURFACE.parkPath);
    expect(citySurfaceHeight(square.x, square.y)).toBe(CITY_SURFACE.square);
    expect(citySurfaceHeight(PIER.x + 2, PIER.y + 5)).toBe(CITY_SURFACE.pier);
  });
});
