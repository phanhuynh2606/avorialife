import { Injectable } from "@nestjs/common";
import { PrismaClient, Prisma, ItemType, applyLedger } from "@avoria/database";
import {
  AccountEntity,
  ConflictError,
  CreatePlayerData,
  InvalidReferralCodeError,
  OnboardedPlayerResult,
  PlayerEntity,
  PlayerOnboardingRepository,
} from "@avoria/domain";

@Injectable()
export class PrismaPlayerOnboardingRepository implements PlayerOnboardingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async findByEmail(email: string): Promise<AccountEntity | null> {
    const account = await this.prisma.account.findUnique({
      where: { email },
    });
    if (!account) return null;

    return {
      id: account.id,
      email: account.email,
      passwordHash: account.passwordHash,
      status: account.status as "ACTIVE" | "BANNED" | "SUSPENDED",
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
  }

  public async findByUsername(username: string): Promise<PlayerEntity | null> {
    return this.toPlayer(
      await this.prisma.player.findUnique({ where: { username } }),
    );
  }

  public async findByDisplayName(
    displayName: string,
  ): Promise<PlayerEntity | null> {
    return this.toPlayer(
      await this.prisma.player.findFirst({
        where: { displayName: { equals: displayName, mode: "insensitive" } },
      }),
    );
  }

  private toPlayer(player: Prisma.PlayerGetPayload<object> | null): PlayerEntity | null {
    if (!player) return null;

    return {
      id: player.id,
      accountId: player.accountId,
      username: player.username,
      displayName: player.displayName,
      level: player.level,
      currentXp: player.currentXp,
      energy: player.energy,
      maxEnergy: player.maxEnergy,
      reputation: player.reputation,
      createdAt: player.createdAt,
      updatedAt: player.updatedAt,
    };
  }

  public async createPlayerWithOnboarding(
    data: CreatePlayerData,
  ): Promise<OnboardedPlayerResult> {
    const result = await this.prisma
      .$transaction(async (tx) => {
        const inviter = data.referralCode
          ? await tx.player.findUnique({
              where: { username: data.referralCode, account: { status: "ACTIVE" } },
              select: { id: true, account: { select: { email: true } } },
            })
          : null;
        if (data.referralCode && (!inviter || inviter.account.email === data.account.email))
          throw new InvalidReferralCodeError();

        // 1. Tạo Account
        const account = await tx.account.create({
          data: {
            email: data.account.email,
            passwordHash: data.account.passwordHash,
            status: "ACTIVE",
          },
        });

        // 2. Tạo Player (1:1 với Account)
        const player = await tx.player.create({
          data: {
            accountId: account.id,
            username: data.player.username,
            displayName: data.player.displayName,
            level: data.player.level,
            currentXp: data.player.currentXp,
            energy: data.player.energy,
            maxEnergy: data.player.maxEnergy,
            reputation: data.player.reputation,
          },
        });

        if (inviter) {
          await tx.playerReferral.create({
            data: { inviterId: inviter.id, inviteeId: player.id },
          });
        }

        // 3. Cấp Wallet ban đầu
        // Ví tạo rỗng rồi cấp vốn qua sổ cái để tổng ledger luôn khớp số dư
        await tx.wallet.create({ data: { playerId: player.id } });
        const balance = await applyLedger(
          tx,
          player.id,
          [
            { currency: "GOLD", delta: BigInt(data.wallet.initialGold) },
            { currency: "GEMS", delta: BigInt(data.wallet.initialGems) },
          ],
          "OPENING_BALANCE",
          null,
          "opening-balance",
        );
        const wallet = { gold: balance.gold, gems: Number(balance.gems) };

        // Quà khởi đầu vào túi: ô 0, 1… theo thứ tự (túi mới chắc chắn trống)
        for (const [slotIndex, item] of data.starterItems.entries()) {
          const def = await tx.itemDefinition.upsert({
            where: { code: item.code },
            create: {
              code: item.code,
              name: item.name,
              type: item.type as ItemType,
            },
            update: {},
          });
          await tx.inventoryItem.create({
            data: {
              playerId: player.id,
              itemDefinitionId: def.id,
              storageType: "INVENTORY",
              slotIndex,
              quantity: item.quantity,
            },
          });
        }

        // 4. Tạo Character ngoại hình
        const character = await tx.character.create({
          data: { playerId: player.id },
        });

        // 5. Cấp Home với 6 FarmPlots
        const home = await tx.home.create({
          data: {
            playerId: player.id,
            houseLevel: data.home.houseLevel,
            plots: {
              create: Array.from(
                { length: data.home.plotsCount },
                (_, index) => ({
                  plotIndex: index,
                  status: "EMPTY",
                }),
              ),
            },
          },
        });

        return {
          account: {
            id: account.id,
            email: account.email,
            status: account.status,
          },
          player: {
            id: player.id,
            username: player.username,
            displayName: player.displayName,
            level: player.level,
            currentXp: player.currentXp,
            energy: player.energy,
            maxEnergy: player.maxEnergy,
            reputation: player.reputation,
          },
          character: {
            id: character.id,
            playerId: character.playerId,
            preset: character.preset,
          },
          wallet: {
            gold: wallet.gold,
            gems: wallet.gems,
          },
          home: {
            houseLevel: home.houseLevel,
            initialPlotsCount: data.home.plotsCount,
          },
        };
      })
      .catch(toConflict);

    return result;
  }
}

// Hai đăng ký cùng email/tên nhân vật/ID lọt qua bước kiểm tra trước: UNIQUE chặn (P2002), trả 409 thay vì 500
function toConflict(error: unknown): never {
  const e = error as { code?: string; meta?: { target?: string[] | string } };
  if (e.code === "P2002") {
    const target = String(e.meta?.target ?? "");
    if (target.includes("display_name"))
      throw new ConflictError("Tên nhân vật đã có người dùng", "displayName");
    if (target.includes("username"))
      throw new ConflictError("Chưa tạo được ID, thử lại", "username");
    throw new ConflictError("Email đã được sử dụng", "email");
  }
  throw error;
}
