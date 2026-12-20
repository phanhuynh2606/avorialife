const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright");
const {
  HOME_CONFIG,
  WEATHER_CONFIG,
  POIS,
  zoneAt,
  JOBS_CONFIG,
} = require("@avoria/game-config");
const { checkpointZone } = require("../dist/checkpoint-map");
module.exports = async ({ db, connect, wait, E, sleep }) => {
  const browser = await chromium.launch(
    process.platform === "win32" ? { channel: "msedge" } : {},
  );
  const page = await browser.newPage({ serviceWorkers: "block" });
  const api = page.request;
  let token, socket;
  async function call(path, data) {
    const res = await api.fetch("http://127.0.0.1:14100/v1/" + path, {
      maxRedirects: 0,
      method: data ? "POST" : "GET",
      data,
      headers: {
        "Idempotency-Key": randomUUID(),
        ...(token && { Authorization: "Bearer " + token }),
      },
    });
    const body = await res.json();
    assert(
      res.ok() && body.success,
      path + " " + JSON.stringify(body.error ?? body.message),
    );
    return body.data;
  }
  try {
    // Keep rain from watering the corn before the care request.
    await db.configVersion.updateMany({
      where: { domain: "weather", status: "PUBLISHED" },
      data: {
        payload: {
          ...WEATHER_CONFIG,
          weights: { SUNNY: 100, RAINY: 0, CLOUDY: 0, HEATWAVE: 0 },
        },
      },
    });
    const name = "qa" + randomUUID().slice(0, 8);
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return url.hostname === "127.0.0.1" &&
        ["14100", "14102"].includes(url.port) &&
        !url.pathname.startsWith("/play")
        ? route.continue()
        : route.abort();
    });
    page.setDefaultTimeout(90000);
    await page.goto("http://127.0.0.1:14102/register", {
      waitUntil: "networkidle",
    });
    await page.locator("#displayName").fill(name);
    await page
      .locator('#name-check[data-tone="ok"]')
      .waitFor({ timeout: 10000 });
    await page.locator("#email").fill(name + "@example.test");
    await page.locator("#password").fill(randomUUID());
    await page.locator("button[type=submit]").click();
    const [saved] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/characters/me/look") &&
          r.request().method() === "PUT",
      ),
      page.getByRole("button", { name: "Bắt đầu", exact: true }).click(),
    ]);
    assert(saved.ok());
    const auth = await call("auth/refresh", {});
    token = auth.accessToken;
    assert(token);
    const { id: playerId } = await db.player.findFirstOrThrow({
      where: { displayName: name },
    });
    assert(
      (await db.character.findUniqueOrThrow({ where: { playerId } }))
        .appearanceSetAt,
    );
    const { id: homeId } = await db.home.findUniqueOrThrow({
      where: { playerId },
    });
    const claim = (questCode) => call("quests/claim", { questCode });
    const plant = (plotIndex, seedItemCode) =>
      call("farming/plant", { plotIndex, seedItemCode });
    async function harvest() {
      const where = { homeId_plotIndex: { homeId, plotIndex: 0 } };
      const plot = await db.farmPlot.findUniqueOrThrow({ where });
      const delta = plot.harvestDueAt.getTime() - Date.now() + 1000;
      await db.farmPlot.update({
        where,
        data: {
          plantedAt: new Date(plot.plantedAt - delta),
          harvestDueAt: new Date(plot.harvestDueAt - delta),
        },
      });
      await call("farming/harvest", { plotIndex: 0 });
    }
    await plant(0, "seed_wheat");
    await claim("tut_plant");
    await plant(1, "seed_wheat");
    await plant(2, "seed_wheat");
    await claim("tut_care");

    await harvest();
    await claim("tut_harvest");
    const wheat = await db.inventoryItem.findFirstOrThrow({
      where: { playerId, itemDefinition: { code: "crop_wheat" } },
    });
    await call("shop/sell", { inventoryItemId: wheat.id, quantity: 1 });
    await claim("tut_sell");
    await call("shop/buy", { offerId: "seed_carrot", quantity: 1 });
    await plant(0, "seed_carrot");
    await harvest();
    await call("inventory/eat", { itemCode: "crop_carrot" });
    await claim("tut_eat_city");
    const area = JOBS_CONFIG.cleanup.areas[0];
    const { x, y } = POIS.find((p) => p.code === area).at;
    await db.player.update({
      where: { id: playerId },
      data: { level: HOME_CONFIG.houseLevels[0].unlockLevel },
    });
    await db.wallet.update({ where: { playerId }, data: { gold: 10000n } });
    await call("shop/buy", { offerId: "seed_corn", quantity: 1 });
    await plant(0, "seed_corn");
    const where = { homeId_plotIndex: { homeId, plotIndex: 0 } };
    const corn = await db.farmPlot.findUniqueOrThrow({ where });
    await db.farmPlot.update({
      where,
      data: {
        plantedAt: new Date(corn.plantedAt - 360000),
        harvestDueAt: new Date(corn.harvestDueAt - 360000),
      },
    });
    await call("farming/care", { plotIndex: 0, action: "WATER" });
    await harvest();
    const product = await db.inventoryItem.findFirstOrThrow({
      where: { playerId, itemDefinition: { code: "crop_corn" } },
    });
    await call("shop/sell", { inventoryItemId: product.id, quantity: 1 });
    const plotIndex = await db.farmPlot.count({ where: { homeId } });
    await call("farming/expand", { plotIndex });
    assert.equal(await db.farmPlot.count({ where: { homeId } }), plotIndex + 1);
    const type = "CHICKEN";
    await call("livestock/build", { type });
    await call("livestock/animals/buy", { species: type });
    await call("livestock/feed/buy", { type, bags: 1 });
    await call("livestock/fill", { type });
    const upgrade = await call("home/house/upgrade", {});
    assert.equal(upgrade.building.toLevel, 2);
    await db.buildJob.updateMany({
      where: { playerId, target: "HOUSE" },
      data: { finishAt: new Date() },
    });
    assert.equal((await call("home/house")).level, 2);
    await db.characterLocationCheckpoint.create({
      data: {
        playerId,
        x,
        y,
        zoneId: checkpointZone(zoneAt({ x, y })),
        inCity: true,
      },
    });
    ({ socket } = await connect(token));
    const chat = await socket.timeout(5000).emitWithAck(E.CHAT_SEND, {
      message: "Xin chao",
      clientTimestamp: Date.now(),
    });
    assert(chat.ok, chat.code);
    const start = wait(socket, E.JOB_STATE);
    socket.emit(E.JOB_START, { job: "cleanup", area });
    assert((await start).session.points.length > 0);
    const quit = wait(socket, E.JOB_STATE);
    socket.emit(E.JOB_QUIT);
    assert.equal((await quit).finished.reason, "quit");
    socket.emit(E.ZONE_LEAVE);
    for (let i = 0; i < 50; i++) {
      if (
        !(
          await db.characterLocationCheckpoint.findUniqueOrThrow({
            where: { playerId },
          })
        ).inCity
      )
        break;
      await sleep(100);
    }
    assert.equal(
      (
        await db.characterLocationCheckpoint.findUniqueOrThrow({
          where: { playerId },
        })
      ).inCity,
      false,
    );
    assert(await call("farming/plots"));
    console.log(
      "PASS registration, character, tutorial, farm, sale, expansion, chicken, house, chat, job, return home",
    );
  } finally {
    socket?.close();
    await browser.close();
  }
};
