import { DEFAULT_GAMEPLAY_CONFIG, testConfigReader } from "@avoria/game-config";
import { expect, it, vi } from "vitest";
import { MailService } from "../src/modules/mail/mail.service";

it("gửi đúng một thư Cô Hòa khi tới cấp trước mốc nâng hạng", async () => {
  const playerId = "p1";
  const motorbike = DEFAULT_GAMEPLAY_CONFIG.shipper.motorbikeUnlockLevel;
  let level = motorbike - 2;
  const player = { findUnique: vi.fn(async () => ({ level })) };
  const findInvite = vi.fn().mockResolvedValue(null);
  const upsert = vi.fn(async () => {
    findInvite.mockResolvedValue({ id: "m1" });
  });
  const mail = {
    findUnique: findInvite,
    findMany: vi.fn().mockResolvedValue([]),
    upsert,
  };
  const tx = { player, mail, $queryRaw: vi.fn() };
  const service = new MailService(
    {
      ...tx,
      $transaction: (callback: (input: typeof tx) => unknown) => callback(tx),
    } as unknown as ConstructorParameters<typeof MailService>[0],
    testConfigReader({
      ...DEFAULT_GAMEPLAY_CONFIG,
      shipper: { ...DEFAULT_GAMEPLAY_CONFIG.shipper, carUnlockLevel: 20 },
    }) as ConstructorParameters<typeof MailService>[1],
  );

  await service.list(playerId);
  expect(upsert).not.toHaveBeenCalled();
  level++;
  await service.list(playerId);
  await service.list(playerId);
  expect(upsert).toHaveBeenCalledTimes(1);
  expect(upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { dedupeKey: "shipper:invite:p1" },
      create: expect.objectContaining({
        body: expect.stringContaining(`cấp ${motorbike}`),
      }),
      update: {},
    }),
  );
});
