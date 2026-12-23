import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDatabaseClient } from "@avoria/database";
import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { ChatService } from "../src/modules/chat/chat.service";
import { MessageService } from "../src/modules/social/message.service";

const RUN = !!process.env["RUN_DB_TESTS"];

describe.skipIf(!RUN)("Tin nhắn riêng (PostgreSQL thật)", () => {
  const db = getDatabaseClient();
  const cfg = testConfigReader(DEFAULT_GAMEPLAY_CONFIG);
  const messages = new MessageService(db, cfg as never);
  const chat = new ChatService(db, cfg as never);
  const tag = `dm_${Date.now()}`;
  const accounts: string[] = [];
  const ids: string[] = [];
  let a = "", b = "", c = "";
  // Mỗi lần gửi cách nhau đủ xa để không chạm giới hạn tốc độ.
  let clock = Date.now() - 3_600_000;
  const later = () => new Date((clock += 60_000));
  const befriend = (x: string, y: string) => {
    const [playerAId, playerBId] = [x, y].sort() as [string, string];
    return db.friendship.create({ data: { playerAId, playerBId, state: "ACCEPTED", requestedBy: x } });
  };

  beforeAll(async () => {
    for (const name of ["a", "b", "c"]) {
      const acc = await db.account.create({ data: { email: `${tag}_${name}@t.dev`, passwordHash: "x" } });
      accounts.push(acc.id);
      ids.push((await db.player.create({ data: { accountId: acc.id, username: `${tag}_${name}`, displayName: name } })).id);
    }
    [a, b, c] = ids as [string, string, string];
    await befriend(a, b);
    await befriend(b, c);
  });
  afterAll(async () => {
    await db.account.deleteMany({ where: { id: { in: accounts } } });
  });

  const unread = (id: string) => db.chatLog.count({ where: { recipientId: id, readAt: null } });

  it("bạn nhận đúng tin, mở ra thì hết chưa đọc, cặp khác không thấy", async () => {
    const sent = await messages.send(a, b, "  Chào   bạn ", later());
    expect(sent).toMatchObject({ senderId: a, message: "Chào bạn" });
    expect(await unread(b)).toBe(1);
    expect((await messages.list(a, b)).map((m) => m.id)).toEqual([sent.id]);
    expect(await unread(b)).toBe(1);
    expect((await messages.list(b, a)).map((m) => m.id)).toEqual([sent.id]);
    expect(await unread(b)).toBe(0);
    expect(await messages.list(c, b)).toEqual([]);
  });

  it("che từ cấm, chặn link", async () => {
    expect((await messages.send(a, b, "scam", later())).message).not.toContain("scam");
    await expect(messages.send(a, b, "vào https://xau.example nhé", later())).rejects.toThrow("đường dẫn");
  });

  it("gửi dồn dập song song chỉ qua một tin", async () => {
    const now = later();
    const results = await Promise.allSettled([1, 2, 3, 4].map((n) => messages.send(a, b, `tin ${n}`, now)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("người lạ, người bị khóa chat, bị chặn và bạn đã hủy đều không nhắn hoặc đọc được", async () => {
    await expect(messages.send(a, c, "chào", later())).rejects.toThrow("bạn bè");
    await expect(messages.list(a, c)).rejects.toThrow("bạn bè");
    const now = later();
    await db.player.update({ where: { id: a }, data: { chatMutedUntil: new Date(now.getTime() + 60_000) } });
    await expect(messages.send(a, b, "chào", now)).rejects.toThrow("khóa chat");
    await db.player.update({ where: { id: a }, data: { chatMutedUntil: null } });
    await db.playerBlock.create({ data: { blockerId: b, blockedId: a } });
    await expect(messages.send(a, b, "chào", later())).rejects.toThrow("bạn bè");
    await db.playerBlock.deleteMany({ where: { blockerId: b } });
    await db.friendship.deleteMany({ where: { requestedBy: a } });
    await expect(messages.list(a, b)).rejects.toThrow("bạn bè");
    await befriend(a, b);
  });

  it("chỉ người nhận báo cáo được tin riêng", async () => {
    const { id: chatLogId } = await messages.send(a, b, "tin cần báo", later());
    const report = { targetId: a, chatLogId, reason: "quấy rối" };
    await expect(chat.createReport(c, report)).rejects.toThrow("không hợp lệ");
    await expect(chat.createReport(b, report)).resolves.toMatchObject({ state: "PENDING" });
  });
});
