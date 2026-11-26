import { describe, expect, it } from "vitest";
import { createHanoiRoadNames } from "../src/hanoi-road-names";

describe("Tên vị trí ở Hà Nội", () => {
  it("ưu tiên tên ngõ/ngách trong nửa bề rộng cộng 1 m và lấy phố gần nhất bên ngoài", () => {
    const line = (y: number) => [
      { x: -30, y },
      { x: 30, y },
    ];
    const name = createHanoiRoadNames([
      { id: 1, kind: "minor", name: "Phố Hàng Bạc", line: line(-310) },
      {
        id: 2,
        kind: "ngo",
        name: "Ngõ 24 Hàng Bạc",
        line: line(-315),
        generated: true,
      },
      {
        id: 3,
        kind: "ngach",
        name: "Ngách 6 / Ngõ 24 Hàng Bạc",
        line: line(-321),
      },
      { id: 4, kind: "ngo", line: line(-305) },
    ]);
    expect(name({ x: 0, y: -312.5 })).toBe("Ngõ 24 Hàng Bạc · Phố cổ");
    expect(name({ x: 0, y: -312.4 })).toBe("Phố Hàng Bạc");
    expect(name({ x: 0, y: -319 })).toBe("Ngách 6 / Ngõ 24 Hàng Bạc · Phố cổ");
    expect(name({ x: 0, y: -318.9 })).toBe("Phố Hàng Bạc");
    expect(name({ x: 0, y: -305 })).toBe("Phố Hàng Bạc");
    expect(createHanoiRoadNames([])({ x: 0, y: 0 })).toBeUndefined();
  });
});
