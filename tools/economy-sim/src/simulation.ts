import {
  DAY_MS,
  FISHING_CONFIG,
  HOUR_MS,
  JOBS_CONFIG,
  QuestEvents,
  SHIPPER_CLASS,
  SHIPPER_KIND,
  SHIPPER_MISSION,
  SHIPPER_MISSION_STREAK,
  SHIPPER_PRACTICE_PARK,
  SHIPPER_GEAR_POI,
  POIS,
  findCityRoute,
  routeLength,
  STARTING_STATE,
  applyWork,
  calculateLazyEnergyRecovery,
  calculateXpGain,
  generateOrder,
  getGameDayStart,
  getLevelMilestone,
  hashUnit,
  isHungry,
  orderGoods,
  pickShipperRoutes,
  rollCast,
  shipperDailyXpMilestone,
  shipperFarePct,
  shipperFareAndFee,
  shipperRatingTip,
  shipperMissionRoute,
  type Order,
  type CropConfig,
  type NeedsState,
} from "@avoria/game-config";

import { Barns } from "./barns";
import { CROPS, Farm } from "./farm";
import {
  ACTION_MS,
  BICYCLE,
  CONFIG,
  MINUTE_MS,
  PD16_BICYCLE_PRICE_XU,
  SECOND_MS,
  SHOWROOM_VEHICLES,
  SIM_DAYS,
  SIM_SEED,
  TARGET,
  type Profile,
} from "./scenario";
import { Provisions } from "./provisions";
import { Story } from "./story";

const practiceShop = POIS.find((poi) => poi.code === SHIPPER_GEAR_POI)!;
let practiceRouteMeters: number | undefined;

type Ledger = Record<string, number>;

export interface Options {
  seed?: string;
  pd16Bicycle?: boolean;
  showroom?: boolean;
  earlyGame?: boolean;
  targetLevel?: number;
  maxDays?: number;
}

interface VehiclePurchase {
  code: string;
  day: number;
  level: number;
  reserve: number;
  balance: number;
}

export interface Day {
  day: number;
  level: number;
  xp: number;
  balance: number;
  minEnergy: number;
  foodEnergy: number;
  cookedEnergy: number;
  shopEnergy: number;
  rawEnergy: number;
  jobsXu: number;
  helpXp: number;
  normalOrders: number;
  vipOrders: number;
  story: number;
}

const EPOCH = getGameDayStart(new Date("2026-01-01T12:00:00Z")).getTime();
const GUARD_TIERS = CONFIG.steal.dog.tiers;
const GUARD_SPECIES = Object.values(CONFIG.pets.species).find(
  (species) => species.canGuard,
);
const FISHING = FISHING_CONFIG;
function add(ledger: Ledger, key: string, amount: number) {
  if (amount) ledger[key] = (ledger[key] ?? 0) + amount;
}

export class Simulation {
  now = EPOCH;
  energy = STARTING_STATE.ENERGY;
  farmNeeds?: NeedsState;
  level = STARTING_STATE.LEVEL;
  balance = STARTING_STATE.GOLD;
  readonly story = new Story();
  readonly provisions: Provisions;
  private readonly barns = new Barns();
  private readonly farm: Farm;
  private readonly earned: Ledger = {};
  private readonly spent: Ledger = {};
  private readonly vehicles: VehiclePurchase[] = [];
  private readonly xpSources: Ledger = {};
  private totalXp = 0;
  private xp = 0n;
  readonly orders: Order[] = [];
  private readonly days: Day[] = [];
  private house = STARTING_STATE.HOUSE_LEVEL;
  private houseDue = 0;
  private dogTier = 0;
  private dogFedUntil = 0;
  private hasBicycle = false;
  private hasOutfit = false;
  private boardLevel = 0;
  private shifts = 0;
  private helpVisits = 0;
  private bait = 0;
  private castIndex = 0;
  private shipperTrips = 0;
  private shipperToday = 0;
  private readonly bikeRouteMeters = new Map<number, number>();
  private firstSessionAt = 0;
  private sessionAt = 0;
  private playedMs = 0;
  private idleMs = 0;
  private readonly milestones = new Map<
    number,
    {
      elapsedMs: number;
      playedMs: number;
      activeMs: number;
      balance: number;
      earned: Ledger;
      spent: Ledger;
      xp: Ledger;
    }
  >();
  private energyAnchor = new Date(EPOCH);
  day!: Day;
  private level20Day: number | null = null;
  private level20Balance: number | null = null;

