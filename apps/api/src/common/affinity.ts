import type { Prisma } from "@avoria/database";
import { AFFINITY_CONFIG, affinityKey, getGameDayStart } from "@avoria/game-config";

type Tx = Prisma.TransactionClient;

/** +thân từ ghé thăm/dùng dịch vụ NPC, chặn ở serviceDailyCap mỗi ngày game; trả số thân thực cộng. */
export async function gainServiceAffinity(db: Pick<Tx, "$executeRaw">, playerId: string, npcCode: string, now = new Date()) {
  const npc = affinityKey(npcCode);
  // Giữ ngày UTC của mốc đã lưu ở cột DATE và kiểm trần ngay trong lần ghi.
  const day = getGameDayStart(now).toISOString().slice(0, 10);
  return db.$executeRaw`
    INSERT INTO npc_affinity (player_id, npc_code, points, day, today_gain)
    VALUES (${playerId}, ${npc}, 1, ${day}::date, 1)
    ON CONFLICT (player_id, npc_code) DO UPDATE
    SET points = npc_affinity.points + 1,
        day = EXCLUDED.day,
        today_gain = CASE WHEN npc_affinity.day = EXCLUDED.day THEN npc_affinity.today_gain + 1 ELSE 1 END
    WHERE npc_affinity.day IS NULL OR npc_affinity.day < EXCLUDED.day
       OR (npc_affinity.day = EXCLUDED.day AND npc_affinity.today_gain < ${AFFINITY_CONFIG.serviceDailyCap})
  `;
}
