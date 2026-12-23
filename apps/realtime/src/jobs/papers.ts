import type { WardDossier } from "@avoria/contracts";
import { WARD_FAULTS, WARD_PURPOSES, WARD_RESIDENTS, type WardFault } from "@avoria/game-config";

const VALID_SHARE = 0.45;
const pick = <T>(list: readonly T[], rng: () => number) => list[Math.floor(rng() * list.length)]!;

/** Soạn một bộ hồ sơ; càng làm đúng nhiều, chỗ sai càng khó thấy. */
export function dealDossier(completed: number, now: number, rng: () => number, previous?: string) {
  const resident = pick(WARD_RESIDENTS.filter((r) => r.npc !== previous), rng);
  const other = pick(WARD_RESIDENTS.filter((r) => r.npc !== resident.npc), rng);
  const year = new Date(now).getFullYear();
  const kinds = WARD_FAULTS.filter((group) => completed >= group.from).flatMap((group): WardFault[] => [...group.kinds]);
  const fault = rng() < VALID_SHARE ? undefined : pick(kinds, rng);
  const { npc, name, born } = resident;
  const dossier: WardDossier = {
    person: npc,
    purpose: pick(WARD_PURPOSES, rng),
    form: fault === "no_form" ? null : { name: fault === "name" ? other.name : name, born, signed: fault !== "unsigned" },
    card: fault === "no_card" ? null : {
      name,
      born: fault === "born" ? born + 1 + Math.floor(rng() * 8) : born,
      expires: fault === "expired" ? year - 1 - Math.floor(rng() * 3) : year + 1 + Math.floor(rng() * 10),
      photo: fault === "photo" ? other.npc : npc,
    },
  };
  return { dossier, fault };
}
