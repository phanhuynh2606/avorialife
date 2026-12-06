import { z } from "zod";

export const WalletRoutes = { BASE: "v1/wallet", LEDGER: "ledger" } as const;
export const WALLET_LEDGER_DIRECTION = { ALL: "all", IN: "in", OUT: "out" } as const;
export type WalletLedgerDirection = (typeof WALLET_LEDGER_DIRECTION)[keyof typeof WALLET_LEDGER_DIRECTION];

export const WalletLedgerQuerySchema = z
  .object({
    cursor: z.string().uuid().optional(),
    direction: z.nativeEnum(WALLET_LEDGER_DIRECTION).optional(),
    limit: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(z.number().int().safe().positive())
      .optional(),
  })
  .strict();

export const WalletLedgerPageSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string().uuid(),
          createdAt: z.string().datetime(),
          reason: z.string().min(1),
          changes: z
            .object({
              gold: z.string().regex(/^-?\d+$/),
              gems: z.string().regex(/^-?\d+$/),
              tickets: z.string().regex(/^-?\d+$/),
            })
            .strict(),
        })
        .strict(),
    ),
    nextCursor: z.string().uuid().nullable(),
  })
  .strict();

export type WalletLedgerQuery = z.infer<typeof WalletLedgerQuerySchema>;
export type WalletLedgerPage = z.infer<typeof WalletLedgerPageSchema>;
