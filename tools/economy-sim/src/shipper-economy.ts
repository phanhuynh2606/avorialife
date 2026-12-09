import {
  applyWork,
  calculateLazyEnergyRecovery,
  capShipperPayout,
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
  shipperDailyXpMilestone,
  shipperDailyXuCap,
  shipperFareAfterBonus,
  shipperFareAndFee,
  shipperFarePct,
  shipperRatingTip,
  WEATHER,
  type NeedsState,
  type ShipperRoute,
} from "@avoria/game-config";
import { CROPS } from "./farm";
import { renderProgression } from "./early-game";
import { Simulation } from "./simulation";
import {
  ACTION_MS,
  BICYCLE,
  CONFIG,
  MINUTE_MS,
  PROFILES,
  SECOND_MS,
  SIM_SEED,
} from "./scenario";

const start = Date.UTC(2026, 11, 7, 13) - GAME_DAY_OFFSET_MS;
const levels = [5, 10, 18, 30];
const cfg = CONFIG.shipper;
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
  let netXu = 0;
  let cappedNetXu = 0;
  let cappedEarnings = 0;
  const dailyXuCap = shipperDailyXuCap(cfg, level);
  let milestoneXp = 0;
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
    const tipXu = shipperRatingTip(raw, farePct, 5, cfg);
    const xu = paid.fareXu + tipXu - paid.platformFeeXu - fuel;
    const capped = capShipperPayout({ ...paid, tipXu, bonusXu: 0 }, dailyXuCap - cappedEarnings);
    const income = capped.fareXu + capped.tipXu + capped.bonusXu - capped.platformFeeXu;
    cappedEarnings += income;
    cappedNetXu += income - fuel - mealCost;
    netXu += xu - mealCost;
    mealCost = 0;
    trips++;
    milestoneXp += shipperDailyXpMilestone(cfg, trips)?.xp ?? 0;
    at += trip;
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
  return {
    trips,
    xu: netXu - mealCost,
    cappedXu: cappedNetXu - mealCost,
    dailyXuCap,
    milestoneXp,
    foodXu,
    firstFatigueMinutes,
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
  const fullFarm = CROPS.filter(
    (crop) => crop.unlockLevel <= level && !crop.season,
  )
    .map((crop) =>
      new Simulation(
        PROFILES[1]!,
        `${SIM_SEED}:full-farm`,
        0,
        false,
        false,
        undefined,
        undefined,
        level,
      ).runFarmSession(level, start, hours, rainy, crop),
    )
    .sort((a, b) => b.xu - a.xu)[0]!;
  const run = shipperDay(level, hours, rainy, routes);
  return {
    farm,
    fullFarm,
    run,
    ratio: fullFarm.xu > 0 ? run.xu / fullFarm.xu : null,
    cappedRatio: fullFarm.xu > 0 ? run.cappedXu / fullFarm.xu : null,
  };
}

