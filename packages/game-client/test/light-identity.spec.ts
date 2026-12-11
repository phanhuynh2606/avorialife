import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// R3F dựng lại object khi `args` đổi. Đèn/sương nhận giờ qua args => object mới mỗi phút => mọi material
// trong tầm nhìn dựng lại shader => giật. Giá trị theo giờ phải đi qua prop (color/intensity/near/far).
test.each(["src/GameCanvas.tsx", "src/hanoi/hang-hanh/HangHanhScene.tsx"])(
  "%s keeps clock-driven light and fog values out of constructor args",
  (file) => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const tags =
      source.match(
        /<(?:hemisphereLight|ambientLight|directionalLight|fog)\b[^>]*>/g,
      ) ?? [];
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) {
      const args = /\bargs=(\{[^}]*\}|\[[^\]]*\])/.exec(tag)?.[1];
      if (args) expect(args, tag).not.toMatch(/\bL\./);
    }
  },
);
