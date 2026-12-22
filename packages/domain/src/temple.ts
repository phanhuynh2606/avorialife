import { TEMPLE_BLESSINGS } from "@avoria/game-config";

/** Lời chúc Đền Ngọc Sơn của người chơi trong ngày game: hỏi lại trong ngày ra đúng câu cũ, nên không cần cột lưu câu. */
export function templeBlessingFor(playerId: string, dayKey: string): string {
  let hash = 2166136261;
  for (const char of `${playerId}:${dayKey}`) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return TEMPLE_BLESSINGS[
    ((hash ^ (hash >>> 16)) >>> 0) % TEMPLE_BLESSINGS.length
  ]!;
}
