import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@avoria/database";
import {
  EnergyConfig,
  FoodConfig,
  FoodRefusal,
  hungerAfterFood,
  planFoodIntake,
} from "@avoria/game-config";
import { changeEnergy, getEffectiveEnergy, lockPlayer } from "./player-state";

type Tx = Prisma.TransactionClient;

const REFUSAL_MESSAGE: Record<FoodRefusal, string> = {
  DIGESTING: "Đang no bụng, đợi tiêu hóa xong rồi ăn tiếp",
  FOOD_CAP_REACHED: "Hôm nay đã ăn đủ, quay lại sau 00:00",
  ENERGY_FULL: "Thể lực và No bụng đã đầy, chưa cần ăn thêm",
};

/**
 * Cổng chung cho mọi nguồn ăn (nông sản sống, Tiệm tiện lợi, món nấu…): kiểm tiêu hóa, Thể lực đầy,
 * trần ngày; cộng Thể lực và ghi bộ đếm. Gọi trong transaction trước khi trừ đồ/Xu để bị từ chối thì không mất gì.
 */
export async function eatFood(
  tx: Tx,
  playerId: string,
  gain: number,
  cfg: { energy: EnergyConfig; food: FoodConfig },
  now = new Date(),
) {
  const player = await lockPlayer(tx, playerId);
  const plan = planFoodIntake(
    {
      energy: (await getEffectiveEnergy(tx, player, cfg.energy, now)).newEnergy,
      maxEnergy: player.maxEnergy,
      foodEnergyToday: player.foodEnergyToday,
      foodEnergyResetAt: player.foodEnergyResetAt,
      digestUntil: player.digestUntil,
      hungerRoom:
        player.level >= cfg.energy.needs.hunger.unlockLevel &&
        player.hunger < cfg.energy.needs.max,
    },
    gain,
    now,
    cfg.food,
  );
  if (!plan.ok) {
    throw new BadRequestException({
      message: REFUSAL_MESSAGE[plan.reason],
      code: plan.reason,
    });
  }
  const energy = await changeEnergy(
    tx,
    playerId,
    plan.recovered,
    cfg.energy,
    now,
  );
  await tx.player.update({
    where: { id: playerId },
    data: {
      foodEnergyToday: plan.foodEnergyToday,
      foodEnergyResetAt: plan.dayStart,
      digestUntil: plan.digestUntil,
      // No bụng tính theo cả món (kể cả phần Thể lực bị cắt vì đầy)
      hunger: hungerAfterFood(player.hunger, gain, player.level, cfg.energy.needs),
    },
  });
  return {
    energy,
    recovered: plan.recovered,
    foodEnergyToday: plan.foodEnergyToday,
    foodEnergyLeft: cfg.food.dailyCap - plan.foodEnergyToday,
    digestUntil: plan.digestUntil,
  };
}
