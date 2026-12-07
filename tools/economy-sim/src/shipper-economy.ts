import {
  calculateLazyEnergyRecovery,
  dryHarvestDue,
  GAME_DAY_OFFSET_MS,
  getLevelMilestone,
  FUEL_CONFIG,
  harvestYield,
  HOUR_MS,
  hashUnit,
  pickShipperRoutes,
  rollPlotIssues,
  SHIPPER_CLASS,
  SHIPPER_KIND,
  shipperDemandAt,
  shipperFareAfterBonus,
  shipperFareAndFee,
  shipperFarePct,
  shipperRatingTip,
  WEATHER,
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
const format = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const fmt = (value: number) => format.format(value);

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
  while (at < start + hours * HOUR_MS) {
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
    bracket.xu += xu;
    bracket.ms += trip;
    trips++;
    at += trip;
  }
  const rates = brackets.map((bracket) =>
    bracket.ms ? (bracket.xu * HOUR_MS) / bracket.ms : null,
  );
  return {
    trips,
    xu: brackets.reduce((sum, bracket) => sum + bracket.xu, 0),
    rates,
    vehicle: vehicle.name,
  };
}

export function renderShipperEconomy() {
  const warnings: string[] = [];
  const rows = levels.flatMap((level) => {
    let roll = 0;
    const rank =
      level < cfg.advancedUnlockLevel ? SHIPPER_CLASS.BIKE : SHIPPER_CLASS.MOTO;
    const random = () =>
      hashUnit(`${SIM_SEED}:shipper-routes:${level}:${roll++}`);
    const routes = Array.from({ length: 8 }, () =>
      pickShipperRoutes(cfg, level, rank, 2, random),
    ).flat();
    return [4, 8].flatMap((hours) =>
      [false, true].map((rainy) => {
        const farm = cropDay(level, hours, rainy);
        const run = shipperDay(level, hours, rainy, routes);
        const label = `Cấp ${level}, ${hours} giờ, ${rainy ? "mưa" : "khô"}`;
        if (run.xu > farm.xu)
          warnings.push(
            `- ${label} · Shipper vượt trồng trọt ${fmt(run.xu - farm.xu)} Xu/ngày.`,
          );
        const [, secondRate, lateRate] = run.rates;
        if (lateRate != null && secondRate != null && lateRate >= secondRate)
          warnings.push(`- ${label} · Xu/giờ từ đơn 31 chưa giảm.`);
        return `| ${level} | ${hours} | ${rainy ? "Mưa" : "Khô"} | ${run.vehicle} | ${run.trips} | ${fmt(run.xu)} | ${fmt(farm.xu)} · ${farm.name} | ${run.rates.map((rate) => (rate === null ? "—" : fmt(rate))).join(" | ")} |`;
      }),
    );
  });
  return [
    "# SIM-003 v3 · Kinh tế Crab",
    "",
    "Chạy lại bằng `pnpm economy:sim --shipper`. Dùng mặc định repo. Mục 28.7 chưa có chỉ tiêu Xu/ngày riêng cho Crab.",
    "",
    "Cùng giờ bắt đầu 13:00 Việt Nam, giữ nguyên cấp và so sánh ca chuyên Shipper với ca chuyên trồng. Ca 4 giờ kết thúc lúc 17:00, ca 8 giờ kết thúc lúc 21:00. Kịch bản mưa liên tục kiểm tra thu nhập khi được hưởng hệ số thời tiết cả ca.",
    "",
    "Shipper lấy tuyến đủ cấp từ bộ sinh của game, đạp xe ở cấp 5 và 10, dùng xe máy đủ cấp ở cấp 18 và 30, giả định tất cả đơn thường đạt 5 sao. Thời gian gồm quãng đón giả định bằng nửa tuyến giao, hai thao tác 15 giây theo v3, chờ món và chờ lời mời. Lãi trừ phí app và xăng/điện theo tuyến giao, loại giá hàng hoàn lại và các khoản một lần. Thu nhập thực tế còn phụ thuộc mật độ đơn, đơn VIP, tình huống, đường vòng, pin/xăng và thao tác của người chơi.",
    "",
    "Trồng trọt dùng số ô đã mở đủ ở mỗi cấp, năng lượng đầy đầu phiên và hồi tự nhiên, hành động 15 giây, giá/xuất lượng/hạt giống và vấn đề ô từ config. Chọn cây đơn canh có lãi ròng cao nhất trong ca, bán ngay và trừ tiền giống. Đất để khô trong ca khô và được tưới tự động trong ca mưa. Mô hình chỉ tính trồng và thu hoạch.",
    "",
    "| Cấp | Giờ | Thời tiết | Xe | Đơn | Crab ròng Xu/ngày | Trồng trọt ròng Xu/ngày | Xu/giờ đơn 1–15 | Xu/giờ đơn 16–30 | Xu/giờ từ đơn 31 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "## Cảnh báo cân bằng",
    "",
    ...warnings,
    "",
  ].join("\n");
}