  constructor(
    readonly profile: Profile,
    private readonly seed: string,
    private readonly bicyclePrice: number,
    private readonly showroom = true,
    readonly earlyGame = false,
    private readonly targetLevel = earlyGame ? 10 : undefined,
    private readonly maxDays = SIM_DAYS,
    private readonly farmLevel?: number,
  ) {
    this.provisions = new Provisions(farmLevel === undefined);
    this.farm = new Farm(
      seed,
      farmLevel === undefined
        ? undefined
        : getLevelMilestone(farmLevel).unlockedPlotCount,
    );
  }

  earn(source: string, xu: number) {
    this.balance += xu;
    add(this.earned, source, xu);
  }

  pay(source: string, xu: number, reserve = 0) {
    if (this.balance < xu + reserve) return false;
    this.balance -= xu;
    add(this.spent, source, xu);
    return true;
  }

  private recover() {
    const result = calculateLazyEnergyRecovery(
      this.energy,
      CONFIG.energy.DEFAULT_MAX_ENERGY,
      this.energyAnchor,
      new Date(this.now),
      this.farmNeeds &&
        isHungry(this.farmNeeds.hunger, this.level, CONFIG.energy.needs)
        ? {
            ...CONFIG.energy,
            NATURAL_RECOVER_MINUTES:
              CONFIG.energy.NATURAL_RECOVER_MINUTES *
              CONFIG.energy.needs.hunger.slowRecoverFactor,
          }
        : CONFIG.energy,
    );
    this.energy = result.newEnergy;
    this.energyAnchor = result.anchor;
  }

  useEnergy(amount: number) {
    if (this.energy < amount) return false;
    if (this.energy === CONFIG.energy.DEFAULT_MAX_ENERGY)
      this.energyAnchor = new Date(this.now);
    this.energy -= amount;
    if (this.farmNeeds)
      this.farmNeeds = applyWork(
        this.farmNeeds,
        amount,
        this.level,
        CONFIG.energy.needs,
        new Date(this.now),
      );
    this.day.minEnergy = Math.min(this.day.minEnergy, this.energy);
    return true;
  }

  gainXp(xp: number, source: string) {
    add(this.xpSources, source, xp);
    if (this.farmLevel !== undefined) return;
    this.totalXp += xp;
    const next = calculateXpGain(this.level, this.xp, xp);
    if (this.targetLevel !== undefined) {
      for (
        let level = this.level + 1;
        level <= Math.min(next.newLevel, this.targetLevel);
        level++
      ) {
        this.milestones.set(level, {
          elapsedMs: this.now - this.firstSessionAt,
          playedMs: this.playedMs + this.now - this.sessionAt,
          activeMs: this.playedMs + this.now - this.sessionAt - this.idleMs,
          balance: this.balance,
          earned: { ...this.earned },
          spent: { ...this.spent },
          xp: { ...this.xpSources },
        });
      }
    }
    this.level = next.newLevel;
    this.xp = next.newXp;
    if (this.level >= TARGET.level) this.level20Day ??= this.day.day;
  }

  private initDay(day: number) {
    this.day = {
      day,
      level: this.level,
      xp: 0,
      balance: 0,
      minEnergy: this.energy,
      foodEnergy: 0,
      cookedEnergy: 0,
      rawEnergy: 0,
      shopEnergy: 0,
      jobsXu: 0,
      helpXp: 0,
      normalOrders: 0,
      vipOrders: 0,
      story: 0,
    };
  }

