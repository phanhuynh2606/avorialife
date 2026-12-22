import { randomUUID } from "node:crypto";
import type { FarmPlot, Player, Prisma } from "@avoria/database";
import type { BatchFarmAction } from "@avoria/domain";
import {
  lockPlayerRow,
  type PetEnergySnapshot,
} from "../../../common/player-state";

export interface FarmStack {
  id: string;
  code: string;
  itemDefinitionId: string | null;
  quantity: number;
  slotIndex: number;
  shipperOrderId: string | null;
}

type BatchPlayer = Pick<
  Player,
  | "id"
  | "level"
  | "currentXp"
  | "energy"
  | "maxEnergy"
  | "reputation"
  | "inventoryCapacity"
  | "energyUpdatedAt"
  | "restUntil"
  | "hunger"
  | "mood"
  | "clean"
  | "needsDay"
  | "moodDropToday"
  | "moodGains"
  | "createdAt"
>;
type JsonDates<T, K extends keyof T> = Omit<T, K> & Record<K, string | null>;

export async function readFarmBatch(
  tx: Prisma.TransactionClient,
  playerId: string,
  action: BatchFarmAction,
  now: Date,
) {
  // Khóa người chơi trước khi lấy snapshot mới của túi, ô đất và thú cưng.
  await lockPlayerRow(tx, playerId);
  const [snapshot] = await tx.$queryRaw<
    (BatchPlayer & {
      homeId: string;
      houseLevel: number;
      plots: JsonDates<FarmPlot, "plantedAt" | "harvestDueAt" | "updatedAt">[];
      pets: JsonDates<PetEnergySnapshot, "fedSince" | "fedUntil">[];
      items: FarmStack[];
      guildLevel: number | null;
    })[]
  >`
    WITH locked_plots AS (
      SELECT f.* FROM farm_plots f JOIN homes h ON h.id = f.home_id
      WHERE h.player_id = ${playerId} ORDER BY f.plot_index FOR UPDATE OF f
    )
    SELECT p.id, p.level, p.current_xp AS "currentXp", p.energy, p.max_energy AS "maxEnergy",
           p.reputation, p.inventory_capacity AS "inventoryCapacity", p.energy_updated_at AS "energyUpdatedAt",
           p.rest_until AS "restUntil", p.hunger, p.mood, p.clean, p.needs_day AS "needsDay",
           p.mood_drop_today AS "moodDropToday", p.mood_gains AS "moodGains", p.created_at AS "createdAt",
           h.id AS "homeId", h.house_level AS "houseLevel",
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
             'id', f.id, 'homeId', f.home_id, 'plotIndex', f.plot_index, 'lastFamily', f.last_family, 'cropKey', f.crop_key,
             'plantedAt', f.planted_at AT TIME ZONE 'UTC', 'harvestDueAt', f.harvest_due_at AT TIME ZONE 'UTC',
             'hasBug', f.has_bug, 'hasWeed', f.has_weed, 'hasWater', f.has_water, 'status', f.status,
             'fertilized', f.fertilized, 'configVersion', f.config_version, 'weatherVersion', f.weather_version,
             'stolenCount', f.stolen_count, 'updatedAt', f.updated_at AT TIME ZONE 'UTC'
           )) FROM locked_plots f), '[]') AS plots,
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
             'species', pet.species, 'affection', pet.affection,
             'fedSince', pet.fed_since AT TIME ZONE 'UTC', 'fedUntil', pet.fed_until AT TIME ZONE 'UTC'
           )) FROM pets pet WHERE pet.owner_id = p.id AND (${action === "PLANT"} OR p.energy < p.max_energy)
             AND pet.fed_since <= ${now} AND pet.fed_until > p.energy_updated_at), '[]') AS pets,
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
             'id', i.id, 'quantity', i.quantity, 'slotIndex', i.slot_index, 'shipperOrderId', i.shipper_order_id,
             'code', d.code, 'itemDefinitionId', d.id
           ) ORDER BY i.slot_index) FROM inventory_items i JOIN item_definitions d ON d.id = i.item_definition_id
             WHERE ${action !== "CARE"} AND i.player_id = p.id AND i.storage_type = 'INVENTORY'), '[]') AS items,
           (SELECT g.level FROM guild_members m JOIN guilds g ON g.id = m.guild_id
             WHERE ${action === "HARVEST"} AND m.player_id = p.id) AS "guildLevel"
    FROM players p JOIN homes h ON h.player_id = p.id WHERE p.id = ${playerId}
  `;
  if (!snapshot) return null;
  const { homeId, houseLevel, plots, pets, items, guildLevel, ...player } =
    snapshot;
  return {
    player,
    items,
    guildLevel,
    home: { id: homeId, houseLevel },
    plots: plots.map((plot) => ({
      ...plot,
      plantedAt: plot.plantedAt ? new Date(plot.plantedAt) : null,
      harvestDueAt: plot.harvestDueAt ? new Date(plot.harvestDueAt) : null,
      updatedAt: new Date(plot.updatedAt!),
    })),
    pets: pets.map((pet) => ({
      ...pet,
      fedSince: pet.fedSince ? new Date(pet.fedSince) : null,
      fedUntil: pet.fedUntil ? new Date(pet.fedUntil) : null,
    })),
  };
}

interface HarvestedProduct {
  code: string;
  name: string;
  price: number;
  quantity: number;
}

export async function writeFarmInventory(
  tx: Prisma.TransactionClient,
  playerId: string,
  stacks: FarmStack[],
  products: HarvestedProduct[],
  maxStack: number,
) {
  if (!stacks.length) return;
  const definitions = products.map((product) => ({
    ...product,
    id: randomUUID(),
  }));
  await tx.$executeRaw`
    WITH products AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(definitions)}::jsonb)
        AS p(id text, code text, name text, price bigint, quantity integer)
    ), defs AS (
      INSERT INTO item_definitions (id, code, name, type, max_stack, sell_price_gold, updated_at)
      SELECT id, code, name, 'CROP'::"ItemType", ${maxStack}, price, now() FROM products ORDER BY code
      ON CONFLICT (code) DO UPDATE SET max_stack = EXCLUDED.max_stack,
        sell_price_gold = EXCLUDED.sell_price_gold, updated_at = EXCLUDED.updated_at
      RETURNING id, code
    ), collection AS (
      INSERT INTO collection_entries (player_id, item_code, count)
      SELECT ${playerId}, code, quantity FROM products
      ON CONFLICT (player_id, item_code) DO UPDATE SET count = collection_entries.count + EXCLUDED.count
    ), stacks AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(stacks)}::jsonb)
        AS d(id text, code text, "itemDefinitionId" text, quantity integer, "slotIndex" integer)
    ), depleted AS (
      DELETE FROM inventory_items i USING stacks s WHERE i.id = s.id AND i.player_id = ${playerId} AND s.quantity = 0
    )
    INSERT INTO inventory_items (id, player_id, item_definition_id, storage_type, slot_index, quantity, updated_at)
    SELECT s.id, ${playerId}, COALESCE(s."itemDefinitionId", defs.id), 'INVENTORY'::"StorageType", s."slotIndex", s.quantity, now()
    FROM stacks s LEFT JOIN defs USING (code) WHERE s.quantity > 0
    ON CONFLICT (id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = EXCLUDED.updated_at
    WHERE inventory_items.player_id = ${playerId}
  `;
}
