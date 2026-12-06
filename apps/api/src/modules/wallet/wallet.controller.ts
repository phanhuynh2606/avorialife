import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import {
  WalletLedgerQuerySchema,
  WalletRoutes,
  type WalletLedgerQuery,
} from "@avoria/contracts";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { type JwtPayload } from "../auth/strategies/jwt.strategy";
import { WalletService } from "./wallet.service";

@Controller(WalletRoutes.BASE)
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get(WalletRoutes.LEDGER)
  ledger(
    @CurrentUser() user: JwtPayload,
    @Query(new ZodValidationPipe(WalletLedgerQuerySchema))
    query: WalletLedgerQuery,
  ) {
    return this.wallet.ledger(user.playerId, query);
  }
}