  runFarmSession(
    level: number,
    start: number,
    hours: number,
    rainy: boolean,
    crop: CropConfig,
  ) {
    const end = start + hours * HOUR_MS;
    this.level = level;
    this.house =
      CONFIG.home.houseLevels.filter((tier) => tier.unlockLevel <= level).at(-1)
        ?.level ?? STARTING_STATE.HOUSE_LEVEL;
    this.energy = CONFIG.energy.DEFAULT_MAX_ENERGY;
    this.farmNeeds = {
      hunger: CONFIG.energy.needs.max,
      clean: CONFIG.energy.needs.max,
      mood: CONFIG.energy.needs.max,
      needsDay: null,
      moodDropToday: 0,
      moodGains: {},
    };
    this.energyAnchor = new Date(start);
    this.initDay(1);
    this.barns.prepare(level, new Date(start - (DAY_MS - hours * HOUR_MS)));
    const float =
      getLevelMilestone(level).unlockedPlotCount * crop.seedCostXu +
      Object.values(CONFIG.livestock).reduce(
        (sum, animal) =>
          sum +
          (animal?.tiers?.filter((tier) => tier.unlockLevel <= level).at(-1)
            ?.capacity ?? 0) *
            (animal?.animalCostXu ?? 0),
        STARTING_STATE.GOLD,
      );
    this.balance = float;
    for (this.now = start; this.now + ACTION_MS <= end; this.now += ACTION_MS) {
      this.recover();
      const closing = this.now + 2 * MINUTE_MS >= end;
      if (
        this.provisions.collectKitchen(this) ||
        (closing && this.provisions.sellFarm(this, true)) ||
        this.barns.tend(this, true) ||
        this.farm.harvestPlots(this, end - ACTION_MS) ||
        this.provisions.startCooking(this, end) ||
        (!closing && this.provisions.eat(this, 0)) ||
        (!closing && this.barns.restock(this.level)) ||
        this.farm.plantForSale(this, crop, rainy, end) ||
        this.provisions.sellFarm(this, false)
      )
        continue;
    }
    return {
      xu:
        this.balance -
        float +
        this.provisions.count(crop.code) * crop.seedCostXu,
      earned: this.earned,
      spent: this.spent,
      xp: Object.values(this.xpSources).reduce((sum, n) => sum + n, 0),
      minEnergy: this.day.minEnergy,
      crop: crop.name,
    };
  }

  run() {
    for (let day = 1; day <= this.maxDays; day++) {
      this.initDay(day);
      this.orders.length = 0;
      this.boardLevel = this.shifts = this.helpVisits = this.shipperToday = 0;
      this.provisions.startDay();
      this.farm.startDay();
      const login =
        CONFIG.retention.loginRewards[
          (day - 1) % CONFIG.retention.loginRewards.length
        ]!;
      this.earn("Điểm danh", login.xu);
      for (const item of login.items)
        this.provisions.stock(item.code, item.quantity);
      const bestSeed = CROPS.filter(
        (crop) => crop.unlockLevel <= this.level,
      ).sort((a, b) => b.unlockLevel - a.unlockLevel)[0];
      if (bestSeed && login.bestSeeds)
        this.provisions.stock(bestSeed.code, login.bestSeeds);
      for (const [index, session] of this.profile.sessions.entries()) {
        this.session(session, index);
        if (this.targetLevel !== undefined && this.level >= this.targetLevel)
          break;
      }
      if (this.day.day === this.level20Day) this.level20Balance = this.balance;
      this.days.push({
        ...this.day,
        level: this.level,
        xp: this.totalXp,
        balance: this.balance,
        story: this.story.completed,
      });
      if (this.targetLevel !== undefined && this.level >= this.targetLevel)
        break;
    }
    return {
      name: this.profile.name,
      days: this.days,
      earned: this.earned,
      spent: this.spent,
      vehicles: this.vehicles,
      balance: this.balance,
      xpSources: this.xpSources,
      level20Day: this.level20Day,
      level20Balance: this.level20Balance,
      milestones: this.milestones,
    };
  }

