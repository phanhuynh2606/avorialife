import {
  HANOI_DISCOVERIES,
  HANOI_EXPLORER_STOPS,
  HANOI_EXPLORER_TITLE,
} from "@avoria/game-config";
import type { PrismaClient } from "@prisma/client";

const codes = HANOI_DISCOVERIES.map(({ code }) => code);

export function recordHanoiDiscovery(
  db: PrismaClient,
  playerId: string,
  code: string,
) {
  if (!codes.includes(code)) throw new Error("Địa danh không hợp lệ");
  return db.$transaction(async (tx) => {
    // Hai lượt cuối đến sát nhau phải thấy dấu của nhau trước khi đếm đủ bộ.
    await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
    const stamp = await tx.collectionEntry.createMany({
      data: [{ playerId, itemCode: code, count: 1 }],
      skipDuplicates: true,
    });
    if (!stamp.count) return null;
    if (!HANOI_EXPLORER_STOPS.includes(code)) return { code, completed: false };
    const count = await tx.collectionEntry.count({
      where: { playerId, itemCode: { in: HANOI_EXPLORER_STOPS } },
    });
    const completed = count === HANOI_EXPLORER_STOPS.length;
    if (completed) {
      await tx.playerTitle.createMany({
        data: [{ playerId, titleCode: HANOI_EXPLORER_TITLE.code }],
        skipDuplicates: true,
      });
    }
    return { code, completed };
  });
}
