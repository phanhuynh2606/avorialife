// Chuẩn bị tài khoản test Khu Trò Chơi trên DB DEV: nâng cấp + nạp Xu qua ledger.
// Dùng: node packages/database/scripts/dev-minigame.mjs <username...> [--level 10] [--xu 5000]
import { createDatabaseClient, applyLedger } from "../dist/index.js";

if (process.env.NODE_ENV === "production") throw new Error("Chỉ dùng cho DB dev");
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : Number(args.splice(i, 2)[1]); };
const level = flag("--level", 10);
const xu = flag("--xu", 5000);
if (!args.length) throw new Error("Thiếu username");

const db = createDatabaseClient();
for (const username of args) {
  const p = await db.player.findUnique({ where: { username }, include: { wallet: true } });
  if (!p) { console.log(`✗ ${username}: không có`); continue; }
  await db.$transaction(async (tx) => {
    if (p.level < level) await tx.player.update({ where: { id: p.id }, data: { level } });
    const need = BigInt(xu) - (p.wallet?.gold ?? 0n);
    if (need > 0n)
      await applyLedger(tx, p.id, [{ currency: "GOLD", delta: need }], "ADMIN_ADJUST",
        { type: "dev_script", id: "dev-minigame" }, `dev-minigame:${p.id}:${Date.now()}`);
  });
  console.log(`✓ ${username}: Lv ≥ ${level}, Xu ≥ ${xu}`);
}
await db.$disconnect();
