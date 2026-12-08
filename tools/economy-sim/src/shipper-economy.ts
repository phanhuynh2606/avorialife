import {
  applyWork,
  calculateLazyEnergyRecovery,
  dryHarvestDue,
  GAME_DAY_OFFSET_MS,
  getLevelMilestone,
  FUEL_CONFIG,
  harvestYield,
  HOUR_MS,
  hashUnit,
  hungerAfterFood,
  isHungry,
  pickShipperRoutes,
  planFoodIntake,
  rollPlotIssues,
  SHIPPER_CLASS,
  SHIPPER_KIND,
  shipperDemandAt,
  shipperFareAfterBonus,
  shipperFareAndFee,
  shipperFarePct,
  shipperRatingTip,
  WEATHER,
  type NeedsState,
  type ShipperRoute,
} from "@avoria/game-config";
import { CROPS } from "./farm";
import {
  ACTION_MS,
  BICYCLE,
  CONFIG,
  MINUTE_MS,
  SECOND_MS,
  SIM_SEED,
} from "./scenario";

const start = Date.UTC(2026, 11, 7, 13) - GAME_DAY_OFFSET_MS;
const levels = [5, 10, 18, 30];
const cfg = CONFIG.shipper;
const MAX_SHIPPER_FARM_RATIO = 5;
const format = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const fmt = (value: number) => format.format(value);
const ratioFormat = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 2,
});

function cropDay(level: number, hours: number, rainy: boolean) {
  const { energy, care } = CONFIG;
  const plots = getLevelMilestone(level).unlockedPlotCount;
  const finish = start + hours * HOUR_MS;
  return CROPS.filter((crop) => crop.unlockLevel <= level).reduce(
    ({ xu, name }, crop) => {
      const planted = new Map<
        number,
        { due: number; issues: ReturnType<typeof rollPlotIssues> }
      >();
      let now = start;
      let anchor = new Date(start);
      let stamina = energy.DEFAULT_MAX_ENERGY;
      let balance = 0;
      while (now + ACTION_MS <= finish) {
        const recovered = calculateLazyEnergyRecovery(
          stamina,
          energy.DEFAULT_MAX_ENERGY,
          anchor,
          new Date(now),
          energy,
        );
        stamina = recovered.newEnergy;
        anchor = recovered.anchor;
        const ready = [...planted].find(([, row]) => row.due <= now);
        const open = Array.from({ length: plots }, (_, i) => i).find(
          (plot) => !planted.has(plot),
        );
        const due = rainy
          ? now + crop.growSeconds * SECOND_MS
          : +dryHarvestDue(new Date(now), crop.growSeconds, care);
        if (stamina === energy.DEFAULT_MAX_ENERGY) anchor = new Date(now);
        if (ready && stamina >= energy.HARVEST_COST) {
          stamina -= energy.HARVEST_COST;
          balance +=
            harvestYield(crop.harvestQuantity, ready[1].issues, care) *
            crop.sellXuPerUnit;
          planted.delete(ready[0]);
          now += ACTION_MS;
        } else if (
          open !== undefined &&
          due + ACTION_MS <= finish &&
          stamina >=
            energy.PLANT_SEED_COST + energy.HARVEST_COST * (planted.size + 1)
        ) {
          stamina -= energy.PLANT_SEED_COST;
          balance -= crop.seedCostXu;
          planted.set(open, {
            due,
            issues: rollPlotIssues(
              `${SIM_SEED}:shipper-farm:${open}`,
              new Date(now),
              crop.growSeconds,
              care,
            ),
          });
          now += ACTION_MS;
        } else {
          const nextCrop = Math.min(
            ...[...planted.values()]
              .filter((row) => row.due > now)
              .map((row) => row.due),
          );
          const recoveryAt =
            +anchor + energy.NATURAL_RECOVER_MINUTES * MINUTE_MS;
          now = Math.min(
            nextCrop,
            recoveryAt > now && stamina < energy.DEFAULT_MAX_ENERGY
              ? recoveryAt
              : Infinity,
          );
        }
      }
      return balance > xu ? { xu: balance, name: crop.name } : { xu, name };
    },
    { xu: 0, name: "" },
  );
}

