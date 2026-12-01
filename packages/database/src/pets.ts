import { PETS_CONFIG, PetsSchema } from "@avoria/game-config";
import type { Prisma } from "@prisma/client";

export async function readPetsConfig(
  db: Pick<Prisma.TransactionClient, "configVersion">,
) {
  const row = await db.configVersion.findFirst({
    where: { domain: "pets", status: "PUBLISHED" },
    orderBy: { version: "desc" },
    select: { payload: true },
  });
  return row ? PetsSchema.parse(row.payload) : PETS_CONFIG;
}
