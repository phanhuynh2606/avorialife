import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from "@nestjs/common/constants";
import {
  WalletLedgerPageSchema,
  WalletLedgerQuerySchema,
  WalletRoutes,
} from "@avoria/contracts";
import { type PrismaClient } from "@avoria/database";
import { WALLET_LEDGER_PAGINATION } from "@avoria/game-config";
import { describe, expect, it, vi } from "vitest";
import { JwtAuthGuard } from "../src/modules/auth/guards/jwt-auth.guard";
import { WalletController } from "../src/modules/wallet/wallet.controller";
import { WalletService } from "../src/modules/wallet/wallet.service";

const ID = "5db4b50b-13dd-4ec6-9c0a-d54edfd8caa4";
const OLDER_ID = "3bb71283-a1e5-4d52-b771-4ae97adf32d1";
const CREATED_AT = new Date("2026-12-06T08:00:00.000Z");

function fixture() {
  const findFirst = vi.fn();
  const findMany = vi.fn().mockResolvedValue([]);
  const prisma = {
    ledgerTransaction: { findFirst, findMany },
  } as unknown as PrismaClient;
  return { service: new WalletService(prisma), findFirst, findMany };
}

describe("GET /v1/wallet/ledger", () => {
  it("đăng ký JWT guard và chỉ chuyển playerId từ token", async () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, WalletController)).toContain(
      JwtAuthGuard,
    );
    expect(Reflect.getMetadata(PATH_METADATA, WalletController)).toBe(
      WalletRoutes.BASE,
    );
    expect(
      Reflect.getMetadata(PATH_METADATA, WalletController.prototype.ledger),
    ).toBe(WalletRoutes.LEDGER);
    expect(
      Reflect.getMetadata(METHOD_METADATA, WalletController.prototype.ledger),
    ).toBe(RequestMethod.GET);
    const { service, findMany } = fixture();
    const controller = new WalletController(service);
    await controller.ledger(
      { playerId: "signed-player", sub: "account", username: "test" },
      {},
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { playerId: "signed-player" },
        take: WALLET_LEDGER_PAGINATION.defaultLimit + 1,
      }),
    );
    const routeArgs = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      WalletController,
      "ledger",
    );
    const { pipes } = Object.values(routeArgs).find(
      (
        arg,
      ): arg is {
        pipes: { transform: (value: unknown, metadata: object) => unknown }[];
      } => Boolean((arg as { pipes?: unknown[] }).pipes?.length),
    )!;
    expect(() =>
      pipes[0]!.transform({ playerId: "other" }, { type: "query" }),
    ).toThrow();
  });

  it("cộng số thay đổi có dấu và chỉ trả lý do tiếng Việt", async () => {
    const { service, findMany } = fixture();
    const row = {
      id: ID,
      createdAt: CREATED_AT,
      reason: "ADMIN_ADJUST",
      entries: [
        { currency: "GOLD", amount: 9007199254740993n, direction: "DEBIT" },
        { currency: "GEMS", amount: 3n, direction: "CREDIT" },
        { currency: "TICKET", amount: 2n, direction: "CREDIT" },
        { currency: "TICKET", amount: 1n, direction: "DEBIT" },
      ],
    };
    findMany.mockResolvedValueOnce([row, { ...row, id: OLDER_ID }]);
    const result = await service.ledger("signed-player", { limit: 1 });
    expect(WalletLedgerPageSchema.parse(result)).toEqual({
      items: [
        {
          id: ID,
          createdAt: CREATED_AT.toISOString(),
          reason: "Điều chỉnh số dư",
          changes: { gold: "-9007199254740993", gems: "3", tickets: "1" },
        },
      ],
      nextCursor: ID,
    });
    expect(findMany.mock.calls[0]?.[0].select).toEqual({
      id: true,
      createdAt: true,
      reason: true,
      entries: { select: { currency: true, amount: true, direction: true } },
    });
  });

  it("ràng buộc cursor theo chủ ví và ổn định khi hai dòng cùng thời điểm", async () => {
    const { service, findFirst, findMany } = fixture();
    findFirst.mockResolvedValueOnce(null);
    await expect(
      service.ledger("signed-player", { cursor: ID }),
    ).rejects.toThrow("Trang giao dịch không còn hợp lệ");
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerId: "signed-player", id: ID } }),
    );
    expect(findMany).not.toHaveBeenCalled();

    findFirst.mockResolvedValueOnce({ id: ID, createdAt: CREATED_AT });
    await expect(
      service.ledger("signed-player", { cursor: ID, limit: 999 }),
    ).resolves.toEqual({ items: [], nextCursor: null });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          playerId: "signed-player",
          createdAt: { lte: CREATED_AT },
          OR: [
            { createdAt: { lt: CREATED_AT } },
            { createdAt: CREATED_AT, id: { lt: ID } },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: WALLET_LEDGER_PAGINATION.maxLimit + 1,
      }),
    );
  });

  it("kiểm tra contract query và từ chối metadata ngoài contract trả về", () => {
    expect(WalletLedgerQuerySchema.parse({ cursor: ID, limit: "20" })).toEqual({
      cursor: ID,
      limit: 20,
    });
    for (const input of [
      { cursor: "bad" },
      { limit: "0" },
      { limit: "1.5" },
      { limit: "9007199254740992" },
      { playerId: "other" },
    ]) {
      expect(WalletLedgerQuerySchema.safeParse(input).success).toBe(false);
    }
    expect(
      WalletLedgerPageSchema.safeParse({
        items: [],
        nextCursor: null,
        metadata: {},
      }).success,
    ).toBe(false);
  });
});