function shipperDay(
  level: number,
  hours: number,
  rainy: boolean,
  routes: ShipperRoute[],
) {
  const rank =
    level < cfg.advancedUnlockLevel ? SHIPPER_CLASS.BIKE : SHIPPER_CLASS.MOTO;
  const vehicle =
    rank === SHIPPER_CLASS.BIKE
      ? BICYCLE
      : Object.values(CONFIG.vehicles)
          .filter(
            (item) => item.kind === "motorbike" && item.unlockLevel <= level,
          )
          .sort((a, b) => b.speed - a.speed)[0]!;
  const cap = rank === SHIPPER_CLASS.BIKE ? cfg.bikeOrders.maxFeeXu : Infinity;
  let nextRoll = 0;
  const random = () =>
    hashUnit(`${SIM_SEED}:shipper-orders:${level}:${nextRoll++}`);
  if (!routes.length) throw new Error(`Không có tuyến Crab cho cấp ${level}`);
  let at = start;
  const brackets = [
    { xu: 0, ms: 0 },
    { xu: 0, ms: 0 },
    { xu: 0, ms: 0 },
  ];
  let trips = 0;
  const { energy, food, shop, cooking } = CONFIG;
  const maxEnergy = energy.DEFAULT_MAX_ENERGY;
  let stamina = maxEnergy;
  let anchor = new Date(start);
  let needs: NeedsState = {
    hunger: energy.needs.max,
    clean: energy.needs.max,
    mood: energy.needs.max,
    needsDay: null,
    moodDropToday: 0,
    moodGains: {},
  };
  let foodState = {
    foodEnergyToday: 0,
    foodEnergyResetAt: null as Date | null,
    digestUntil: null as Date | null,
  };
  let shopMeals = 0;
  let foodXu = 0;
  let mealCost = 0;
  let firstFatigueMinutes: number | null = null;
  let previousTripAt = start;
  const shopMeal = Object.values(shop.meals).sort(
    (a, b) => a.priceXu / a.energy - b.priceXu / b.energy,
  )[0];
  const cookedMeal = Object.values(cooking.recipes)
    .filter((recipe) => recipe.unlockLevel <= level)
    .map((recipe) => ({ energy: recipe.energy, priceXu: recipe.sellXu }))
    .sort((a, b) => a.priceXu / a.energy - b.priceXu / b.energy)[0];
  const recoveryMinutes = () =>
    energy.NATURAL_RECOVER_MINUTES *
    (isHungry(needs.hunger, level, energy.needs)
      ? energy.needs.hunger.slowRecoverFactor
      : 1);
  function recover() {
    const state = calculateLazyEnergyRecovery(
      stamina,
      maxEnergy,
      anchor,
      new Date(at),
      {
        ...energy,
        NATURAL_RECOVER_MINUTES: recoveryMinutes(),
      },
    );
    stamina = state.newEnergy;
    anchor = state.anchor;
  }
  while (at < start + hours * HOUR_MS) {
    recover();
    if (stamina < cfg.energyPerOrder) {
      firstFatigueMinutes ??= (at - start) / MINUTE_MS;
      const fromShop = !!shopMeal && shopMeals < shop.mealsDailyLimit;
      const meal = fromShop ? shopMeal : cookedMeal;
      const plan =
        meal &&
        planFoodIntake(
          {
            ...foodState,
            energy: stamina,
            maxEnergy,
            hungerRoom: needs.hunger < energy.needs.max,
          },
          meal.energy,
          new Date(at),
          food,
        );
      if (meal && plan?.ok && at + ACTION_MS < start + hours * HOUR_MS) {
        stamina += plan.recovered;
        needs.hunger = hungerAfterFood(
          needs.hunger,
          meal.energy,
          level,
          energy.needs,
        );
        foodState = {
          foodEnergyToday: plan.foodEnergyToday,
          foodEnergyResetAt: plan.dayStart,
          digestUntil: plan.digestUntil,
        };
        foodXu += meal.priceXu;
        mealCost += meal.priceXu;
        if (fromShop) shopMeals++;
        at += ACTION_MS;
        continue;
      }
      const readyAt =
        +anchor +
        (cfg.energyPerOrder - stamina) * recoveryMinutes() * MINUTE_MS;
      at =
        meal &&
        plan &&
        !plan.ok &&
        plan.reason === "DIGESTING" &&
        foodState.digestUntil
          ? Math.min(readyAt, +foodState.digestUntil)
          : readyAt;
      continue;
    }
    const route = routes[Math.floor(random() * routes.length)]!;
    const rule = cfg.rules[route.kind];
    const demand = shipperDemandAt(
      cfg,
      new Date(at),
      rainy ? WEATHER.RAINY : WEATHER.SUNNY,
    );
    const wait = demand.peak ? cfg.peakOfferWaitSeconds : cfg.offerWaitSeconds;
    const trip =
      ((1.5 * route.meters) / vehicle.speed +
        wait +
        (route.kind === SHIPPER_KIND.FOOD ? cfg.prepSeconds : 0)) *
        SECOND_MS +
      2 * ACTION_MS;
    if (at + trip > start + hours * HOUR_MS) break;
    const raw = Math.min(
      cap,
      rule.baseXu + Math.round(route.meters * rule.xuPerMeter),
    );
    const farePct = shipperFarePct(cfg, trips + 1);
    const paid = shipperFareAndFee(
      shipperFareAfterBonus(raw, demand.multiplier, cap),
      farePct,
      cfg.platformFeePct,
    );
    const fuel =
      vehicle.energy === "none"
        ? 0
        : Math.round(route.meters / FUEL_CONFIG.metersPerXu[vehicle.energy]);
    const xu =
      paid.fareXu +
      shipperRatingTip(raw, farePct, 5, cfg) -
      paid.platformFeeXu -
      fuel;
    const bracket = brackets[trips < 15 ? 0 : trips < 30 ? 1 : 2]!;
    bracket.xu += xu - mealCost;
    mealCost = 0;
    trips++;
    at += trip;
    bracket.ms += at - previousTripAt;
    previousTripAt = at;
    recover();
    stamina -= cfg.energyPerOrder;
    needs = applyWork(
      needs,
      cfg.energyPerOrder,
      level,
      energy.needs,
      new Date(at),
    );
  }
  const rates = brackets.map((bracket) =>
    bracket.ms ? (bracket.xu * HOUR_MS) / bracket.ms : null,
  );
  return {
    trips,
    xu: brackets.reduce((sum, bracket) => sum + bracket.xu, 0) - mealCost,
    foodXu,
    firstFatigueMinutes,
    rates,
    vehicle: vehicle.name,
  };
}

