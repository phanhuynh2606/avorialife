import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [, , prefix, origin = "http://127.0.0.1:3127"] = process.argv;
assert(
  prefix,
  "Usage: node scripts/check-falco-drive.mjs <playwright-prefix> [origin]",
);
const { chromium } = createRequire(resolve(prefix, "package.json"))(
  "playwright",
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const stopped = () =>
    page.waitForFunction(
      () => document.querySelector("output")?.value === "0 km/h",
    );
  await page.goto(new URL("/lab/vehicles?strada=1&drive=1", origin).href, {
    timeout: 240000,
  });
  await stopped();
  const cars = page.getByLabel("Đổi xe");
  assert.equal(await cars.locator("option").count(), 11);
  assert.equal(await cars.inputValue(), "supercar_ev");
  await cars.selectOption("muscle");
  await page.keyboard.press("v");
  await page.getByRole("button", { name: /Ghế lái/ }).waitFor();
  await page.keyboard.press("c");
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => parseInt(document.querySelector("output").value) > 34,
  );
  await page.keyboard.down("a");
  await page.keyboard.down("Space");
  await page.waitForFunction(
    () => document.querySelector("output").value.includes("Drift"),
    null,
    { timeout: 3500 },
  );
  await page.keyboard.up("Space");
  await page.keyboard.up("a");
  await page.waitForFunction(
    () => !document.querySelector("output").value.includes("Drift"),
    null,
    { timeout: 2000 },
  );
  await page.keyboard.up("w");
  await page.keyboard.press("c");
  await page.getByRole("button", { name: /Ghế lái/ }).waitFor();
  await page.keyboard.press("r");
  await stopped();
  await page.getByText("Thoát").click();
  await page.getByText("Lái thử ô tô").click();
  await stopped();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", { value: undefined }),
  );
  await page.setViewportSize({ width: 375, height: 730 });
  await page.reload();
  await stopped();
  assert(
    await page.evaluate(
      () => !!document.querySelector("canvas")?.getContext("webgl2"),
    ),
  );
  await page.getByText("Phanh / lùi").hover();
  await page.mouse.down();
  await page.waitForFunction(() =>
    document.querySelector("output")?.value.startsWith("R"),
  );
  await page.mouse.up();
  await page.getByText("Thoát").click();
  const toggle = page.getByRole("checkbox", { name: "Sơn và kính mới" });
  const canvas = page.locator("canvas");
  // Exclude the controls over the canvas, including focus and the angle selector.
  const snapshot = () =>
    canvas.screenshot({
      style: "div:has(> label > select) { visibility: hidden }",
    });
  const doorAssets = [];
  let inspectingDoors = false;
  page.on("request", (request) => {
    if (inspectingDoors && /\.(glb|webp|png|ktx2)(\?|$)/i.test(request.url()))
      doorAssets.push(request.url());
  });
  for (const name of ["Falco R", "Hatchback", "Sedan EV", "SUV"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForFunction(() =>
      document.querySelector("#info")?.textContent.includes("byte"),
    );
    const original = await snapshot();
    await toggle.check();
    const preview = await snapshot();
    assert(!original.equals(preview), name + " preview unchanged");
    const door = (action, side) =>
      page
        .getByRole("button", { name: action + " cửa " + side, exact: true })
        .click();
    inspectingDoors = true;
    await door("Mở", "lái");
    const driver = await snapshot();
    assert(!driver.equals(preview), name + " driver door did not move");
    await door("Mở", "phụ");
    const both = await snapshot();
    assert(!both.equals(driver), name + " passenger door did not move");
    await door("Đóng", "lái");
    const passenger = await snapshot();
    assert(
      !passenger.equals(both) && !passenger.equals(preview),
      name + " coupled door transforms",
    );
    await door("Đóng", "phụ");
    assert(preview.equals(await snapshot()), name + " door did not close");
    if (name === "Sedan EV") {
      for (const side of ["sau trái", "sau phải"]) {
        await door("Mở", side);
        let previous = preview;
        for (const angle of ["30", "60", "68"]) {
          await page.getByLabel("Góc mở").selectOption(angle);
          const current = await snapshot();
          assert(
            !current.equals(previous) && !current.equals(preview),
            side + " " + angle,
          );
          previous = current;
        }
        await door("Đóng", side);
        assert(preview.equals(await snapshot()), side + " did not close");
      }
    }
    inspectingDoors = false;
    assert.deepEqual(doorAssets, [], name + " loaded extra door assets");
    await toggle.uncheck();
    assert(original.equals(await snapshot()), name + " did not restore");
  }
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 375);
  assert.deepEqual(errors, []);
  console.log(
    "Falco drive: keyboard, drift and recovery, camera, reset, re-entry, WebGL2, finishes and both doors on four cars passed.",
  );
} finally {
  await browser.close();
}
