// Sinh bởi scripts/export-wardrobe.py, không sửa tay.
import type { WardrobeRules } from "./rules";

export const rules: WardrobeRules = {
  items: {
    "sneaker-runner": { "06 Giày dép": 6 },
    "sneaker-court": { "06 Giày dép": 8 },
    sneakers: { "06 Giày dép": 3 },
    "sneaker-high": { "06 Giày dép": 5 },
    oxford: { "06 Giày dép": 4 },
    cargo: { "05 Quần": 3 },
    joggers: { "05 Quần": 2 },
    trousers: { "05 Quần": 4 },
    "sneaker-slipon": { "06 Giày dép": 7 },
    tuxedo: { "04 Áo": 9 },
    "bag-backpack": { "01 Ba lô": 1 },
    sandals: { "06 Giày dép": 1 },
    shorts: { "05 Quần": 1 },
    "wings-angel": { "01 Cánh thiên thần": 1 },
    polo: { "04 Áo": 6 },
    "wings-butterfly": { "01 Cánh bướm": 1 },
    bomber: { "04 Áo": 5 },
    blazer: { "04 Áo": 4 },
    "aodai-hac": { "04 Áo": 8 },
    "bag-tote": { "01 Túi chéo": 1 },
    "hat-cap": { "01 Mũ lưỡi trai": 1 },
    "sandals-flipflop": { "06 Giày dép": 2 },
    hoodie: { "04 Áo": 3 },
    sweatshirt: { "04 Áo": 2 },
    "tee-base": { "04 Áo": 7 },
    "scarf-knit": { "01 Khăn len": 1 },
    "hat-khandong": { "01 Khăn đóng": 1 },
    headphones: { "01 Tai nghe": 1 },
    "hair-original": { "01 Tóc": 5 },
    "hat-nonla": { "01 Nón lá": 1 },
    "hair-bun": { "01 Tóc": 4 },
    tee: { "04 Áo": 1 },
    "hair-fluffy": { "01 Tóc": 1 },
    "hair-curly": { "01 Tóc": 2 },
    "hair-wolf": { "01 Tóc": 3 },
    "watch-classic": { "01 Đồng hồ": 1 },
    "bracelet-jade": { "01 Vòng tay": 1 },
    "glasses-sun": { "01 Kính râm": 1 },
    "glasses-luna": { "01 Kính · Viên Nguyệt": 1 },
    "pin-polaris": { "01 Ghim · Bắc Đẩu": 1 },
  },
  needs: {
    "bag-backpack": (s) =>
      !(
        !s("01 Ba lô") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 4 &&
          s("04 Áo") !== 5 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 7)
      ),
    "bag-tote": (s) =>
      !(
        !s("01 Túi chéo") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 4 &&
          s("04 Áo") !== 5 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 7)
      ),
    "scarf-knit": (s) =>
      !(
        !s("01 Khăn len") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 4 &&
          s("04 Áo") !== 5 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 7)
      ),
    "watch-classic": (s) =>
      !(
        !s("01 Đồng hồ") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 7)
      ),
    "bracelet-jade": (s) =>
      !(
        !s("01 Vòng tay") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 7)
      ),
    "pin-polaris": (s) => !(!s("01 Ghim · Bắc Đẩu") || s("04 Áo") !== 9),
  },
  // Thứ tự trùng số bit trong thuộc tính _hide của base.glb
  hide: [
    (s) =>
      (2 <= s("04 Áo") && s("04 Áo") <= 5) ||
      (8 <= s("04 Áo") && s("04 Áo") <= 9), // Body_Forearm Che da theo trang phục
    (s) => s("05 Quần") >= 2, // Body_Shin Che da theo trang phục
    (s) => s("04 Áo") === 1 || s("04 Áo") === 6 || s("04 Áo") === 7, // Body_UpperArm Che da theo trang phục
    (s) => s("04 Áo") > 0, // Body_Torso
    (s) => s("05 Quần") > 0, // Body_Hips
    (s) => s("05 Quần") > 1, // Body_Thigh
    (s) => s("04 Áo") > 0 && ![1, 6, 7].includes(s("04 Áo")), // Body_UpperArm
  ],
  dyes: {
    "sneaker-runner": { "20 Giày · Runner": "#191b21" },
    "sneaker-court": { "22 Giày · Court": "#f7f6f3" },
    sneakers: { "17 Giày · Sneaker": "#21605c" },
    "sneaker-high": { "19 Giày · High-top": "#b43638" },
    oxford: { "18 Giày · Oxford": "#291815" },
    cargo: { "13 Quần · Cargo": "#365371" },
    joggers: { "12 Quần · Jogger": "#294c52" },
    trousers: { "14 Quần · Quần tây": "#172338" },
    "sneaker-slipon": { "21 Giày · Slip-on": "#41486c" },
    tuxedo: {
      "54 Smoking · Veste": "#222e60",
      "55 Smoking · Ve": "#0c1026",
      "56 Smoking · Sơ mi": "#fffbf5",
      "57 Smoking · Nơ": "#231936",
      "58 Smoking · Khăn": "#ecd198",
    },
    "bag-backpack": { "76 Ba lô · Vải": "#468782" },
    sandals: { "15 Giày · Sục": "#e8a434" },
    shorts: { "11 Quần · Kaki": "#a67942" },
    "wings-angel": { "81 Cánh thiên thần · Lông": "#f6efe2" },
    polo: {
      "07 Polo · Thân": "#f6ead2",
      "08 Polo · Cổ": "#124b48",
      "09 Polo · Bo tay": "#124b48",
      "10 Polo · Viền": "#e9a749",
    },
    "wings-butterfly": { "82 Cánh bướm · Màu": "#5fa8dc" },
    bomber: {
      "26 Bomber · Thân": "#0c454c",
      "27 Bomber · Tay": "#eddbbf",
      "28 Bomber · Bo": "#104347",
      "29 Bomber · Viền": "#ee793c",
      "30 Bomber · Hoa": "#e86c2f",
    },
    blazer: {
      "31 Blazer · Thân": "#152642",
      "32 Blazer · Ve": "#15233e",
      "33 Blazer · Sơ mi": "#fff7e5",
      "34 Blazer · Cà vạt": "#7e0e27",
      "35 Blazer · Khăn": "#ffedcf",
    },
    "aodai-hac": {
      "49 Áo dài · Thân": "#004e53",
      "50 Áo dài · Tà": "#041936",
      "51 Áo dài · Chỉ kim": "#f7ca64",
      "52 Áo dài · Chỉ tơ": "#fff6d9",
    },
    "bag-tote": { "77 Túi chéo · Vải": "#d89045" },
    "hat-cap": { "70 Mũ lưỡi trai · Vải": "#246e68" },
    "sandals-flipflop": { "16 Giày · Xỏ ngón": "#e36947" },
    hoodie: { "68 Hoodie · Nỉ": "#5b1222" },
    sweatshirt: {
      "65 Thể thao · Thân": "#15524d",
      "66 Thể thao · Tay": "#e7d8b5",
      "67 Thể thao · Sọc": "#c88c17",
    },
    "tee-base": { "25 Base · Vải": "#ede5d4" },
    "scarf-knit": { "78 Khăn len · Len": "#c64956" },
    "hat-khandong": { "71 Khăn đóng · Vải": "#183957" },
    headphones: { "74 Tai nghe · Vỏ": "#6189a2" },
    "hair-original": { "03 Màu tóc": "#914832" },
    "hat-nonla": { "69 Nón lá · Quai": "#cd475f" },
    "hair-bun": { "03 Màu tóc": "#914832" },
    tee: { "24 Tee · Vải": "#ed8826" },
    "hair-fluffy": { "03 Màu tóc": "#914832" },
    "hair-curly": { "03 Màu tóc": "#914832" },
    "hair-wolf": { "03 Màu tóc": "#914832" },
    "watch-classic": { "79 Đồng hồ · Dây": "#703928" },
    "bracelet-jade": { "80 Vòng tay · Ngọc": "#39b88d" },
    "glasses-sun": { "73 Kính râm · Gọng": "#4a2a20" },
    "glasses-luna": { "59 Kính · Gọng": "#b27b43" },
    "pin-polaris": { "62 Ghim · Đá": "#4d9ce6" },
  },
  lift: (s) =>
    s("06 Giày dép") >= 3 ? 0.022 : s("06 Giày dép") > 0 ? 0.014 : 0,
  morphs: {
    base: {
      "Cổ • Bomber": (_, s) =>
        s("04 Áo") === 5 ? 1 : s("04 Áo") >= 1 ? 0.5 : 0,
    },
    tuxedo: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
        ),
      "Cargo · Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Én · Sải Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.max(
              (p.head("mixamorigLeftLeg", 1) -
                p.head("mixamorigLeftUpLeg", 1)) *
                7.22,
              Math.min(
                (p.head("mixamorigLeftFoot", 1) -
                  p.head("mixamorigLeftUpLeg", 1) -
                  0.06) *
                  4.9,
                (p.head("mixamorigLeftFoot", 2) -
                  p.head("mixamorigLeftUpLeg", 2) +
                  0.66) *
                  7.8,
              ),
            ),
          ),
        ),
      "Én · Chạy Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (p.head("mixamorigLeftFoot", 1) -
                p.head("mixamorigLeftUpLeg", 1) -
                0.126) *
                7.4,
              (p.head("mixamorigLeftFoot", 2) -
                p.head("mixamorigLeftUpLeg", 2) +
                0.562) *
                4.54,
            ),
          ),
        ),
      "Én · Tay Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (0.278 -
                1 *
                  (p.head("mixamorigLeftHandThumb3", 0) -
                    p.head("mixamorigHips", 0))) *
                19,
              (p.head("mixamorigLeftHandThumb3", 1) -
                p.head("mixamorigHips", 1) -
                0.041) *
                22,
            ),
          ),
        ),
      "Én · Sải Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.max(
              (p.head("mixamorigRightLeg", 1) -
                p.head("mixamorigRightUpLeg", 1)) *
                7.22,
              Math.min(
                (p.head("mixamorigRightFoot", 1) -
                  p.head("mixamorigRightUpLeg", 1) -
                  0.06) *
                  4.9,
                (p.head("mixamorigRightFoot", 2) -
                  p.head("mixamorigRightUpLeg", 2) +
                  0.66) *
                  7.8,
              ),
            ),
          ),
        ),
      "Én · Chạy Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (p.head("mixamorigRightFoot", 1) -
                p.head("mixamorigRightUpLeg", 1) -
                0.126) *
                7.4,
              (p.head("mixamorigRightFoot", 2) -
                p.head("mixamorigRightUpLeg", 2) +
                0.562) *
                4.54,
            ),
          ),
        ),
      "Én · Tay Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (0.278 -
                -1 *
                  (p.head("mixamorigRightHandThumb3", 0) -
                    p.head("mixamorigHips", 0))) *
                19,
              (p.head("mixamorigRightHandThumb3", 1) -
                p.head("mixamorigHips", 1) -
                0.041) *
                22,
            ),
          ),
        ),
      "Vai · Giơ tay Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (p.head("mixamorigLeftForeArm", 2) -
              p.head("mixamorigLeftArm", 2) +
              0.05) *
              8.3,
          ),
        ),
      "Vai · Giơ tay Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (p.head("mixamorigRightForeArm", 2) -
              p.head("mixamorigRightArm", 2) +
              0.05) *
              8.3,
          ),
        ),
    },
    "bag-backpack": {
      Bag_Backpack_Sweatshirt: (_, s) => s("04 Áo") === 2,
      Bag_Backpack_Hoodie: (_, s) => s("04 Áo") === 3,
      Bag_Backpack_Blazer: (_, s) => s("04 Áo") === 4,
      Bag_Backpack_Bomber: (_, s) => s("04 Áo") === 5,
      Bag_Backpack_Polo: (_, s) => s("04 Áo") === 6,
      Bag_Backpack_Tee_Base: (_, s) => s("04 Áo") === 7,
    },
    shorts: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Gập gối · Left": (p) =>
        Math.min(1, Math.max(0, (p.rotX("mixamorigLeftLeg") - 0.75) / 0.8)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
        ),
      "Gập gối · Right": (p) =>
        Math.min(1, Math.max(0, (p.rotX("mixamorigRightLeg") - 0.75) / 0.8)),
    },
    "wings-angel": {
      "Wings_Angel_Vỗ sin": (p) => Math.sin(0.2 * Math.sin(p.time * 24 * 0.11)),
      "Wings_Angel_Vỗ cos": (p) =>
        1 - Math.cos(0.2 * Math.sin(p.time * 24 * 0.11)),
    },
    "wings-butterfly": {
      "Wings_Butterfly_Vỗ sin": (p) =>
        Math.sin(0.34 * Math.sin(p.time * 24 * 0.17)),
      "Wings_Butterfly_Vỗ cos": (p) =>
        1 - Math.cos(0.34 * Math.sin(p.time * 24 * 0.17)),
    },
    bomber: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
        ),
      "Cargo · Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
    },
    blazer: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
        ),
      "Cargo · Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
    },
    "aodai-hac": {
      "Chừa tay · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (0.248 -
                1 *
                  (p.head("mixamorigLeftHandThumb3", 0) -
                    p.head("mixamorigHips", 0))) *
                20,
              (Math.abs(
                p.head("mixamorigLeftHandThumb3", 1) -
                  p.head("mixamorigHips", 1),
              ) -
                0.07) *
                17,
              (0.96 - p.head("mixamorigLeftHandThumb3", 2)) * 7,
            ),
          ),
        ),
      "Xẻ · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (1 *
              (p.head("mixamorigLeftFoot", 0) -
                p.head("mixamorigLeftUpLeg", 0)) -
              0.092) *
              8.1,
          ),
        ),
      "Chừa tay · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (0.248 -
                -1 *
                  (p.head("mixamorigRightHandThumb3", 0) -
                    p.head("mixamorigHips", 0))) *
                20,
              (Math.abs(
                p.head("mixamorigRightHandThumb3", 1) -
                  p.head("mixamorigHips", 1),
              ) -
                0.07) *
                17,
              (0.96 - p.head("mixamorigRightHandThumb3", 2)) * 7,
            ),
          ),
        ),
      "Xẻ · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (-1 *
              (p.head("mixamorigRightFoot", 0) -
                p.head("mixamorigRightUpLeg", 0)) -
              0.092) *
              8.1,
          ),
        ),
      "Tà trước · Đùi · Left · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigLeftUpLeg", 1) - p.head("mixamorigLeftLeg", 1),
              p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigRightUpLeg", 1) -
                  p.head("mixamorigRightLeg", 1),
                p.head("mixamorigRightUpLeg", 2) -
                  p.head("mixamorigRightLeg", 2),
              ) -
              0.05,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Đùi · Left · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigLeftUpLeg", 1) - p.head("mixamorigLeftLeg", 1),
              p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigRightUpLeg", 1) -
                  p.head("mixamorigRightLeg", 1),
                p.head("mixamorigRightUpLeg", 2) -
                  p.head("mixamorigRightLeg", 2),
              ) -
              0.05,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Ống · Left · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                Math.min(
                  p.head("mixamorigLeftUpLeg", 1),
                  p.head("mixamorigLeftLeg", 1),
                ) - p.head("mixamorigLeftFoot", 1),
              ),
              Math.max(
                0.02,
                p.head("mixamorigLeftLeg", 2) - p.head("mixamorigLeftFoot", 2),
              ),
            ) - 0.12,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  Math.min(
                    p.head("mixamorigRightUpLeg", 1),
                    p.head("mixamorigRightLeg", 1),
                  ) - p.head("mixamorigRightFoot", 1),
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigRightLeg", 2) -
                    p.head("mixamorigRightFoot", 2),
                ),
              ) -
              0.12,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Ống · Left · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                Math.min(
                  p.head("mixamorigLeftUpLeg", 1),
                  p.head("mixamorigLeftLeg", 1),
                ) - p.head("mixamorigLeftFoot", 1),
              ),
              Math.max(
                0.02,
                p.head("mixamorigLeftLeg", 2) - p.head("mixamorigLeftFoot", 2),
              ),
            ) - 0.12,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  Math.min(
                    p.head("mixamorigRightUpLeg", 1),
                    p.head("mixamorigRightLeg", 1),
                  ) - p.head("mixamorigRightFoot", 1),
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigRightLeg", 2) -
                    p.head("mixamorigRightFoot", 2),
                ),
              ) -
              0.12,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Đùi · Right · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigRightUpLeg", 1) - p.head("mixamorigRightLeg", 1),
              p.head("mixamorigRightUpLeg", 2) - p.head("mixamorigRightLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigLeftUpLeg", 1) - p.head("mixamorigLeftLeg", 1),
                p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
              ) -
              0.05,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Đùi · Right · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigRightUpLeg", 1) - p.head("mixamorigRightLeg", 1),
              p.head("mixamorigRightUpLeg", 2) - p.head("mixamorigRightLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigLeftUpLeg", 1) - p.head("mixamorigLeftLeg", 1),
                p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
              ) -
              0.05,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Ống · Right · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                Math.min(
                  p.head("mixamorigRightUpLeg", 1),
                  p.head("mixamorigRightLeg", 1),
                ) - p.head("mixamorigRightFoot", 1),
              ),
              Math.max(
                0.02,
                p.head("mixamorigRightLeg", 2) -
                  p.head("mixamorigRightFoot", 2),
              ),
            ) - 0.12,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  Math.min(
                    p.head("mixamorigLeftUpLeg", 1),
                    p.head("mixamorigLeftLeg", 1),
                  ) - p.head("mixamorigLeftFoot", 1),
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigLeftLeg", 2) -
                    p.head("mixamorigLeftFoot", 2),
                ),
              ) -
              0.12,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà trước · Ống · Right · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                Math.min(
                  p.head("mixamorigRightUpLeg", 1),
                  p.head("mixamorigRightLeg", 1),
                ) - p.head("mixamorigRightFoot", 1),
              ),
              Math.max(
                0.02,
                p.head("mixamorigRightLeg", 2) -
                  p.head("mixamorigRightFoot", 2),
              ),
            ) - 0.12,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  Math.min(
                    p.head("mixamorigLeftUpLeg", 1),
                    p.head("mixamorigLeftLeg", 1),
                  ) - p.head("mixamorigLeftFoot", 1),
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigLeftLeg", 2) -
                    p.head("mixamorigLeftFoot", 2),
                ),
              ) -
              0.12,
          ) +
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Đùi · Left · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigLeftLeg", 1) - p.head("mixamorigLeftUpLeg", 1),
              p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigRightLeg", 1) -
                  p.head("mixamorigRightUpLeg", 1),
                p.head("mixamorigRightUpLeg", 2) -
                  p.head("mixamorigRightLeg", 2),
              ) -
              0.05,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Đùi · Left · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigLeftLeg", 1) - p.head("mixamorigLeftUpLeg", 1),
              p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigRightLeg", 1) -
                  p.head("mixamorigRightUpLeg", 1),
                p.head("mixamorigRightUpLeg", 2) -
                  p.head("mixamorigRightLeg", 2),
              ) -
              0.05,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Ống · Left · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                p.head("mixamorigLeftFoot", 1) -
                  Math.max(
                    p.head("mixamorigLeftUpLeg", 1),
                    p.head("mixamorigLeftLeg", 1),
                  ) -
                  0.008,
              ),
              Math.max(
                0.02,
                p.head("mixamorigLeftLeg", 2) - p.head("mixamorigLeftFoot", 2),
              ),
            ) + 0.03,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  p.head("mixamorigRightFoot", 1) -
                    Math.max(
                      p.head("mixamorigRightUpLeg", 1),
                      p.head("mixamorigRightLeg", 1),
                    ) -
                    0.008,
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigRightLeg", 2) -
                    p.head("mixamorigRightFoot", 2),
                ),
              ) +
              0.03,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Ống · Left · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                p.head("mixamorigLeftFoot", 1) -
                  Math.max(
                    p.head("mixamorigLeftUpLeg", 1),
                    p.head("mixamorigLeftLeg", 1),
                  ) -
                  0.008,
              ),
              Math.max(
                0.02,
                p.head("mixamorigLeftLeg", 2) - p.head("mixamorigLeftFoot", 2),
              ),
            ) + 0.03,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  p.head("mixamorigRightFoot", 1) -
                    Math.max(
                      p.head("mixamorigRightUpLeg", 1),
                      p.head("mixamorigRightLeg", 1),
                    ) -
                    0.008,
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigRightLeg", 2) -
                    p.head("mixamorigRightFoot", 2),
                ),
              ) +
              0.03,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Đùi · Right · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigRightLeg", 1) - p.head("mixamorigRightUpLeg", 1),
              p.head("mixamorigRightUpLeg", 2) - p.head("mixamorigRightLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigLeftLeg", 1) - p.head("mixamorigLeftUpLeg", 1),
                p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
              ) -
              0.05,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Đùi · Right · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              p.head("mixamorigRightLeg", 1) - p.head("mixamorigRightUpLeg", 1),
              p.head("mixamorigRightUpLeg", 2) - p.head("mixamorigRightLeg", 2),
            ) - 0.05,
            0.6 *
              Math.atan2(
                p.head("mixamorigLeftLeg", 1) - p.head("mixamorigLeftUpLeg", 1),
                p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
              ) -
              0.05,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Ống · Right · sin": (p) =>
        Math.sin(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                p.head("mixamorigRightFoot", 1) -
                  Math.max(
                    p.head("mixamorigRightUpLeg", 1),
                    p.head("mixamorigRightLeg", 1),
                  ) -
                  0.008,
              ),
              Math.max(
                0.02,
                p.head("mixamorigRightLeg", 2) -
                  p.head("mixamorigRightFoot", 2),
              ),
            ) + 0.03,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  p.head("mixamorigLeftFoot", 1) -
                    Math.max(
                      p.head("mixamorigLeftUpLeg", 1),
                      p.head("mixamorigLeftLeg", 1),
                    ) -
                    0.008,
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigLeftLeg", 2) -
                    p.head("mixamorigLeftFoot", 2),
                ),
              ) +
              0.03,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
      "Tà sau · Ống · Right · cos": (p) =>
        1 -
        Math.cos(
          Math.max(
            0,
            Math.atan2(
              Math.max(
                0,
                p.head("mixamorigRightFoot", 1) -
                  Math.max(
                    p.head("mixamorigRightUpLeg", 1),
                    p.head("mixamorigRightLeg", 1),
                  ) -
                  0.008,
              ),
              Math.max(
                0.02,
                p.head("mixamorigRightLeg", 2) -
                  p.head("mixamorigRightFoot", 2),
              ),
            ) + 0.03,
            0.6 *
              Math.atan2(
                Math.max(
                  0,
                  p.head("mixamorigLeftFoot", 1) -
                    Math.max(
                      p.head("mixamorigLeftUpLeg", 1),
                      p.head("mixamorigLeftLeg", 1),
                    ) -
                    0.008,
                ),
                Math.max(
                  0.02,
                  p.head("mixamorigLeftLeg", 2) -
                    p.head("mixamorigLeftFoot", 2),
                ),
              ) +
              0.03,
          ) -
            (Math.atan2(
              p.head("mixamorigHips", 1) - p.head("mixamorigSpine", 1),
              p.head("mixamorigSpine", 2) - p.head("mixamorigHips", 2),
            ) -
              0.049),
        ),
    },
    "bag-tote": {
      Bag_Tote_Sweatshirt: (_, s) => s("04 Áo") === 2,
      Bag_Tote_Hoodie: (_, s) => s("04 Áo") === 3,
      Bag_Tote_Blazer: (_, s) => s("04 Áo") === 4,
      Bag_Tote_Bomber: (_, s) => s("04 Áo") === 5,
      Bag_Tote_Polo: (_, s) => s("04 Áo") === 6,
      Bag_Tote_Tee_Base: (_, s) => s("04 Áo") === 7,
    },
    hoodie: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95),
        ),
    },
    sweatshirt: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95),
        ),
    },
    "tee-base": {
      "Ngồi · Left": (p, s) =>
        s("05 Quần") === 1
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Ngồi · Right": (p, s) =>
        s("05 Quần") === 1
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
    },
    "scarf-knit": {
      Scarf_Knit_Sweatshirt: (_, s) => s("04 Áo") === 2,
      Scarf_Knit_Blazer: (_, s) => s("04 Áo") === 4,
      Scarf_Knit_Bomber: (_, s) => s("04 Áo") === 5,
      Scarf_Knit_Polo: (_, s) => s("04 Áo") === 6,
      Scarf_Knit_Tee_Base: (_, s) => s("04 Áo") === 7,
    },
    "hair-original": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
      "Ép · Khăn đóng": (_, s) => s("01 Khăn đóng"),
    },
    "hair-bun": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
      "Ép · Khăn đóng": (_, s) => s("01 Khăn đóng"),
    },
    tee: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95),
        ),
    },
    "hair-fluffy": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
      "Ép · Khăn đóng": (_, s) => s("01 Khăn đóng"),
    },
    "hair-curly": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
      "Ép · Khăn đóng": (_, s) => s("01 Khăn đóng"),
    },
    "hair-wolf": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
      "Ép · Khăn đóng": (_, s) => s("01 Khăn đóng"),
    },
    "watch-classic": {
      Watch_Classic_Sweatshirt: (_, s) => s("04 Áo") === 2,
      Watch_Classic_Hoodie: (_, s) => s("04 Áo") === 3,
      Watch_Classic_Polo: (_, s) => s("04 Áo") === 6,
      Watch_Classic_Tee_Base: (_, s) => s("04 Áo") === 7,
    },
    "bracelet-jade": {
      Bracelet_Jade_Sweatshirt: (_, s) => s("04 Áo") === 2,
      Bracelet_Jade_Hoodie: (_, s) => s("04 Áo") === 3,
      Bracelet_Jade_Polo: (_, s) => s("04 Áo") === 6,
      Bracelet_Jade_Tee_Base: (_, s) => s("04 Áo") === 7,
    },
  },
};
