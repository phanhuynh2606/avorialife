import { Prisma } from "@avoria/database";

/**
 * Dọn sổ cái append-only của người chơi thử. Chỉ tắt trigger trong giao dịch này:
 * ALTER TABLE ... DISABLE TRIGGER khoá cả bảng nên các tệp test chạy song song bị deadlock.
 */
export async function clearLedger(tx: Prisma.TransactionClient, playerIds: string[]) {
  if (!playerIds.length) return;
  const ids = Prisma.join(playerIds);
  await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
  await tx.$executeRaw`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE player_id IN (${ids}))`;
  await tx.$executeRaw`DELETE FROM ledger_transactions WHERE player_id IN (${ids})`;
  await tx.$executeRaw`SET LOCAL session_replication_role = origin`;
}
