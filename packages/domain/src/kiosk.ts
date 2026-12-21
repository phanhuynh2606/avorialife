import { HOUR_MS, type GuildConfig } from "@avoria/game-config";
type Rules = GuildConfig["kiosk"];
export interface Stall {
  slot: number;
  cursor: Date;
  progress: number;
  gross: number;
  lots: { quantity: number; category: string; price: number }[];
}
export function kioskNet(gross: number, c: Rules) {
  return Math.floor((gross * (100 - c.taxPercent)) / 100);
}
export function kioskRate(same: number, other: number, c: Rules) {
  return (
    (c.guestsPerHour *
      (100 + Math.min(c.bonusCapPercent, other * c.neighborPercent))) /
    (100 + same * c.competitionPercent)
  );
}
// Advance all neighbors together until the next change of lot or capacity.
export function advanceKiosks(stalls: Stall[], until: Date, c: Rules) {
  if (!stalls.length) return;
  let hours = (until.getTime() - stalls[0]!.cursor.getTime()) / HOUR_MS;
  if (hours <= 0) return;
  const indices = stalls.map(() => 0);
  while (hours > 0) {
    const active = stalls.flatMap((s, i) => {
      while (s.lots[indices[i]!]?.quantity === 0) indices[i]!++;
      const lot = s.lots[indices[i]!];
      if (!lot || s.gross + lot.price > c.capXu) {
        s.progress = 0;
        return [];
      }
      return [{ s, lot }];
    });
    if (!active.length) break;
    const events = active.map(({ s, lot }) => {
      const adjacent = active.filter((a) => Math.abs(a.s.slot - s.slot) === 1);
      const same = adjacent.filter(
        (a) => a.lot.category === lot.category,
      ).length;
      const rate = kioskRate(same, adjacent.length - same, c);
      const limit = Math.min(
        lot.quantity,
        Math.floor((c.capXu - s.gross) / lot.price),
      );
      return { s, lot, rate, limit, time: (limit - s.progress) / rate };
    });
    const step = Math.min(hours, ...events.map((e) => e.time));
    for (const { s, lot, rate, limit, time } of events) {
      const visits = s.progress + rate * step;
      const sold =
        time === step ? limit : Math.min(limit, Math.floor(visits + 1e-10));
      s.progress = Math.max(0, visits - sold);
      lot.quantity -= sold;
      s.gross += sold * lot.price;
    }
    hours -= step;
  }
  for (const s of stalls) s.cursor = until;
}
