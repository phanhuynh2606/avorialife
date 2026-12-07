import type { ShipperOffer } from "@avoria/contracts";
import type { Prisma } from "@avoria/database";
import {
  affinityKey, CROPS_CONFIG, NPCS, npcShiftAt, POIS, SHIPPER_KIND, SHIPPER_MISSION,
  SHIPPER_REGULAR_GREETING, SHIPPER_TIER_STYLES, shipperCareerTier, type ShipperConfig,
} from "@avoria/game-config";
import type { GameConfigService } from "../game-config/game-config.service";
import { seedItemName } from "../../common/inventory";
import { sendMail } from "../mail/mail.service";

type Tx = Prisma.TransactionClient;

export function shipperCustomer(offer: ShipperOffer, at: Date) {
  if (offer.customer) return NPCS.find(({ code }) => code === offer.customer?.code);
  const code = offer.kind === SHIPPER_KIND.PASSENGER && offer.mission !== SHIPPER_MISSION.M5
    ? offer.pickupPoi : offer.dropoffPoi;
  const poi = POIS.find((point) => point.code === code);
  const hour = (at.getUTCHours() + 7) % 24;
  return NPCS.find((npc) => npc.code === poi?.npc)
    ?? NPCS.find((npc) => npcShiftAt(npc, hour)?.poi === code);
}

export function personalizeShipperOffer(offer: ShipperOffer, at: Date, regulars: ReadonlySet<string>): ShipperOffer {
  const npc = shipperCustomer(offer, at);
  if (!npc) return offer;
  return { ...offer, customer: {
    code: npc.code,
    name: npc.name,
    ...(regulars.has(npc.code) && { greeting: SHIPPER_REGULAR_GREETING }),
  } };
}

export async function shipperCareerView(tx: Tx, playerId: string, completed: number, cfg: ShipperConfig) {
  const rows = await tx.shipperRegular.findMany({ where: { playerId }, orderBy: [{ deliveries: "desc" }, { npcCode: "asc" }] });
  return {
    completed, tier: shipperCareerTier(completed, cfg.tiers), tiers: cfg.tiers, regularAfter: cfg.regularAfter,
    customers: rows.flatMap(({ npcCode, deliveries }) => {
      const npc = NPCS.find(({ code }) => code === npcCode);
      return npc ? [{ code: npc.code, name: npc.name, deliveries }] : [];
    }),
  };
}

export async function grantShipperCareerTitles(tx: Tx, playerId: string, tier: number) {
  if (tier === 0) return;
  const titles = SHIPPER_TIER_STYLES.slice(0, tier).map(({ title }) => title.code);
  const owned = await tx.playerTitle.count({ where: { playerId, titleCode: { in: titles } } });
  if (owned < tier) await tx.playerTitle.createMany({ data: titles.map((titleCode) => ({ playerId, titleCode })), skipDuplicates: true });
}

export async function recordShipperRegularDelivery(
  tx: Tx, config: GameConfigService, playerId: string, offer: ShipperOffer, acceptedAt: Date, now: Date, cfg: ShipperConfig,
) {
  const npc = shipperCustomer(offer, acceptedAt);
  if (!npc) return;
  const { deliveries } = await tx.shipperRegular.upsert({
    where: { playerId_npcCode: { playerId, npcCode: npc.code } },
    create: { playerId, npcCode: npc.code, deliveries: 1 },
    update: { deliveries: { increment: 1 } },
  });
  const npcCode = affinityKey(npc.code);
  await tx.npcAffinity.upsert({
    where: { playerId_npcCode: { playerId, npcCode } },
    create: { playerId, npcCode, points: cfg.affinityPerDelivery },
    update: { points: { increment: cfg.affinityPerDelivery } },
  });
  if (deliveries < cfg.regularAfter || (deliveries - cfg.regularAfter) % cfg.regularGift.every !== 0) return;
  const [{ data: mail }, { data: crops }] = await Promise.all([config.get("mail"), config.get("crops")]);
  const code = cfg.regularGift.seedCode;
  const seed = Object.values(crops).find((crop) => crop.code === code) ?? CROPS_CONFIG[code];
  if (!seed) return;
  await sendMail(tx, playerId, {
    kind: "SYSTEM",
    title: `${npc.name} gửi quà cảm ơn`,
    body: "Cảm ơn bạn đã chạy đơn giúp tôi nhiều lần. Tôi gửi bạn ít hạt giống đem về trồng nhé!",
    dedupeKey: `shipper-regular:${playerId}:${npc.code}:${deliveries}`,
    attachments: { items: [{ code: seed.code, name: seedItemName(seed.name), type: "SEED", sellPriceGold: 0, quantity: cfg.regularGift.quantity }] },
  }, mail, now);
}
