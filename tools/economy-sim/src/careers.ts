import { JOBS_CONFIG, shopIncome } from "@avoria/game-config";
import { CONFIG } from "./scenario";
import { simulateFarm, simulateShipperEconomy } from "./shipper-economy";

const rules = CONFIG.jobs.career;

// One fresh day per scenario, already trained, fixed rank and no failed orders.
export function serviceHour(pay: number, completed = rules.cups, prior = 0) {
  const shifts = Math.floor(
    (3600 + rules.breakSeconds) / (rules.shiftSeconds + rules.breakSeconds),
  );
  const points = shifts * completed;
  let cents = 0,
    xp = points * rules.cupXp;
  for (let n = prior + 1; n <= prior + points; n++) {
    cents +=
      pay * rules.careerRates.filter((rate) => rate.from <= n).at(-1)!.percent;
    xp += rules.careerBonuses.find((b) => b.count === n)?.xp ?? 0;
  }
  return { xu: Math.floor(cents / 100), xp, points, cost: 0 };
}

export function businessTable() {
  return rules.careerRanks
    .slice(rules.business.ownerRank - 1)
    .map(({ level, pay }) => {
      const W = serviceHour(pay).xu;
      const { gross, supplies, tax, salary, profit } = shopIncome(rules, W, W);
      const rent = rules.business.shopRent;
      let hiredWeek = -rent,
        selfWeek = -rent;
      let fractions = {};
      for (let day = 0; day < 7; day++) {
        const result = shopIncome(rules, W, W, fractions);
        fractions = result.fractions;
        hiredWeek += result.profit;
        selfWeek += result.profit + result.salary;
      }
      return {
        level,
        W,
        gross,
        supplies,
        tax,
        salary,
        profit,
        rent,
        hiredWeek,
        selfWeek,
      };
    });
}

export function careerTable() {
  return rules.careerRanks.flatMap(({ level, pay, points }, index) => {
    const delivery =
      level >= CONFIG.shipper.unlockLevel
        ? simulateShipperEconomy(level, 1, false)
        : null;
    const farm = delivery?.fullFarm ?? simulateFarm(level, 1, false);
    const wage = serviceHour(pay);
    const rank = { rank: index + 1, level, required: points };
    const sideJob =
      level >= JOBS_CONFIG.unlockLevel
        ? Math.min(
            JOBS_CONFIG.dailyXuCap,
            JOBS_CONFIG.shiftsPerDay * JOBS_CONFIG.cleanup.xu,
          )
        : 0;
    return [
      ...["Pha chế", "Bán hàng", "Phục vụ"].map((job) => ({
        ...rank,
        job,
        ...wage,
      })),
      ...(delivery
        ? [
            {
              ...rank,
              job: "Shipper",
              xu: delivery.run.xu,
              xp: delivery.run.xp,
              cost: delivery.run.cost,
              points: null,
            },
          ]
        : []),
      { ...rank, job: "Dọn rác", xu: sideJob, xp: 0, cost: 0, points: null },
      {
        ...rank,
        job: "Nông trại",
        xu: Math.round(farm.xu),
        xp: farm.xp,
        cost: Math.round(
          Object.values(farm.spent).reduce((sum, n) => sum + n, 0),
        ),
        points: null,
      },
    ];
  });
}