export function renderShipperEconomy() {
  const scenarios = levels.flatMap((level) => {
    const routes = routesForLevel(level);
    return [1, 2, 8].flatMap((hours) =>
      [false, true].map((rainy) => ({
        level,
        hours,
        weather: rainy ? "Mưa" : "Khô",
        ...simulateShipperEconomy(level, hours, rainy, routes),
      })),
    );
  });
  const asRatio = (value: number | null) =>
    value === null ? "—" : `${ratioFormat.format(value)}×`;
  const farms = scenarios.map(({ level, hours, weather, farm, fullFarm }) => {
    const dishes = fullFarm.earned["Món nấu"] ?? 0;
    const livestock = Object.values(CONFIG.livestock).reduce(
      (total, animal) =>
        total + (animal ? (fullFarm.earned[animal.name] ?? 0) : 0),
      0,
    );
    const costs = Object.values(fullFarm.spent).reduce(
      (total, value) => total + value,
      0,
    );
    return `| ${level} | ${hours} | ${weather} | ${farm.name} · ${fmt(farm.xu)} | ${fullFarm.crop} | ${fmt(livestock)} | ${fmt(dishes)} | ${fmt(costs)} | ${fmt(fullFarm.xu)} |`;
  });
  const fares = scenarios.map(
    ({ level, hours, weather, fullFarm, run, ratio, cappedRatio }) =>
      `| ${level} | ${hours} | ${weather} | ${fmt(fullFarm.xu)} | ${fmt(run.dailyXuCap)} | ${fmt(run.xu)} · ${asRatio(ratio)} | ${fmt(run.cappedXu)} · ${asRatio(cappedRatio)} | ${run.trips} | ${run.milestoneXp} |`,
  );
  const ordinary = scenarios.flatMap(({ hours, ratio }) =>
    hours <= 2 && ratio !== null ? [ratio] : [],
  );
  const long = scenarios.flatMap(({ hours, ratio }) =>
    hours === 8 && ratio !== null ? [ratio] : [],
  );
  const longCapped = scenarios.flatMap(({ hours, cappedRatio }) =>
    hours === 8 && cappedRatio !== null ? [cappedRatio] : [],
  );
  return [
    "# SIM-003 · So sánh Crab và nông trại đầy đủ",
    "",
    `Với cước A+B trước trần, Xu ròng Crab bằng ${asRatio(Math.min(...ordinary))} đến ${asRatio(Math.max(...ordinary))} nông trại đầy đủ trong các ca 1–2 giờ. Tỉ lệ cao nhất trong các ca 8 giờ giảm từ ${asRatio(Math.max(...long))} xuống ${asRatio(Math.max(...longCapped))} khi áp trần.`,
    "",
    "## 1. Mốc nông trại",
    "",
    "- Hai bên bắt đầu lúc 13:00 giờ Việt Nam và cùng giả định ca khô hoặc mưa suốt phiên. Nông trại đã mở tối đa ô đất, bậc chuồng và bậc nhà đủ cấp. Ruộng và kho bán bắt đầu trống, chuồng đã đầy đàn và đổ đầy máng từ phiên trước. Chạy chu kỳ theo khoảng nghỉ 24 giờ trừ độ dài ca, áp dụng trần lứa tồn của từng loài. Gà và vịt chia một chuồng. Đàn hết vòng đời được thay, heo/cá lấy phần cắt để bán hoặc làm nguyên liệu.",
    "- Cột thô giữ kịch bản v3 và chọn cây đơn canh có lãi nhất, bán ngay khi thu, trừ hạt giống. Mốc đầy đủ thử các cây thường đã mở, chọn chính sách một cây chủ lực có kết quả ròng cao nhất trong vòng chơi. Bếp dùng nguyên liệu thu được, ưu tiên biên lãi trên thời gian lò và chỉ nấu món có lãi hơn bán nguyên liệu. Giữ một lượt nguyên liệu mỗi lò khi còn giờ chế biến. Cột bán món và bán vật nuôi là doanh thu gộp tiền thực thu. Nông sản bán riêng nằm trong Xu ròng.",
    "- Dùng cùng thanh Thể lực cho gieo, thu và đổ máng. Hồi tự nhiên và ăn theo cấu hình mô phỏng, gồm tiêu hóa, trần hồi và số suất Tiệm tiện lợi trong ngày. Ăn món tự nấu làm giảm tồn bán. Giả định 15 giây cho mỗi lượt mua giống hoặc bao thức ăn, trồng, thu, xử lý một chuồng, mua lại một con, đổ máng, bắt đầu/nhận món, ăn hoặc bán một chồng. Tiệm mua tối đa 99 hạt/lượt và chỉ bán hàng sở hữu, mỗi chồng theo giới hạn kho từ config. Dùng giá NPC, ngoài bảng đơn nông trại và giao dịch người chơi. Bỏ qua di chuyển giữa các điểm bán và dung lượng tổng của túi.",
    "- Xu ròng trừ giống đã gieo, cám và giống vật nuôi phân bổ theo số chu kỳ thu, và suất ăn đã mua. Chi gộp gồm cả giống mua còn dư, được hoàn hạch toán theo giá vốn trong cột ròng. Ngoài phép tính là vốn mở ô, xây chuồng, nâng nhà, cây ăn quả và thưởng một lần. Chu kỳ đang chạy và hàng chưa bán cuối ca nằm ngoài doanh thu.",
    "",
    "| Cấp | Giờ | Trời | Cây trồng thô · Xu ròng | Cây chủ lực | Bán vật nuôi (Xu) | Bán món (Xu) | Chi gộp (Xu) | Nông trại đầy đủ ròng (Xu) |",
    "| ---: | ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ...farms,
    "",
    "Mốc thô bán ngay khi thu, còn vòng đầy đủ tốn lượt bán và có thể dùng giờ, Thể lực hoặc nguyên liệu vào việc khác. Vì vậy số ròng của vòng đầy đủ có thể thấp hơn mốc thô ở một số ca.",
    "",
    "## 2. Crab với cước A+B",
    "",
    "Xu ròng Crab đã trừ phí, nhiên liệu và đồ ăn. Cước mặc định lấy từ game-config, gồm 100 Xu + 0,5 Xu/m cho ba loại đơn. Cước ngày nhận 100% cho 10 đơn đầu, 50% từ đơn 11 đến 30 và 10% từ đơn 31. Hạng Đạp có trần 60 Xu, hạng Máy và Ô tô tính cước theo quãng đường. Server thực dùng cấu hình Published.",
    "",
    "Giữ mô hình Crab v3: xe đạp hoặc xe máy đủ cấp, tuyến thường và 5 sao, quãng đón bằng nửa quãng giao, thời gian chờ món/lời mời và 30 giây thao tác mỗi đơn. Giữ giá gốc để tính boa và giới hạn đầu xe đạp theo luật hiện hành, sau đó áp dụng từng bậc cho đơn đó. Sau giới hạn suất mua dùng món đã nấu sẵn tính theo giá bán cơ hội. Thời gian mua/nấu đồ ăn, đường vòng, đơn VIP, thưởng một lần và hoàn giá hàng ngoài phép tính.",
    "",
    "Trần mặc định theo cấp là mốc Xu nông trại đầy đủ thấp hơn trong hai ca 8 giờ của mỗi cấp đại diện, làm tròn xuống. Máy chủ tính cước sau phí cộng boa, thưởng và bồi hoàn, ngoài giá trị hàng từ vườn. Nhiên liệu và suất ăn là chi phí ở ngoài thu nhập Crab. Bảng cho cùng tài xế chạy đến hết ca ở cả hai kịch bản, nên các chuyến sau khi chạm trần vẫn tiêu tốn nhiên liệu và Thể lực.",
    "",
    "| Cấp | Giờ | Trời | Nông trại đầy đủ (Xu) | Trần Xu | Crab trước trần · tỉ lệ | Crab sau trần · tỉ lệ | Số đơn | XP mốc |",
    "| ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...fares,
    "",
    "## 3. Thời gian lên cấp",
    "",
    "Bắt đầu từ nhân vật mới với vốn và vật phẩm mặc định. Thường chia 1 hoặc 2 giờ thành hai phiên lúc 08:00, 20:00. Cày chia 6 hoặc 8 giờ thành bốn phiên lúc 06:00, 10:00, 15:00, 20:00. Giờ thao tác đo thời gian vòng chơi có việc để làm, gồm cả ca việc, giao hàng và câu cá. Giờ trong phiên cộng thêm các khoảng chờ khi không còn thao tác. Những việc mô hình gộp vào mỗi vòng như tự bán hàng hoặc nhận sản phẩm không cộng thời gian riêng. Ngày lịch lấy chênh lệch timestamp giữa hai mốc, gồm cả offline và reset ngày. Mang trạng thái ruộng, đàn, bếp, nhiệm vụ và XP dư sang chặng kế. Số XP theo nguồn bao gồm phần dư ở lượt vượt mốc.",
    "",
    "Dùng bảng XP và thưởng gốc của config. Kịch bản tích XP dùng vòng đầu game, mở dần tài sản và nhiệm vụ cốt truyện, theo dõi cây chín/héo khi vắng mặt, giới hạn việc làm, đơn và thức ăn theo ngày. Làm thêm trả Xu và có thể mở mục tiêu nhiệm vụ, XP trực tiếp bằng 0 trong config. Crab giao tối đa một chuyến xe đạp mỗi phiên, bắt đầu với M1–M3 rồi giao hàng thường khi có nông sản và đủ Thể lực. XP khác là cây ăn quả, đơn nông trại, giúp vườn và câu cá. Mô hình giả định đất khô, nhiệm vụ thuận lợi, chưa mô phỏng hệ số Tâm trạng, nhiệm vụ ngày và thời gian đi lại ngoài các hoạt động đã có thời lượng. Đây là lịch chơi giả lập cố định, số thực tế phụ thuộc vào phân bổ thời gian, hiệu suất và số lần ghé lại.",
    "",
    "XP mốc được cộng vào nguồn Crab trong mô phỏng lên cấp. Lịch hiện tại có tối đa bốn phiên mỗi ngày nên nhận 0 XP mốc với cấu hình mặc định. Các ca chuyên giao hàng ở bảng 2 cho thấy XP mốc khi chạy đủ đơn trong ngày.",
    "",
    renderProgression(),
    "",
    "## Nội dung cập nhật Cẩm Nang 27",
    "",
    "Cước gốc đơn nông sản, đồ ăn và chở khách là 100 Xu + 0,5 Xu/m. Hạng Đạp có trần 60 Xu cước mỗi đơn, còn Hạng Máy và Ô tô nhận cước theo quãng đường. Mười đơn đầu trong ngày nhận 100% cước, đơn 11–30 nhận 50%, từ đơn 31 nhận 10%.",
    "",
    "Giao thành công 5, 10 và 20 đơn ngoài nhập môn trong cùng ngày để nhận thêm lần lượt 50, 100 và 200 XP. Mỗi mốc nhận một lần và dùng chung bộ đếm cước, làm mới lúc 00:00 giờ Việt Nam. XP nền là 35 với đơn thường và 70 với đơn VIP. Xem tiến độ trong Crab và nhận thông báo khi đạt mốc.",
    "",
    "Crab hiển thị Xu hôm nay và trần theo cấp. Khi chạm trần, các chuyến tiếp theo vẫn tính XP, sao, bậc nghề, BXH và Độ thân. Thu nhập Crab làm mới lúc 00:00 giờ Việt Nam.",
    "",
    "Với môi trường đã có cấu hình Shipper Published, phát hành các giá trị cước A+B qua Admin. Cước theo quãng đường của đơn đã nhận lấy từ báo giá đã lưu. Bậc cước trong ngày tính khi giao.",
    "",
    "## Chạy lại",
    "",
    "`pnpm run economy:sim --shipper` dựng game-config và economy-sim rồi ghi lại tài liệu này. `pnpm --filter ./tools/economy-sim test` chạy kiểm thử mô phỏng.",
    "",
    "Các tệp liên quan trong thay đổi này gồm `tools/economy-sim/src/{shipper-economy,simulation,farm,barns,livestock-lifecycle,provisions,early-game}.ts`, `tools/economy-sim/test/simulation.test.ts` và tài liệu hiện tại.",
    "",
  ].join("\n");
}
