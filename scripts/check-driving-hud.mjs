import assert from "node:assert/strict";

// Run on a Playwright page with touch enabled and a vehicle already moving in /play.
export async function checkDrivingHud(page) {
  const original = page.viewportSize();
  try {
    for (const [width, height] of [
      [375, 812],
      [390, 844],
      [360, 740],
      [430, 932],
    ]) {
      await page.setViewportSize({ width, height });
      await page.locator(".cm-mini-mobile-open:visible").waitFor();
      await page.getByRole("button", { name: "Ga", exact: true }).waitFor();
      const collisions = await page.locator(".vhud-dial").evaluate((dial) => {
        const a = dial.getBoundingClientRect();
        const hits = [];
        for (const label of [
          "Mở bản đồ lớn",
          "Chụp ảnh nhóm",
          "Ga",
          "Phanh",
          "Còi xe",
          "Rẽ trái",
          "Rẽ phải",
        ]) {
          const el = [
            ...document.querySelectorAll('[aria-label="' + label + '"]'),
          ].find((node) => node.getClientRects().length);
          if (!el) throw new Error("Thiếu nút " + label);
          const b = (el.closest(".cm-mini-card") ?? el).getBoundingClientRect();
          if (!b.width || !b.height) throw new Error("Nút đang ẩn " + label);
          if (
            a.left < b.right &&
            a.right > b.left &&
            a.top < b.bottom &&
            a.bottom > b.top
          )
            hits.push(label);
        }
        return hits;
      });
      assert.deepEqual(collisions, [], width + "px: " + collisions.join(", "));
    }
  } finally {
    await page.setViewportSize(original);
  }
}
