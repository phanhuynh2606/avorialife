import { RegisterRequest, CharacterAppearance } from "@avoria/contracts";
import { DomainError } from "@avoria/shared";
import { STARTING_STATE } from "@avoria/game-config";
import { FarmPlotEntity } from "./farming";

// =============================================================
// Domain Entities & Value Objects (Framework-Agnostic)
// =============================================================
export interface AccountEntity {
  id: string;
  email: string;
  passwordHash: string;
  status: "ACTIVE" | "BANNED" | "SUSPENDED";
  createdAt: Date;
  updatedAt: Date;
}

export interface PlayerEntity {
  id: string;
  accountId: string;
  username: string;
  displayName: string;
  level: number;
  currentXp: bigint;
  energy: number;
  maxEnergy: number;
  reputation: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CharacterEntity {
  id: string;
  playerId: string;
  gender: "MALE" | "FEMALE" | "UNSPECIFIED";
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  faceExpression: string;
}

export interface WalletEntity {
  id: string;
  playerId: string;
  gold: bigint;
  gems: number;
}

export interface HomeEntity {
  id: string;
  playerId: string;
  houseLevel: number;
  plots: FarmPlotEntity[];
}

export interface OnboardedPlayerResult {
  account: {
    id: string;
    email: string;
    status: string;
  };
  player: {
    id: string;
    username: string;
    displayName: string;
    level: number;
    currentXp: bigint;
    energy: number;
    maxEnergy: number;
    reputation: number;
  };
  character: CharacterEntity;
  wallet: {
    gold: bigint;
    gems: number;
  };
  home: {
    houseLevel: number;
    initialPlotsCount: number;
  };
}

// =============================================================
// Domain Repository Port (Dependency Inversion Boundary)
// =============================================================
export interface CreatePlayerData {
  account: {
    email: string;
    passwordHash: string;
  };
  player: {
    username: string;
    displayName: string;
    level: number;
    currentXp: bigint;
    energy: number;
    maxEnergy: number;
    reputation: number;
  };
  character: {
    gender: "MALE" | "FEMALE" | "UNSPECIFIED";
    skinTone: string;
    hairStyle: string;
    hairColor: string;
    faceExpression: string;
  };
  wallet: {
    initialGold: bigint;
    initialGems: number;
  };
  home: {
    houseLevel: number;
    plotsCount: number;
  };
  /** Vật phẩm tặng lúc tạo nhân vật (PD-13: 10 hạt Lúa Mì). */
  starterItems: {
    code: string;
    name: string;
    type: string;
    quantity: number;
  }[];
}

export interface PlayerOnboardingRepository {
  findByEmail(email: string): Promise<AccountEntity | null>;
  findByUsername(username: string): Promise<PlayerEntity | null>;
  /** So khớp không phân biệt hoa thường: "Ông Tư" và "ông tư" coi là trùng. */
  findByDisplayName(displayName: string): Promise<PlayerEntity | null>;
  createPlayerWithOnboarding(
    data: CreatePlayerData,
  ): Promise<OnboardedPlayerResult>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
}

// =============================================================
// Use Case: Register & Onboarding Implementation
// =============================================================
export interface RegisterPlayerCommand {
  request: RegisterRequest;
  characterAppearance?: Partial<CharacterAppearance>;
}

export class ConflictError extends DomainError {
  constructor(message: string, field: "email" | "username" | "displayName") {
    super(message, "CONFLICT_ERROR", { field });
    this.name = "ConflictError";
  }
}

/** Phần chữ của ID: bỏ dấu tiếng Việt, chỉ giữ a-z0-9, tối đa 16 ký tự; tránh tiền tố npc_ dành cho vườn NPC. */
export function usernameBase(displayName: string): string {
  const base = displayName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16);
  if (!base) return "player";
  return base.startsWith("npc") ? `p${base}`.slice(0, 16) : base;
}

export class RegisterPlayerUseCase {
  constructor(
    private readonly repository: PlayerOnboardingRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  /** ID công khai tự sinh: tên bỏ dấu + 4 số (vd. ongtu_4821), thử lại khi trùng. */
  private async freeUsername(displayName: string): Promise<string> {
    const base = usernameBase(displayName);
    for (let i = 0; i < 8; i++) {
      const candidate = `${base}_${Math.floor(1000 + Math.random() * 9000)}`;
      if (!(await this.repository.findByUsername(candidate))) return candidate;
    }
    throw new ConflictError("Chưa tạo được ID, thử lại", "username");
  }

  public async execute(
    command: RegisterPlayerCommand,
  ): Promise<OnboardedPlayerResult> {
    const { email, password } = command.request;
    const normalizedEmail = email.toLowerCase().trim();
    const displayName = command.request.displayName.trim();

    // 1. Kiểm tra email duy nhất
    const existingEmail = await this.repository.findByEmail(normalizedEmail);
    if (existingEmail) {
      throw new ConflictError("Email đã được sử dụng", "email");
    }

    // 2. Tên nhân vật là duy nhất toàn server
    if (await this.repository.findByDisplayName(displayName)) {
      throw new ConflictError("Tên nhân vật đã có người dùng", "displayName");
    }
    const username = await this.freeUsername(displayName);

    // 3. Hash mật khẩu an toàn
    const passwordHash = await this.hasher.hash(password);

    // 4. Chuẩn bị thông số khởi tạo theo quy chuẩn MVP Avoria Life
    const appearance = command.characterAppearance || {};

    const createPayload: CreatePlayerData = {
      account: {
        email: normalizedEmail,
        passwordHash,
      },
      player: {
        username,
        displayName,
        level: STARTING_STATE.LEVEL,
        currentXp: 0n,
        energy: STARTING_STATE.ENERGY,
        maxEnergy: STARTING_STATE.ENERGY,
        reputation: 0,
      },
      character: {
        gender: appearance.gender || "UNSPECIFIED",
        skinTone: appearance.skinTone || "default",
        hairStyle: appearance.hairStyle || "default",
        hairColor: appearance.hairColor || "default",
        faceExpression: appearance.faceExpression || "default",
      },
      wallet: {
        initialGold: BigInt(STARTING_STATE.GOLD),
        initialGems: STARTING_STATE.GEMS,
      },
      home: {
        houseLevel: STARTING_STATE.HOUSE_LEVEL,
        plotsCount: STARTING_STATE.PLOTS,
      },
      starterItems: STARTING_STATE.ITEMS,
    };

    // 5. Thực thi ghi nguyên tử qua Repository Port
    return await this.repository.createPlayerWithOnboarding(createPayload);
  }
}