  private session(session: Profile["sessions"][number], sessionIndex: number) {
    const dayStart = EPOCH + (this.day.day - 1) * DAY_MS;
    this.now = dayStart + session.hour * HOUR_MS;
    this.sessionAt = this.now;
    this.firstSessionAt ||= this.now;
    const end = this.now + session.minutes * MINUTE_MS;
    const farmEnd =
      this.now + session.minutes * MINUTE_MS * this.profile.farmTimeShare;
    const nextVisit = this.profile.sessions[sessionIndex + 1]?.hour;
    const nextStart =
      dayStart +
      (nextVisit === undefined
        ? DAY_MS + this.profile.sessions[0]!.hour * HOUR_MS
        : nextVisit * HOUR_MS);
    let helps = 0;
    let jobs = 0;
    let casts = 0;
    let shipped = false;
    this.recover();
    while (this.now + ACTION_MS <= end) {
      this.recover();
      if (this.houseDue && this.houseDue <= this.now) {
        this.house++;
        this.houseDue = 0;
      }
      this.openBoard();
      this.claimStory();
      this.barns.tend(this);
      this.provisions.collectKitchen(this);
      this.provisions.sellSurplus(this);
      const workReserve = this.farm.workingCapital;
      if (
        this.fulfillOrder() ||
        this.simpleStoryStep() ||
        this.farm.harvestTree(this) ||
        this.farm.harvestPlots(this, farmEnd) ||
        this.provisions.startCooking(this) ||
        this.provisions.eat(this, workReserve) ||
        this.invest(workReserve) ||
        (this.earlyGame &&
          this.now < farmEnd &&
          this.farm.plant(this, farmEnd, nextStart))
      ) {
        this.now += ACTION_MS;
      } else if (helps < this.profile.helpsPerSession && this.help()) {
        helps++;
        this.now += ACTION_MS;
      } else if (
        (jobs < this.profile.jobShiftsPerSession ||
          this.story.remaining("job_done").length > 0) &&
        this.workShift(end)
      ) {
        jobs++;
      } else if (
        (this.earlyGame || this.story.remaining("ship_done").length > 0) &&
        !shipped &&
        this.deliverByBike(end, workReserve)
      ) {
        shipped = true;
      } else if (
        casts < this.profile.fishingCastsPerSession &&
        this.fish(end, session.hour)
      ) {
        casts++;
      } else {
        if (!(this.now < farmEnd && this.farm.plant(this, farmEnd, nextStart)))
          this.idleMs += ACTION_MS;
        this.now += ACTION_MS;
      }
    }
    this.idleMs += end - this.now;
    this.playedMs += session.minutes * MINUTE_MS;
  }

  private openBoard() {
    const cfg = CONFIG.orders;
    if (this.level < cfg.unlockLevel) return;
    const hasVip = this.level >= cfg.vip.unlockLevel;
    if (this.boardLevel && (!hasVip || this.boardLevel >= cfg.vip.unlockLevel))
      return;
    const goods = orderGoods(
      this.level,
      CONFIG.crops,
      CONFIG.livestock,
      CONFIG.cooking,
    );
    const batches = [
      { open: this.boardLevel === 0, vip: false, count: cfg.perDay },
      {
        open: hasVip && this.boardLevel < cfg.vip.unlockLevel,
        vip: true,
        count: cfg.vip.perDay,
      },
    ];
    for (const batch of batches) {
      if (!batch.open) continue;
      for (let slot = 0; slot < batch.count; slot++) {
        const order = generateOrder(
          `${this.seed}:${this.day.day}:${batch.vip}:${slot}`,
          this.level,
          batch.vip,
          batch.vip ? goods.vip : goods.normal,
          cfg,
        );
        if (order) this.orders.push(order);
      }
    }
    this.boardLevel = this.level;
  }

  private fulfillOrder() {
    const index = this.orders.findIndex((order) =>
      order.items.every(
        (item) => this.provisions.count(item.code) >= item.quantity,
      ),
    );
    if (index < 0) return false;
    const [order] = this.orders.splice(index, 1);
    for (const item of order!.items)
      this.provisions.stock(item.code, -item.quantity);
    const key = order!.vip ? "Đơn VIP" : "Đơn thường";
    this.earn(key, order!.rewardXu);
    this.gainXp(order!.xp, key);
    if (order!.vip) this.day.vipOrders++;
    else this.day.normalOrders++;
    this.story.record(
      QuestEvents.ORDER_DONE,
      1,
      order!.vip ? "VIP" : undefined,
    );
    return true;
  }

