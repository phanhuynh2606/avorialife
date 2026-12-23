import { z } from "zod";
import { AccountIdSchema, PlayerIdSchema } from "./ids";

export const REFERRAL_QUERY_PARAM = "ref";
export const ReferralCodeSchema = z
  .string()
  .trim()
  .min(3, "Mã mời không hợp lệ")
  .max(24, "Mã mời không hợp lệ")
  .regex(/^[a-zA-Z0-9_]+$/, "Mã mời không hợp lệ");

export const RegisterRequestSchema = z.object({
  email: z.string().email("Email không hợp lệ").max(255),
  password: z
    .string()
    .min(8, "Mật khẩu cần ít nhất 8 ký tự")
    .max(128, "Mật khẩu tối đa 128 ký tự"),
  displayName: z
    .string()
    .trim()
    .min(3, "Tên nhân vật cần ít nhất 3 ký tự")
    .max(16, "Tên nhân vật tối đa 16 ký tự"),
  referralCode: ReferralCodeSchema.optional(),
});
export const PlaqueRequestSchema = z.object({
  inscription: RegisterRequestSchema.shape.displayName.regex(/^[\p{L}\p{N} ]+$/u, "Chỉ dùng chữ, số và dấu cách"),
  previous: RegisterRequestSchema.shape.displayName.nullable(),
}).strict();
export type PlaqueRequest = z.infer<typeof PlaqueRequestSchema>;

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const ForgotPasswordSchema = RegisterRequestSchema.pick({ email: true }).strict();
export const ResetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  newPassword: RegisterRequestSchema.shape.password,
}).strict();
export type ResetPasswordRequest = z.infer<typeof ResetPasswordSchema>;

export const ReferralClaimRequestSchema = z
  .object({
    milestoneLevel: z.number().int().positive(),
  })
  .strict();
export type ReferralClaimRequest = z.infer<typeof ReferralClaimRequestSchema>;

export const REFERRAL_MILESTONE_STATUS = {
  LOCKED: "locked",
  AVAILABLE: "available",
  CLAIMED: "claimed",
} as const;

export interface ReferralOverview {
  code: string;
  reward: {
    dailyLimit: number;
    claimedToday: number;
  } | null;
  invitees: {
    id: string;
    displayName: string;
    level: number;
    milestones: {
      level: number;
      amount: number;
      currencyLabel: string;
      status: (typeof REFERRAL_MILESTONE_STATUS)[keyof typeof REFERRAL_MILESTONE_STATUS];
    }[];
  }[];
}

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, "Nhập mật khẩu hiện tại"),
  newPassword: RegisterRequestSchema.shape.password,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
  expiresIn: z.number().int().optional(),
  account: z.object({
    id: AccountIdSchema,
    email: z.string().email(),
    status: z.enum(["ACTIVE", "BANNED", "SUSPENDED"]),
  }),
  player: z.object({
    id: PlayerIdSchema,
    username: z.string(),
    displayName: z.string(),
    level: z.number().int().positive(),
    currentXp: z.string().optional(),
    energy: z.number().int().min(0).max(100),
    maxEnergy: z.number().int().positive(),
    reputation: z.number().int(),
  }),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
