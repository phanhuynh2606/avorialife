import {
  barnConfig,
  barnOf,
  dryHarvestDue,
  getLevelMilestone,
  isOld,
  isWithered,
  settleBarn,
  type AnimalState,
  type LivestockConfig,
} from "@avoria/game-config";

import { CROPS } from "./farm";
import { CONFIG, MINUTE_MS } from "./scenario";

const HOURS_PER_DAY = 24;
const OFFLINE_HOURS = 8;
const DAYS = 120;
const END = DAYS * HOURS_PER_DAY * 60 * MINUTE_MS;
const FISH = CONFIG.livestock.FISH!;
const CANDIDATE: LivestockConfig = {
  ...FISH,
  cycleMinutes: 120,
  feedPerCycle: 2,
  xpPerCycle: 90,
  meat: { wholeXu: 215, cut: { ...FISH.meat!.cut, quantity: 4 } },
};

export function livestockCycleCosts(
  animal: LivestockConfig,
  feed: NonNullable<LivestockConfig["feed"]>,
  cycles: number,
) {
  return {
    feedCost:
      (cycles * animal.feedPerCycle * feed.bagPriceXu) / feed.portionsPerBag,
    seedCost: (animal.animalCostXu * cycles) / (animal.lifespanCycles ?? 1),
  };
}

function profit(animal: LivestockConfig, offline: boolean, cut: boolean) {
  const current = { ...CONFIG.livestock, [animal.type]: animal };
  const cfgs = { version: 1, current, byVersion: () => current };
  const owner = barnConfig(current, barnOf(animal))!;
  const feed = owner.feed;
  const cycleMs = animal.cycleMinutes * MINUTE_MS;
  const visitMs = offline ? OFFLINE_HOURS * 60 * MINUTE_MS : cycleMs;
  const fresh = (): AnimalState => ({
    id: animal.type,
    species: animal.type,
    pendingCycles: 0,
    cyclesDone: 0,
    cycleStartedAt: null,
    configVersion: null,
  });
  const trough = 2 * animal.feedPerCycle;
  let state = settleBarn(cfgs, trough, [fresh()], new Date(0));
  let cycles = 0;
  let exits = 0;

  for (let now = visitMs; now <= END; now += visitMs) {
    state = settleBarn(cfgs, state.feedPortions, state.animals, new Date(now));
    const [active] = state.animals;
    cycles += active!.pendingCycles;
    if (isOld(animal, active!) || (animal.meat && active!.pendingCycles > 0)) {
      exits++;
      state.animals[0] = fresh();
    } else {
      active!.pendingCycles = 0;
    }
    state = settleBarn(cfgs, trough, state.animals, new Date(now));
  }

  const product = animal.product;
  const meat = animal.meat;
  const old = animal.oldMeat;
  const salePerExit = meat
    ? cut
      ? meat.cut.quantity * meat.cut.sellXu
      : meat.wholeXu
    : old
      ? old.quantity * old.sellXu
      : 0;
  const revenue =
    cycles * (product ? product.quantity * product.sellXu : 0) +
    exits * salePerExit;
  // Tính vốn giống và cám theo số lứa hoàn tất để giá trị đàn còn nuôi không làm lệch kỳ cuối.
  const { feedCost, seedCost } = livestockCycleCosts(animal, feed, cycles);
  return {
    daily: (revenue - feedCost - seedCost) / DAYS,
    xp: (cycles * animal.xpPerCycle) / DAYS,
  };
}

function bestCrop(level: number, offline: boolean) {
  return CROPS.filter((crop) => crop.unlockLevel <= level && !crop.season)
    .map((crop) => {
      const due = dryHarvestDue(new Date(0), crop.growSeconds, CONFIG.care);
      const visit = OFFLINE_HOURS * 60 * MINUTE_MS;
      const interval = offline
        ? Math.ceil(due.getTime() / visit) * visit
        : due.getTime();
      const gain = isWithered(due, new Date(interval), CONFIG.care)
        ? -crop.seedCostXu
        : crop.harvestQuantity * crop.sellXuPerUnit - crop.seedCostXu;
      return {
        name: crop.name,
        daily: (gain * HOURS_PER_DAY * 60 * MINUTE_MS) / interval,
      };
    })
    .sort((a, b) => b.daily - a.daily)[0]!;
}

