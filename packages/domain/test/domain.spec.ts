import { describe, it, expect } from "vitest";
import {
  validatePlayerMovement,
  RegisterPlayerUseCase,
  usernameBase,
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
      async findByDisplayName(n: string) {
        return (
          store.players.find(
            (p: any) => p.displayName.toLowerCase() === n.toLowerCase(),
          ) || null
        );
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
        displayName: "  Tân Thủ  ",
      },
    });

    expect(result.account.email).toBe("newbie@avoria.life");
    // ID tự sinh: tên bỏ dấu + 4 số
    expect(result.player.username).toMatch(/^tanthu_\d{4}$/);
    expect(result.player.displayName).toBe("Tân Thủ");
    expect(result.player.reputation).toBe(0);
    expect(result.home.initialPlotsCount).toBe(6);
  });

  it("tên nhân vật trùng (không phân biệt hoa thường) thì báo lỗi theo trường displayName", async () => {
    const repo = {
      findByEmail: async () => null,
      findByUsername: async () => null,
      findByDisplayName: async (n: string) =>
        n.toLowerCase() === "ông tư" ? { id: "p" } : null,
    };
    const useCase = new RegisterPlayerUseCase(repo as any, { hash: async () => "h" });
    await expect(
      useCase.execute({
        request: { email: "a@b.vn", password: "password123", displayName: "Ông Tư" },
      }),
    ).rejects.toMatchObject({ message: "Tên nhân vật đã có người dùng" });
  });
});

describe("Domain: usernameBase", () => {
  it("bỏ dấu tiếng Việt, đ→d, cắt 16 ký tự, tránh tiền tố npc", () => {
    expect(usernameBase("Đỗ Thị Hằng")).toBe("dothihang");
    expect(usernameBase("Nguyễn Văn Thành Long Lanh")).toBe("nguyenvanthanhlo");
    expect(usernameBase("npc bà")).toBe("pnpcba");
    expect(usernameBase("🌿🌿")).toBe("player");
  });
});
