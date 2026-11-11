import { describe, it, expect } from "vitest";
import {
  validatePlayerMovement,
  RegisterPlayerUseCase,
  ConflictError,
} from "../src/index";

describe("Domain: Movement Validation (Server-Authoritative Anti-Cheat)", () => {
  it("should accept valid walking movement within speed and jitter tolerance", () => {
    const res = validatePlayerMovement(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      1.0,
      100,
    );
    expect(res.valid).toBe(true);
    expect(res.actualDistance).toBe(100);
    expect(res.maxAllowedDistance).toBeCloseTo(110);
  });

  it("should reject teleportation hacks exceeding max distance", () => {
    const res = validatePlayerMovement(
      { x: 0, y: 0 },
      { x: 500, y: 0 },
      1.0,
      100,
    );
    expect(res.valid).toBe(false);
  });

  it("should cap elapsedSeconds to prevent large lag-spike teleport hacks", () => {
    // Client gửi elapsedSeconds = 3600s giả mạo, hàm trần ở 2.0s
    const res = validatePlayerMovement(
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      3600,
      100,
    );
    expect(res.valid).toBe(false);
    expect(res.maxAllowedDistance).toBeCloseTo(220); // 100 * 2.0 * 1.1
  });
});

describe("Domain: RegisterPlayerUseCase", () => {
  it("should register player successfully and trim inputs", async () => {
    const store = { accounts: [], players: [] as any[] };
    const repo = {
      async findByEmail(e: string) {
        return store.accounts.find((a: any) => a.email === e) || null;
      },
      async findByUsername(u: string) {
        return store.players.find((p: any) => p.username === u) || null;
      },
      async createPlayerWithOnboarding(data: any) {
        return {
          account: { id: "acc_1", email: data.account.email, status: "ACTIVE" },
          player: {
            id: "p_1",
            username: data.player.username,
            displayName: data.player.displayName,
            level: 1,
            currentXp: 0n,
            energy: 100,
            maxEnergy: 100,
            reputation: 0,
          },
          character: {
            id: "c_1",
            playerId: "p_1",
            gender: "MALE" as const,
            skinTone: "tan",
            hairStyle: "short",
            hairColor: "black",
            faceExpression: "default",
          },
          wallet: { gold: 100n, gems: 0 },
          home: { houseLevel: 1, initialPlotsCount: 6 },
        };
      },
    };
    const hasher = {
      async hash(p: string) {
        return "hash_" + p;
      },
    };

    const useCase = new RegisterPlayerUseCase(repo as any, hasher);
    const result = await useCase.execute({
      request: {
        email: "  Newbie@Avoria.Life  ",
        password: "password123",
        username: "  farmer_01  ",
        displayName: "Tân Thủ",
      },
    });

    expect(result.account.email).toBe("newbie@avoria.life");
    expect(result.player.username).toBe("farmer_01");
    expect(result.player.reputation).toBe(0);
    expect(result.home.initialPlotsCount).toBe(6);
  });
});