  private claimStory() {
    this.story.accept(this.level);
    const quest = this.story.claim(this.house, this.provisions.count);
    if (!quest) return;
    for (const item of quest.deliver)
      this.provisions.stock(item.itemCode, -item.quantity);
    this.earn("Cốt truyện", quest.rewardXu);
    this.gainXp(quest.rewardXp, "Cốt truyện");
    this.farm.grantTree(quest.tree, this.now);
  }

  private simpleStoryStep() {
    for (const event of ["journal_open", "seat_sit", "npc_talk"] as const) {
      const objective = this.story.remaining(event)[0];
      if (!objective) continue;
      this.story.record(event, 1, objective.filter);
      return true;
    }
    const npcHelp = this.story
      .remaining("farm_help")
      .find((objective) => objective.filter);
    if (npcHelp) {
      this.story.record("farm_help", 1, npcHelp.filter);
      return true;
    }
    return false;
  }

  private workShift(end: number) {
    const { cleanup, stall } = JOBS_CONFIG;
    const early = this.level < stall.unlockLevel;
    const duration =
      (early ? cleanup.timeLimitSec : stall.timeLimitSec) * SECOND_MS;
    if (
      this.level < JOBS_CONFIG.unlockLevel ||
      this.shifts >= JOBS_CONFIG.shiftsPerDay ||
      this.now + duration > end
    )
      return false;
    const payout = early
      ? cleanup.xu
      : this.profile.jobShiftsPerSession >= JOBS_CONFIG.shiftsPerDay
        ? stall.xuMax
        : Math.round(
            stall.xuMin +
              hashUnit(`${this.seed}:job:${this.day.day}:${this.shifts}`) *
                (stall.xuMax - stall.xuMin),
          );
    const xu = Math.min(payout, JOBS_CONFIG.dailyXuCap - this.day.jobsXu);
    if (!xu) return false;
    this.now += duration;
    this.shifts++;
    this.day.jobsXu += xu;
    this.earn("Làm thêm", xu);
    this.story.record("job_done", 1, early ? "cleanup" : "stall");
    return true;
  }