function routesForLevel(level: number) {
  let roll = 0;
  const rank =
    level < cfg.advancedUnlockLevel ? SHIPPER_CLASS.BIKE : SHIPPER_CLASS.MOTO;
  const random = () =>
    hashUnit(`${SIM_SEED}:shipper-routes:${level}:${roll++}`);
  return Array.from({ length: 8 }, () =>
    pickShipperRoutes(cfg, level, rank, 2, random),
  ).flat();
}

export function simulateShipperEconomy(
  level: number,
  hours: number,
  rainy: boolean,
  routes = routesForLevel(level),
) {
  const farm = cropDay(level, hours, rainy);
  const run = shipperDay(level, hours, rainy, routes);
  return { farm, run, ratio: farm.xu > 0 ? run.xu / farm.xu : null };
}

export function renderShipperEconomy() {
  const warnings: string[] = [];
  const rows = levels.flatMap((level) => {
    const routes = routesForLevel(level);
    return [1, 2, 4, 8].flatMap((hours) =>
      [false, true].map((rainy) => {
        const { farm, run, ratio } = simulateShipperEconomy(
          level,
          hours,
          rainy,
          routes,
        );
        const label = `Cấp ${level}, ${hours} giờ, ${rainy ? "mưa" : "khô"}`;
        if (
          level === 30 &&
          hours === 8 &&
          rainy &&
          (ratio === null || ratio > MAX_SHIPPER_FARM_RATIO)
        )
          warnings.push(
            `- ${label} · Không đạt trần ${MAX_SHIPPER_FARM_RATIO}× trồng trọt.`,
          );
        const [, secondRate, lateRate] = run.rates;
        if (lateRate != null && secondRate != null && lateRate >= secondRate)
          warnings.push(`- ${label} · Xu/giờ từ đơn 31 chưa giảm.`);
        const scenario =
          hours <= 2
            ? "Thường"
            : level === 30 && hours === 8 && rainy
              ? "Cày tối đa"
              : "Đối chiếu";
        return `| ${scenario} | ${level} | ${hours} | ${rainy ? "Mưa" : "Khô"} | ${run.vehicle} | ${run.trips} | ${run.firstFatigueMinutes == null ? "—" : fmt(run.firstFatigueMinutes)} | ${fmt(run.foodXu)} | ${fmt(run.xu)} | ${fmt(farm.xu)} · ${farm.name} | ${ratio === null ? "—" : `${ratioFormat.format(ratio)}×`} | ${run.rates.map((rate) => (rate === null ? "—" : fmt(rate))).join(" | ")} |`;
      }),
    );
  });
  return [
    "# SIM-003 v3 · Kinh tế Crab",
    "",
    "Chạy lại bằng `pnpm run economy:sim --shipper`. Dùng mặc định repo.",
    "",
    "Mục tiêu PO so thu nhập ròng với trồng trọt cùng cấp, thời lượng và thời tiết. Ca thường 1–2 giờ hướng tới khoảng 2×, ca cấp 30, 8 giờ, mưa liên tục có trần 5×. Cước 15 đơn đầu giữ nguyên. Ca 1 giờ cấp 5 và các ca 1–2 giờ cấp 18, 30 vẫn vượt mục tiêu. Khi chỉ giảm cước sau đơn 15, riêng thu nhập từ 15 đơn đầu đã vượt 2× ở các ca này.",
    "",
    `Hai nghề bắt đầu 13:00 giờ Việt Nam. Theo cấu hình hiện tại, từ đơn 31 nhận ${fmt(100 * shipperFarePct(cfg, 31))}% cước (mốc cũ 20%). Kịch bản mưa liên tục kiểm tra thu nhập khi được hưởng hệ số thời tiết cả ca.`,
    "",
    "Mốc trước điều chỉnh ở cấp 30, 8 giờ, mưa là 37.137 Xu ròng cho Crab và 6.105 Xu từ trồng trọt (6,08×).",
    "",
    "Server dùng cấu hình Published. Môi trường đã có bản Published cần cập nhật bậc cước qua Admin để áp dụng mặc định mới.",
    "",
    "Shipper lấy tuyến đủ cấp từ bộ sinh của game, đạp xe ở cấp 5 và 10, dùng xe máy đủ cấp ở cấp 18 và 30, giả định tất cả đơn thường đạt 5 sao. Thời gian gồm quãng đón giả định bằng nửa tuyến giao, hai thao tác 15 giây theo v3, chờ món và chờ lời mời. Lãi trừ phí app và xăng/điện theo tuyến giao, loại giá hàng hoàn lại và các khoản một lần. Thu nhập thực tế còn phụ thuộc mật độ đơn, đơn VIP, tình huống, đường vòng, pin/xăng và thao tác của người chơi.",
    "",
    `Shipper bắt đầu đầy Thể lực và No bụng, tiêu ${cfg.energyPerOrder} Thể lực khi giao mỗi đơn và có hồi tự nhiên theo mức No bụng. Khi thiếu sức nhận đơn, mô hình chọn món có chi phí mỗi điểm thấp nhất ở Tiệm tiện lợi đến giới hạn mua trong ngày, rồi ăn món nấu sẵn đã chuẩn bị. Món nấu được tính theo giá Xu có thể bán, mỗi lần ăn mất 15 giây. Mô hình áp dụng thời gian tiêu hóa và trần hồi Thể lực từ ăn uống; khi chưa thể ăn thì chờ hồi tự nhiên. Chưa tính thời gian nấu hoặc đi mua món.`,
    "",
    "Trồng trọt dùng số ô đã mở đủ ở mỗi cấp, năng lượng đầy đầu phiên và hồi tự nhiên, hành động 15 giây, giá/xuất lượng/hạt giống và vấn đề ô từ config. Chọn cây đơn canh có lãi ròng cao nhất trong ca, bán ngay và trừ tiền giống. Đất để khô trong ca khô và được tưới tự động trong ca mưa. Mô hình chỉ tính trồng và thu hoạch.",
    "",
    "| Kịch bản | Cấp | Giờ | Thời tiết | Xe | Đơn | Phút trước khi mệt lần đầu | Tiền ăn (Xu) | Crab ròng sau tiền ăn (Xu/ngày) | Trồng trọt ròng (Xu/ngày) | Crab / Trồng trọt | Xu/giờ đơn 1–15 | Xu/giờ đơn 16–30 | Xu/giờ từ đơn 31 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "## Cảnh báo cân bằng",
    "",
    ...(warnings.length
      ? warnings
      : ["Không vượt trần ở kịch bản cày tối đa."]),
    "",
  ].join("\n");
}
