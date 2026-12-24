import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaClient } from "@avoria/database";
import {
  AccountIdentitySchema,
  AccountOverviewSchema,
} from "@avoria/contracts";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  getRequiredXpForLevel,
  parseStoredConfigPayload,
  SHIPPER_TIER_STYLES,
} from "@avoria/game-config";
import {
  effectiveEnergyFromSnapshot,
  type PlayerEnergySnapshot,
} from "../../common/player-state";
import type { JwtPayload } from "../auth/strategies/jwt.strategy";

interface AccountRow extends PlayerEnergySnapshot {
  email: string;
  level: number;
  titleCode: string | null;
  publishedTitle: string | null;
  energyConfig: unknown;
  petsConfig: unknown;
  vehiclesConfig: unknown;
  vehicles: { kind: string; fuelM: number }[];
  pets: {
    id: string;
    name: string;
    species: string;
    fedSince: string | null;
    fedUntil: string | null;
    affection: number;
  }[];
}

@Injectable()
export class AccountService {
  constructor(private readonly prisma: PrismaClient) {}

  public async identity(user: JwtPayload) {
    const [row] = await this.prisma.$queryRaw<unknown[]>`
      SELECT p.display_name AS "displayName", c.outfit->>'body' AS body
      FROM players p
      LEFT JOIN characters c ON c.player_id = p.id
      WHERE p.id = ${user.playerId} AND p.account_id = ${user.sub}
    `;
    if (!row) throw new NotFoundException("Không tìm thấy người chơi");
    return AccountIdentitySchema.parse(row);
  }

  public async overview(user: JwtPayload, now = new Date()) {
    // Mỗi danh sách được gom riêng để số đếm không bị nhân lên khi người chơi có nhiều tài sản.
    const [row] = await this.prisma.$queryRaw<AccountRow[]>`
      SELECT p.display_name AS "displayName", p.username, c.outfit->>'body' AS body, a.email,
             p.level, p.current_xp::text AS "currentXp", p.energy,
             p.max_energy AS "maxEnergy", p.energy_updated_at AS "energyUpdatedAt",
             p.rest_until AS "restUntil", p.hunger, w.gold::text, w.gems,
             h.house_level AS "houseLevel", p.active_title AS "titleCode",
             p.active_vehicle AS "activeVehicle", spouse.display_name AS spouse,
             CASE WHEN g.id IS NOT NULL THEN jsonb_build_object('name', g.name, 'role', gm.role) END AS guild,
             (SELECT count(*)::int FROM farm_plots fp WHERE fp.home_id = h.id) AS plots,
             (SELECT count(*)::int FROM friendships f
                WHERE f.state = 'ACCEPTED' AND (f.player_a = p.id OR f.player_b = p.id)) AS friends,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', v.kind, 'fuelM', v.fuel_m) ORDER BY v.kind)
               FROM player_vehicles v WHERE v.player_id = p.id), '[]') AS vehicles,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('id', pet.id, 'name', pet.name, 'species', pet.species,
               'fedSince', pet.fed_since AT TIME ZONE 'UTC', 'fedUntil', pet.fed_until AT TIME ZONE 'UTC',
               'affection', pet.affection)
               ORDER BY pet.created_at, pet.id) FROM pets pet WHERE pet.owner_id = p.id), '[]') AS pets,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('type', b.type, 'count',
               (SELECT count(*)::int FROM animals an WHERE an.barn_id = b.id)) ORDER BY b.type)
               FROM barns b WHERE b.home_id = h.id), '[]') AS barns,
             (SELECT title->>'name' FROM config_versions cv
               CROSS JOIN LATERAL jsonb_array_elements(cv.payload->'titles') AS titles(title)
               WHERE cv.domain = 'retention' AND cv.status = 'PUBLISHED'
                 AND title->>'code' = p.active_title LIMIT 1) AS "publishedTitle",
             (SELECT payload FROM config_versions WHERE domain = 'energy' AND status = 'PUBLISHED' LIMIT 1) AS "energyConfig",
             (SELECT payload FROM config_versions WHERE domain = 'pets' AND status = 'PUBLISHED' LIMIT 1) AS "petsConfig",
             (SELECT payload FROM config_versions WHERE domain = 'vehicles' AND status = 'PUBLISHED' LIMIT 1) AS "vehiclesConfig"
      FROM players p
      JOIN accounts a ON a.id = p.account_id
      LEFT JOIN characters c ON c.player_id = p.id
      LEFT JOIN wallets w ON w.player_id = p.id
      LEFT JOIN homes h ON h.player_id = p.id
      LEFT JOIN guild_members gm ON gm.player_id = p.id
      LEFT JOIN guilds g ON g.id = gm.guild_id
      LEFT JOIN players spouse ON spouse.id = p.spouse_id
      WHERE p.id = ${user.playerId} AND a.id = ${user.sub}
    `;
    if (!row) throw new NotFoundException("Không tìm thấy người chơi");
    const at = row.email.lastIndexOf("@");
    const local = row.email.slice(0, at);
    const maskedEmail = `${local.length > 1 ? local[0] : ""}•••${local.length > 2 ? local.at(-1) : ""}${row.email.slice(at)}`;
    const energyConfig =
      row.energyConfig == null
        ? DEFAULT_GAMEPLAY_CONFIG.energy
        : parseStoredConfigPayload("energy", row.energyConfig);
    const activePets = row.pets.flatMap((pet) => {
      if (!pet.fedSince || !pet.fedUntil) return [];
      const fedSince = new Date(pet.fedSince);
      const fedUntil = new Date(pet.fedUntil);
      return fedSince < now && fedUntil > row.energyUpdatedAt
        ? [{ ...pet, fedSince, fedUntil }]
        : [];
    });
    const petsConfig = activePets.length
      ? row.petsConfig == null
        ? DEFAULT_GAMEPLAY_CONFIG.pets
        : parseStoredConfigPayload("pets", row.petsConfig)
      : null;
    const vehiclesConfig =
      row.vehiclesConfig == null
        ? DEFAULT_GAMEPLAY_CONFIG.vehicles
        : parseStoredConfigPayload("vehicles", row.vehiclesConfig);
    const vehicles = row.vehicles.map(({ kind, fuelM }) => {
      const def = Object.hasOwn(vehiclesConfig, kind)
        ? vehiclesConfig[kind as keyof typeof vehiclesConfig]
        : null;
      const fuelType =
        def?.energy === "petrol" || def?.energy === "electric"
          ? def.energy
          : null;
      const fuelPercent =
        fuelType && def?.rangeM
          ? Math.max(0, Math.min(100, Math.round((fuelM / def.rangeM) * 100)))
          : null;
      return { kind, name: def?.name ?? kind, fuelType, fuelPercent };
    });
    return AccountOverviewSchema.parse({
      ...row,
      maskedEmail,
      vehicles,
      energy: effectiveEnergyFromSnapshot(
        row,
        energyConfig,
        activePets,
        petsConfig,
        now,
      ).newEnergy,
      xpToNextLevel: getRequiredXpForLevel(row.level),
      activeTitleName:
        row.publishedTitle ??
        DEFAULT_GAMEPLAY_CONFIG.retention.titles.find(
          (title) => title.code === row.titleCode,
        )?.name ??
        SHIPPER_TIER_STYLES.find(({ title }) => title.code === row.titleCode)?.title.name ??
        null,
    });
  }
}