  private deliverByBike(end: number, reserve: number) {
    const cfg = CONFIG.shipper;
    const progression = (this.targetLevel ?? 0) > 10;
    if (
      !this.hasBicycle ||
      this.level < cfg.unlockLevel ||
      (progression && this.energy < cfg.energyPerOrder)
    )
      return false;
    const first = this.shipperTrips === 0;
    if (first && this.balance < cfg.registrationFeeXu + reserve) return false;
    const lastTrainingTrip = SHIPPER_MISSION_STREAK.count + 1;
    const mission = first
      ? SHIPPER_MISSION.M1
      : this.shipperTrips === 1
        ? SHIPPER_MISSION.M2
        : this.shipperTrips <= lastTrainingTrip
          ? SHIPPER_MISSION.M3
          : undefined;
    const missionRoute = mission && shipperMissionRoute(mission);
    const kind = missionRoute ? missionRoute.kind : SHIPPER_KIND.AGRI;
    const good = mission
      ? undefined
      : orderGoods(
          this.level,
          CONFIG.crops,
          CONFIG.livestock,
          CONFIG.cooking,
        ).normal.find(
          ({ code }) => this.provisions.count(code) >= cfg.goodsQuantity,
        );
    if (!mission && !good) return false;
    let meters = missionRoute
      ? missionRoute.meters
      : this.bikeRouteMeters.get(this.level);
    if (meters === undefined) {
      let draw = 0;
      const random = () =>
        hashUnit(`${this.seed}:bike:${this.level}:${draw++}`);
      meters =
        pickShipperRoutes(cfg, this.level, SHIPPER_CLASS.BIKE, 1, random).find(
          ({ kind }) => kind === SHIPPER_KIND.AGRI,
        )?.meters ?? 0;
      this.bikeRouteMeters.set(this.level, meters);
    }
    if (!meters) return false;
    // Ước tính 1 phút tiếp cận + 30 giây cho thao tác lấy và giao hàng.
    const practice = first
      ? 90 +
        (practiceRouteMeters ??= routeLength(
          findCityRoute(practiceShop.at, SHIPPER_PRACTICE_PARK, true),
        )) /
          BICYCLE.speed +
        cfg.arrivalHoldSeconds
      : 0;
    const duration = (90 + meters / BICYCLE.speed + practice) * SECOND_MS;
    if (this.now + duration > end) return false;
    if (first && !this.pay("Đăng ký Shipper", cfg.registrationFeeXu, reserve))
      return false;
    const rule = cfg.rules[kind];
    const training = mission === SHIPPER_MISSION.M3;
    const cap = mission
      ? Math.min(cfg.bikeOrders.maxFeeXu, cfg.missionRewards.training.xu)
      : cfg.bikeOrders.maxFeeXu;
    const fee = Math.min(
      cap,
      rule.baseXu + Math.round(meters * rule.xuPerMeter),
    );
    const bonusXu = first
      ? cfg.firstTrip.xu
      : mission === SHIPPER_MISSION.M2
        ? cfg.missionRewards.m2.xu
        : this.shipperTrips === lastTrainingTrip
          ? cfg.missionRewards.m3.xu
          : 0;
    const bonusXp = first
      ? cfg.firstTrip.xp
      : mission === SHIPPER_MISSION.M2
        ? cfg.missionRewards.m2.xp
        : 0;
    if (!mission) this.shipperToday++;
    const farePct = mission ? 1 : shipperFarePct(cfg, this.shipperToday);
    const milestoneXp = mission
      ? 0
      : (shipperDailyXpMilestone(cfg, this.shipperToday)?.xp ?? 0);
    const { fareXu, platformFeeXu } = shipperFareAndFee(
      fee,
      farePct,
      cfg.platformFeePct,
    );
    const trainingTip = mission
      ? shipperRatingTip(fee, farePct, SHIPPER_MISSION_STREAK.stars, cfg)
      : 0;
    this.earn("Shipper Đạp", fareXu - platformFeeXu + trainingTip + bonusXu);
    if (good) {
      this.provisions.stock(good.code, -cfg.goodsQuantity);
      this.earn("Hoàn giá hàng Shipper", good.sellXu * cfg.goodsQuantity);
    }
    this.shipperTrips++;
    this.now += duration;
    if (progression) this.useEnergy(cfg.energyPerOrder);
    this.gainXp(
      (training ? cfg.missionRewards.training.xp : cfg.normal.xp) +
        bonusXp +
        milestoneXp,
      "Shipper Đạp",
    );
    this.story.record("ship_done", 1, kind);
    return true;
  }

  private help() {
    if (
      this.level < CONFIG.social.unlockLevel ||
      this.helpVisits >= CONFIG.social.helpsPerDay
    )
      return false;
    if (!this.useEnergy(CONFIG.energy.CARE_PLOT_COST)) return false;
    this.helpVisits++;
    this.day.helpXp += CONFIG.social.helpXp;
    this.gainXp(CONFIG.social.helpXp, "Giúp vườn");
    return true;
  }

  private fish(end: number, hour: number) {
    if (this.level < FISHING.unlockLevel || this.energy < FISHING.energyCost)
      return false;
    const cast = rollCast(
      `${this.seed}:cast:${this.castIndex}`,
      hour,
      FISHING,
      this.level,
    );
    const duration = cast.biteMs + ACTION_MS;
    if (this.now + duration > end) return false;
    if (!this.bait) {
      if (!this.pay("Mồi câu", FISHING.bait.packPriceXu)) return false;
      this.bait = FISHING.bait.packSize;
    }
    this.castIndex++;
    this.bait--;
    this.useEnergy(FISHING.energyCost);
    this.now += duration;
    if (cast.fish) {
      const { code, xp } = cast.fish;
      this.provisions.stockFish(cast.fish);
      this.gainXp(xp, "Câu cá");
      this.story.record("fish_catch", 1, code);
    }
    return true;
  }

