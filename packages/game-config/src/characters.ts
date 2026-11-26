import { z } from "zod";

// Nhân vật chọn sẵn (mô hình Meshy xương Mixamo trong public/models/characters/<code>.glb, động tác chung anims.glb).
// Lưu trong config_versions (domain "characters") để Admin chỉnh giá/cấp/bật-tắt mà không sửa code.
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
export const CharacterColorsSchema = z.object({ top: hex, bottom: hex, hair: hex }).strict();
export type CharacterColors = z.infer<typeof CharacterColorsSchema>;

const PresetSchema = z
  .object({
    name: z.string().min(1).max(32),
    gender: z.enum(["male", "female"]),
    /** Có mask đổi màu (<code>_mask.png): tắt thì giữ màu gốc của mô hình. */
    recolor: z.boolean(),
    defaultColors: CharacterColorsSchema,
    /** 0 = miễn phí, ai cũng chọn; > 0 = mua 1 lần (player_presets) rồi mới chọn. */
    priceXu: z.number().int().nonnegative(),
    unlockLevel: z.number().int().positive(),
    /** Tắt = không hiện để chọn/mua; người đang dùng vẫn giữ. */
    enabled: z.boolean(),
  })
  .strict();

export const CharactersSchema = z
  .object({
    presets: z.record(z.string().regex(/^[a-z0-9_]{1,32}$/), PresetSchema),
    /** Nhân vật gán khi tạo tài khoản, trước khi người chơi chọn. */
    defaultPreset: z.string(),
    /** Đổi giữa các nhân vật đã sở hữu (không tính lần chọn đầu tiên). */
    change: z.object({ costXu: z.number().int().nonnegative(), cooldownSec: z.number().int().nonnegative() }).strict(),
  })
  .strict()
  .superRefine((c, ctx) => {
    const d = c.presets[c.defaultPreset];
    if (!d) ctx.addIssue({ code: "custom", path: ["defaultPreset"], message: "phải là một preset có sẵn" });
    else if (d.priceXu > 0 || d.unlockLevel > 1 || !d.enabled)
      ctx.addIssue({ code: "custom", path: ["defaultPreset"], message: "phải miễn phí, cấp 1 và đang bật" });
  });
export type CharactersConfig = z.infer<typeof CharactersSchema>;

export const CHARACTERS_CONFIG: CharactersConfig = {
  presets: {
    male_01: {
      name: "Nam 1",
      gender: "male",
      recolor: true,
      defaultColors: { top: "#2f4fa8", bottom: "#2d2a28", hair: "#2a211d" },
      priceXu: 0,
      unlockLevel: 1,
      enabled: true,
    },
    male_02: {
      name: "Nam 2",
      gender: "male",
      recolor: false,
      defaultColors: { top: "#f4f1ea", bottom: "#2b3550", hair: "#2a211d" },
      priceXu: 0,
      unlockLevel: 1,
      enabled: true,
    },
    male_aodai: {
      name: "Áo Dài Nam",
      gender: "male",
      recolor: false,
      defaultColors: { top: "#2b6f8a", bottom: "#3a3a3d", hair: "#2a211d" },
      // Bán tại Tiệm May Chị Lan (mở Cấp 6); Admin chỉnh giá/cấp trong CharactersEditor
      priceXu: 1200,
      unlockLevel: 6,
      enabled: true,
    },
    female_01: {
      name: "Nữ 1",
      gender: "female",
      recolor: false,
      defaultColors: { top: "#b9a3e3", bottom: "#2d2a28", hair: "#2a211d" },
      priceXu: 0,
      unlockLevel: 1,
      enabled: true,
    },
    female_02: {
      name: "Nữ 2",
      gender: "female",
      recolor: false,
      defaultColors: { top: "#b8e3cc", bottom: "#2f4f8a", hair: "#2a211d" },
      priceXu: 0,
      unlockLevel: 1,
      enabled: true,
    },
  },
  defaultPreset: "male_01",
  change: { costXu: 0, cooldownSec: 0 },
};