const fmt = (v: number) =>
  v.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const perHour = (daily: number) => fmt(daily / HOURS_PER_DAY);

export function renderLivestockLifecycle() {
  const rows: string[] = [];
  const crops: string[] = [];
  for (const animal of [
    ...Object.values(CONFIG.livestock).filter((a) => a !== undefined),
    CANDIDATE,
  ]) {
    const label = animal === CANDIDATE ? "Cá Đồng (đề xuất)" : animal.name;
    const tier = barnConfig(CONFIG.livestock, barnOf(animal))!
      .tiers.filter((t) => t.unlockLevel <= animal.unlockLevel)
      .at(-1)!;
    for (const cut of animal.kind === "MEAT" ? [false, true] : [false]) {
      const active = profit(animal, false, cut);
      const idle = profit(animal, true, cut);
      const mode =
        animal.kind === "MEAT"
          ? cut
            ? "Lấy thịt/cá"
            : "Bán nguyên"
          : "Sản phẩm + thịt già";
      rows.push(
        `| ${label} | ${animal.unlockLevel} | ${tier.capacity} | ${mode} | ${perHour(active.daily)} | ${fmt(active.daily)} | ${perHour(idle.daily)} | ${fmt(idle.daily)} | ${fmt(active.daily * tier.capacity)} | ${fmt(idle.daily * tier.capacity)} | ${fmt(active.xp)} / ${fmt(idle.xp)} |`,
      );
    }
  }
  for (const lv of new Set(
    Object.values(CONFIG.livestock).flatMap((a) => (a ? [a.unlockLevel] : [])),
  )) {
    const active = bestCrop(lv, false);
    const idle = bestCrop(lv, true);
    const plots = getLevelMilestone(lv).unlockedPlotCount;
    crops.push(
      `| ${lv} | ${plots} | ${active.name} | ${perHour(active.daily)} | ${fmt(active.daily)} | ${fmt(active.daily * plots)} | ${idle.name} | ${perHour(idle.daily)} | ${fmt(idle.daily)} | ${fmt(idle.daily * plots)} |`,
    );
  }

  return `# Mô phỏng kinh tế vòng đời vật nuôi

## Giả định

- Mô phỏng ${DAYS} ngày theo config mặc định trong repo. Chủ động thu và bổ sung thức ăn ngay khi lứa xong, 24 giờ/ngày để đo trần lý thuyết. Kịch bản offline kiểm tra sau mỗi ${OFFLINE_HOURS} giờ, tức ba lần thu và đổ máng mỗi ngày.
- Dùng \`settleBarn\` để tính thời gian, cám và số lứa chờ. Thay ngay con đã già hoặc mẻ đã thu. Mỗi slot được cấp đủ cám tại mỗi lần kiểm tra. Gà và vịt dùng chung chuồng nên không cộng hai hàng như hai chuồng độc lập.
- Lãi tính sau vốn giống phân bổ theo số lứa và chi phí cám theo phần từ giá bao. Sản phẩm và thịt tính theo giá bán NPC. Chưa tính vốn xây/nâng chuồng, chênh lệch giá Chợ Trời, món nấu, phí thao tác và giới hạn thể lực. XP là số gốc trước bonus tâm trạng.
- Bảng trồng trọt chọn cây thường có lãi/ô cao nhất tại mỗi cấp và nhịp chơi, dùng hạn chín khi không tưới, quy tắc héo, sản lượng đủ và giá hạt. Cây theo mùa, sâu/cỏ, tưới, phân bón và thể lực nằm ngoài phép so sánh này.

Tái tạo bảng từ gốc repo bằng \`pnpm --filter @avoria/game-config --filter @avoria/economy-sim build\` rồi \`node tools/economy-sim/dist/cli.js --livestock\`.

## Chăn nuôi

Các cột theo slot tính cho một con hoặc một mẻ. Hai cột chuồng lấy bậc cao nhất mở được tại cấp của loài và giả sử chuồng đầy.

| Loài | Lv | Slot | Cách thu | Chủ động Xu/h | Chủ động Xu/ngày | Offline Xu/h | Offline Xu/ngày | Chủ động Xu/ngày/chuồng | Offline Xu/ngày/chuồng | XP/ngày/slot chủ động / offline |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${rows.join("\n")}

## Trồng trọt cùng cấp

| Lv | Ô đã mở tối đa | Cây chủ động | Xu/h/ô | Xu/ngày/ô | Xu/ngày cả vườn | Cây offline 8 giờ | Xu/h/ô | Xu/ngày/ô | Xu/ngày cả vườn |
| ---: | ---: | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
${crops.join("\n")}

## Đề xuất ao cá Lv17

Giữ \`${CANDIDATE.cycleMinutes}\` phút, \`${CANDIDATE.feedPerCycle}\` phần thính/mẻ và giá giống ${FISH.animalCostXu} Xu. Đề xuất \`wholeXu = ${CANDIDATE.meat!.wholeXu}\`, \`cut.quantity = ${CANDIDATE.meat!.cut.quantity}\` Cá Tươi × ${CANDIDATE.meat!.cut.sellXu} Xu/con và \`xpPerCycle = ${CANDIDATE.xpPerCycle}\`. Đây là số để PO duyệt; config gameplay vẫn dùng số tạm hiện tại.

Ở Lv17, so cùng một slot, cá đề xuất hơn heo 7,8% khi bán nguyên và 10,5% khi bán phần cắt cho NPC trong kịch bản chủ động. Mỗi mẻ cá mất 2 giờ nên ít lượt thay giống hơn heo. Ao bậc 1 có bốn slot, cho tổng lãi thấp hơn chuồng heo bậc 2 sáu slot trong cả hai kịch bản. Khi ao lên bậc 2 ở Lv18, số slot ngang nhau và ao offline đạt ${fmt(profit(CANDIDATE, true, false).daily * 6)} Xu/ngày bán nguyên hoặc ${fmt(profit(CANDIDATE, true, true).daily * 6)} Xu/ngày theo giá cá tươi NPC. Đây là mốc cần theo dõi nếu thường xuyên thu mỗi 8 giờ. Lãi/slot offline cao hơn heo do hai loài đều chỉ giữ được một mẻ nhưng cá có lãi/mẻ lớn hơn. XP chủ động khoảng 45 XP/giờ/slot, so với 46,67 của heo.

Ở Lv17, lãi cá offline trên một slot là 345–420 Xu/ngày, quanh mức 360 Xu/ngày của một ô Nha Đam. Ao đầy bốn slot đem về 1.380–1.680 Xu/ngày, còn chuồng heo sáu slot đem về 1.440–1.710 Xu/ngày. Các mức trong bảng là năng suất theo nhịp thu mô phỏng. Sức chứa ao, thể lực và công thao tác ảnh hưởng tổng Xu thực thu.

## Migration và chuyển tiếp

- \`20261205140000_livestock_lifecycle\` thêm \`animals.cycles_done\` với mặc định 0 và bảng biên nhận làm thịt. Config Published mới giữ lịch sử và các chỉnh sửa của Admin ngoài các trường thuộc đợt thay đổi. Bếp bổ sung bốn công thức còn thiếu.
- Cá cũ giữ version và thời lượng của lứa đã bắt đầu. Lần nhận sau chuyển đổi trả số Cá Tươi và XP theo version cũ, kể cả khi chọn bán nguyên. Cá cũ vẫn trong ao và chỉ bắt đầu mẻ mới sau khi trả sản phẩm tồn. Các đơn hàng đã sinh vẫn dùng cùng mã Cá Tươi.
- Để triển khai, dừng writer livestock và config, áp dụng migration, khởi động binary mới và làm mới cache Redis Published của \`livestock\` và \`cooking\` trước khi nhận lệnh người chơi. Migration thêm cột có default hằng, khóa bảng trong lúc DDL và chỉ cập nhật version cho cá cũ thiếu version đang có lứa hoặc sản phẩm tồn.
- Nếu cần phục hồi, giữ cột, biên nhận và version lịch sử. Sau khi API mới đã xử lý cá hoặc vật nuôi già, dùng bản sửa tiến để giữ tính toàn vẹn của trạng thái. Việc rollback config đổi loại vật nuôi cần kế hoạch chuyển dữ liệu riêng.
`;
}