  houseReadyForKitchen() {
    return this.level >= CONFIG.cooking.unlockLevel;
  }

  get stoveCapacity() {
    const tier = this.house >= 3 ? 3 : this.house === 2 ? 2 : 1;
    return CONFIG.cooking.stovesByHouseTier[tier];
  }

  private invest(reserve: number) {
    if (this.farm.expand(this, reserve)) return true;
    const house = CONFIG.home.houseLevels.find(
      (tier) => tier.level === this.house + 1,
    );
    if (
      !this.houseDue &&
      house &&
      house.unlockLevel <= this.level &&
      this.pay("Nâng nhà", house.costXu, reserve)
    ) {
      this.houseDue = this.now + house.buildMinutes * MINUTE_MS;
      return true;
    }
    if (this.farm.buyTree(this, reserve)) return true;
    if (
      !this.hasBicycle &&
      this.level >= BICYCLE.unlockLevel &&
      this.pay("Xe đạp", this.bicyclePrice, this.bicyclePrice ? reserve : 0)
    ) {
      this.hasBicycle = true;
      return true;
    }
    const outfit = Object.values(CONFIG.characters.presets)
      .filter(
        (preset) =>
          preset.enabled &&
          preset.priceXu > 0 &&
          preset.unlockLevel <= this.level &&
          preset.basePreset === CONFIG.characters.defaultPreset,
      )
      .sort((a, b) => a.priceXu - b.priceXu)[0];
    if (
      !this.hasOutfit &&
      outfit &&
      this.story.canDoOnce("fashion_buy") &&
      this.pay("Trang phục/preset", outfit.priceXu, reserve)
    ) {
      this.hasOutfit = true;
      this.story.record("fashion_buy");
      return true;
    }
    const dogTier = GUARD_TIERS[this.dogTier];
    if (
      GUARD_SPECIES &&
      dogTier &&
      this.level >=
        (this.dogTier ? dogTier.unlockLevel : GUARD_SPECIES.unlockLevel) &&
      (this.dogTier === 0
        ? this.story.canDoOnce("dog_adopt")
        : this.profile.investInBarnTiers) &&
      this.pay(
        this.dogTier ? "Nâng cấp chó" : "Nhận nuôi chó",
        this.dogTier ? dogTier.upgradeXu : GUARD_SPECIES.priceXu,
        reserve,
      )
    ) {
      this.dogTier++;
      this.story.record("dog_adopt");
      return true;
    }
    if (
      GUARD_SPECIES &&
      this.dogTier &&
      this.now >= this.dogFedUntil &&
      this.pay("Thức ăn chó", GUARD_SPECIES.foodPriceXu, reserve)
    ) {
      this.dogFedUntil = this.now + CONFIG.pets.foodHours * HOUR_MS;
      this.story.record("dog_feed");
      return true;
    }
    if (this.barns.invest(this, reserve)) return true;
    const next = this.showroom
      ? SHOWROOM_VEHICLES[this.vehicles.length]
      : undefined;
    if (!next) return false;
    const [code, vehicle] = next;
    if (
      this.level < vehicle.unlockLevel ||
      !this.pay("Mua xe", vehicle.priceXu, reserve)
    )
      return false;
    this.vehicles.push({
      code,
      day: this.day.day,
      level: this.level,
      reserve,
      balance: this.balance,
    });
    return true;
  }
}

export function simulate(
  profile: Profile,
  {
    seed = SIM_SEED,
    pd16Bicycle = false,
    showroom = true,
    earlyGame = false,
    targetLevel,
    maxDays,
  }: Options = {},
) {
  const price = pd16Bicycle ? PD16_BICYCLE_PRICE_XU : BICYCLE.priceXu;
  return new Simulation(
    profile,
    `${seed}:${profile.name}`,
    price,
    showroom,
    earlyGame,
    targetLevel,
    maxDays,
  ).run();
}
