// Sinh bởi scripts/export-wardrobe.py, không sửa tay.
import type { WardrobeRules } from "./rules";

export const rules: WardrobeRules = {
  items: {
    "sneaker-runner": { "06 Giày dép": 1 },
    "sneaker-court": { "06 Giày dép": 10 },
    sneakers: { "06 Giày dép": 6 },
    "sneaker-high": { "06 Giày dép": 8 },
    oxford: { "06 Giày dép": 7 },
    cargo: { "05 Quần": 2 },
    joggers: { "05 Quần": 5 },
    trousers: { "05 Quần": 6 },
    "dress-galaxy": { "04 Đầm · Ngân Hà": 1 },
    "sneaker-slipon": { "06 Giày dép": 9 },
    "bag-backpack": { "01 Ba lô": 1 },
    "hair-wolf": { "01 Tóc": 7 },
    "trousers-silk": { "05 Quần": 4 },
    sandals: { "06 Giày dép": 4 },
    "hair-waves": { "01 Tóc": 2 },
    "hair-bob": { "01 Tóc": 1 },
    shorts: { "05 Quần": 1 },
    "hair-bun": { "01 Tóc": 3 },
    "wings-angel": { "01 Cánh thiên thần": 1 },
    polo: { "04 Áo": 2 },
    cardigan: { "04 Áo": 6 },
    "wings-butterfly": { "01 Cánh bướm": 1 },
    "hair-space-buns": { "01 Tóc": 8 },
    "hair-braids": { "01 Tóc": 6 },
    bomber: { "04 Áo": 5 },
    blazer: { "04 Áo": 4 },
    "hair-ponytail": { "01 Tóc": 5 },
    "aodai-mai": { "04 Áo": 7 },
    "hair-straight": { "01 Tóc": 4 },
    "bag-tote": { "01 Túi chéo": 1 },
    "skirt-pleated": { "05 Quần": 3 },
    "hat-cap": { "01 Mũ lưỡi trai": 1 },
    "sandals-flipflop": { "06 Giày dép": 5 },
    hoodie: { "04 Áo": 9 },
    sweatshirt: { "04 Áo": 8 },
    "shoes-celeste": { "06 Giày dép": 3 },
    "tiara-astra": { "01 Miện · Tinh Tú": 1 },
    "tee-base": { "04 Áo": 3 },
    "scarf-knit": { "01 Khăn len": 1 },
    "shoes-stardust": { "06 Giày dép": 2 },
    headphones: { "01 Tai nghe": 1 },
    "headpiece-mai": { "01 Mấn · Mai Xuân": 1 },
    "hat-nonla": { "01 Nón lá": 1 },
    tee: { "04 Áo": 1 },
    "watch-classic": { "01 Đồng hồ": 1 },
    "bracelet-jade": { "01 Vòng tay": 1 },
    "glasses-sun": { "01 Kính râm": 1 },
    "bow-ribbon": { "01 Nơ tóc": 1 },
    "glasses-luna": { "01 Kính · Viên Nguyệt": 1 },
    "earrings-dew": { "01 Hoa tai · Giọt Sương": 1 },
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
          s("04 Áo") !== 8 &&
          s("04 Áo") !== 9) ||
        s("04 Đầm · Ngân Hà")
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
          s("04 Áo") !== 8 &&
          s("04 Áo") !== 9) ||
        s("04 Đầm · Ngân Hà")
      ),
    "tiara-astra": (s) =>
      !(!s("01 Miện · Tinh Tú") || s("01 Tóc") !== 3 || s("01 Mấn · Mai Xuân")),
    "scarf-knit": (s) =>
      !(
        !s("01 Khăn len") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 4 &&
          s("04 Áo") !== 5 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 8) ||
        s("04 Đầm · Ngân Hà")
      ),
    "headpiece-mai": (s) => !(s("01 Tóc") !== 3 || !s("01 Mấn · Mai Xuân")),
    "watch-classic": (s) =>
      !(
        !s("01 Đồng hồ") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 4 &&
          s("04 Áo") !== 5 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 8 &&
          s("04 Áo") !== 9) ||
        s("04 Đầm · Ngân Hà")
      ),
    "bracelet-jade": (s) =>
      !(
        !s("01 Vòng tay") ||
        (s("04 Áo") !== 1 &&
          s("04 Áo") !== 2 &&
          s("04 Áo") !== 3 &&
          s("04 Áo") !== 4 &&
          s("04 Áo") !== 5 &&
          s("04 Áo") !== 6 &&
          s("04 Áo") !== 8 &&
          s("04 Áo") !== 9) ||
        s("04 Đầm · Ngân Hà")
      ),
  },
  // Thứ tự trùng số bit trong thuộc tính _hide của base.glb
  hide: [
    (s) => s("04 Áo") === 2 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Polo
    (s) =>
      (s("05 Quần") === 2 || (4 <= s("05 Quần") && s("05 Quần") <= 6)) &&
      !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Cargo
    (s) => s("04 Áo") === 1 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Tee
    (s) => s("04 Áo") === 3 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Base
    (s) => s("05 Quần") === 1 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Kaki
    (s) =>
      ((4 <= s("04 Áo") && s("04 Áo") <= 5) ||
        (7 <= s("04 Áo") && s("04 Áo") <= 8)) &&
      !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới áo khoác
    (s) => s("04 Áo") === 9 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Hoodie
    (s) => s("05 Quần") === 3 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới váy
    (s) => s("04 Áo") === 6 && !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới Cardigan
    (s) =>
      ((s("05 Quần") === 3 && s("04 Áo") > 0) ||
        (s("04 Áo") === 6 && s("05 Quần") > 0)) &&
      !s("04 Đầm · Ngân Hà"), // Base_Female Ẩn eo khi phối váy hoặc Cardigan
    (s) => s("04 Đầm · Ngân Hà"), // Base_Female Ẩn dưới đầm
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
    "dress-galaxy": {
      "42 Đầm · Satin": "#19295e",
      "43 Đầm · Tà phủ": "#7563bc",
      "44 Đầm · Lụa": "#bcdafe",
      "45 Đầm · Thêu": "#ffcf74",
      "46 Đầm · Đá": "#138cba",
    },
    "sneaker-slipon": { "21 Giày · Slip-on": "#41486c" },
    "bag-backpack": { "76 Ba lô · Vải": "#468782" },
    "hair-wolf": { "03 Màu tóc": "#4e2d21" },
    "trousers-silk": { "53 Quần · Lụa": "#ffefd2" },
    sandals: { "15 Giày · Sục": "#e8a434" },
    "hair-waves": { "03 Màu tóc": "#4e2d21" },
    "hair-bob": { "03 Màu tóc": "#4e2d21" },
    shorts: { "11 Quần · Kaki": "#a67942" },
    "hair-bun": { "03 Màu tóc": "#4e2d21" },
    "wings-angel": { "81 Cánh thiên thần · Lông": "#f6efe2" },
    polo: {
      "07 Polo · Thân": "#f6ead2",
      "08 Polo · Cổ": "#124b48",
      "09 Polo · Bo tay": "#124b48",
      "10 Polo · Viền": "#e9a749",
    },
    cardigan: {
      "38 Cardigan · Len": "#c97773",
      "39 Cardigan · Bo": "#ad5559",
      "40 Cardigan · Áo trong": "#ffefda",
      "41 Cardigan · Nhụy": "#e7a448",
    },
    "wings-butterfly": { "82 Cánh bướm · Màu": "#5fa8dc" },
    "hair-space-buns": { "03 Màu tóc": "#4e2d21" },
    "hair-braids": { "03 Màu tóc": "#4e2d21" },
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
    "hair-ponytail": { "03 Màu tóc": "#4e2d21" },
    "aodai-mai": {
      "49 Áo dài · Thân": "#b70924",
      "50 Áo dài · Tà": "#710731",
      "51 Áo dài · Chỉ kim": "#ffbf32",
      "52 Áo dài · Chỉ tơ": "#fff6d9",
    },
    "hair-straight": { "03 Màu tóc": "#4e2d21" },
    "bag-tote": { "77 Túi chéo · Vải": "#d89045" },
    "skirt-pleated": { "36 Váy · Vải": "#35465d", "37 Váy · Viền": "#f0d6b3" },
    "hat-cap": { "70 Mũ lưỡi trai · Vải": "#246e68" },
    "sandals-flipflop": { "16 Giày · Xỏ ngón": "#e36947" },
    hoodie: { "68 Hoodie · Nỉ": "#5b1222" },
    sweatshirt: {
      "65 Thể thao · Thân": "#15524d",
      "66 Thể thao · Tay": "#e7d8b5",
      "67 Thể thao · Sọc": "#c88c17",
    },
    "shoes-celeste": {
      "63 Dạ Tinh · Satin": "#293b78",
      "64 Dạ Tinh · Đá": "#5fc5fd",
    },
    "tiara-astra": { "60 Miện · Đá": "#387bcd" },
    "tee-base": { "25 Base · Vải": "#ede5d4" },
    "scarf-knit": { "78 Khăn len · Len": "#c64956" },
    "shoes-stardust": { "47 Hài · Satin": "#990e29", "48 Hài · Nơ": "#ffdf9b" },
    headphones: { "74 Tai nghe · Vỏ": "#6189a2" },
    "headpiece-mai": {
      "49 Áo dài · Thân": "#b70924",
      "50 Áo dài · Tà": "#710731",
      "51 Áo dài · Chỉ kim": "#ffbf32",
      "52 Áo dài · Chỉ tơ": "#fff6d9",
    },
    "hat-nonla": { "69 Nón lá · Quai": "#cd475f" },
    tee: { "24 Tee · Vải": "#ed8826" },
    "watch-classic": { "79 Đồng hồ · Dây": "#703928" },
    "bracelet-jade": { "80 Vòng tay · Ngọc": "#39b88d" },
    "glasses-sun": { "73 Kính râm · Gọng": "#4a2a20" },
    "bow-ribbon": { "72 Nơ tóc · Lụa": "#ce3b58" },
    "glasses-luna": { "59 Kính · Gọng": "#b27b43" },
    "earrings-dew": { "61 Hoa tai · Đá": "#c52332" },
  },
  lift: (s) =>
    s("06 Giày dép") === 10
      ? 0.022
      : s("06 Giày dép") === 9
        ? 0.022
        : s("06 Giày dép") === 8
          ? 0.022
          : s("06 Giày dép") === 7
            ? 0.022
            : s("06 Giày dép") === 6
              ? 0.022
              : s("06 Giày dép") === 5
                ? 0.0144
                : s("06 Giày dép") === 4
                  ? 0.014
                  : s("06 Giày dép") === 3
                    ? 0.047
                    : s("06 Giày dép") === 2
                      ? 0.047
                      : s("06 Giày dép") === 1
                        ? 0.022
                        : 0,
  morphs: {
    base: {
      "Guốc · Dốc bàn chân": (_, s) =>
        s("06 Giày dép") === 2 || s("06 Giày dép") === 3,
    },
    "dress-galaxy": {
      "Gấu · Bước": (p) =>
        Math.min(1, Math.max(0, (0.865 - p.head("mixamorigHips", 2)) * 13.6)),
      "Đùi · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.max(
              (p.head("mixamorigLeftUpLeg", 1) -
                p.head("mixamorigLeftLeg", 1) -
                0.064) *
                3.65,
              (p.head("mixamorigLeftLeg", 2) -
                p.head("mixamorigLeftUpLeg", 2) +
                0.27) *
                3.7,
            ),
          ),
        ),
      "Đuôi · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (p.head("mixamorigLeftFoot", 1) -
              p.head("mixamorigLeftUpLeg", 1) -
              0.118) *
              2.54,
          ),
        ),
      "Sườn · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (1 *
              (p.head("mixamorigLeftFoot", 0) -
                p.head("mixamorigLeftUpLeg", 0)) -
              0.187) *
              4.9,
          ),
        ),
      "Bước · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (p.head("mixamorigLeftUpLeg", 1) -
              p.head("mixamorigLeftFoot", 1) -
              0.102) *
              4.9,
          ),
        ),
      "Drapé · Left": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (0.413 -
                1 *
                  (p.head("mixamorigLeftHandPinky3", 0) -
                    p.head("mixamorigHips", 0))) *
                9.2,
              (0.305 -
                Math.abs(
                  p.head("mixamorigLeftHandPinky3", 1) -
                    p.head("mixamorigHips", 1),
                )) *
                8,
              (1.02 - p.head("mixamorigLeftHandPinky3", 2)) * 6,
            ),
          ),
        ),
      "Đùi · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.max(
              (p.head("mixamorigRightUpLeg", 1) -
                p.head("mixamorigRightLeg", 1) -
                0.064) *
                3.65,
              (p.head("mixamorigRightLeg", 2) -
                p.head("mixamorigRightUpLeg", 2) +
                0.27) *
                3.7,
            ),
          ),
        ),
      "Đuôi · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (p.head("mixamorigRightFoot", 1) -
              p.head("mixamorigRightUpLeg", 1) -
              0.118) *
              2.54,
          ),
        ),
      "Sườn · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (-1 *
              (p.head("mixamorigRightFoot", 0) -
                p.head("mixamorigRightUpLeg", 0)) -
              0.187) *
              4.9,
          ),
        ),
      "Bước · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            (p.head("mixamorigRightUpLeg", 1) -
              p.head("mixamorigRightFoot", 1) -
              0.102) *
              4.9,
          ),
        ),
      "Drapé · Right": (p) =>
        Math.min(
          1,
          Math.max(
            0,
            Math.min(
              (0.413 -
                -1 *
                  (p.head("mixamorigRightHandPinky3", 0) -
                    p.head("mixamorigHips", 0))) *
                9.2,
              (0.305 -
                Math.abs(
                  p.head("mixamorigRightHandPinky3", 1) -
                    p.head("mixamorigHips", 1),
                )) *
                8,
              (1.02 - p.head("mixamorigRightHandPinky3", 2)) * 6,
            ),
          ),
        ),
    },
    "bag-backpack": {
      Bag_Backpack_Polo: (_, s) => s("04 Áo") === 2,
      Bag_Backpack_Tee_Base: (_, s) => s("04 Áo") === 3,
      Bag_Backpack_Blazer: (_, s) => s("04 Áo") === 4,
      Bag_Backpack_Bomber: (_, s) => s("04 Áo") === 5,
      Bag_Backpack_Cardigan: (_, s) => s("04 Áo") === 6,
      Bag_Backpack_Sweatshirt: (_, s) => s("04 Áo") === 8,
      Bag_Backpack_Hoodie: (_, s) => s("04 Áo") === 9,
    },
    "hair-wolf": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    "hair-waves": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    "hair-bob": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    shorts: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
        ),
    },
    "hair-bun": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    "wings-angel": {
      "Wings_Angel_Vỗ sin": (p) => Math.sin(0.2 * Math.sin(p.time * 24 * 0.11)),
      "Wings_Angel_Vỗ cos": (p) =>
        1 - Math.cos(0.2 * Math.sin(p.time * 24 * 0.11)),
    },
    polo: {
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95),
        ),
    },
    cardigan: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 2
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
        s("05 Quần") === 2
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
    },
    "wings-butterfly": {
      "Wings_Butterfly_Vỗ sin": (p) =>
        Math.sin(0.34 * Math.sin(p.time * 24 * 0.17)),
      "Wings_Butterfly_Vỗ cos": (p) =>
        1 - Math.cos(0.34 * Math.sin(p.time * 24 * 0.17)),
    },
    "hair-space-buns": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    "hair-braids": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    bomber: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 2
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
        s("05 Quần") === 2
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
    },
    blazer: {
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 2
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
        s("05 Quần") === 2
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
    },
    "hair-ponytail": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    "aodai-mai": {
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
              0.197),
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
                  0.024,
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
                    0.024,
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
              0.197),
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
                  0.024,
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
                    0.024,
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
              0.197),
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
              0.197),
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
              0.197),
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
                  0.024,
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
                    0.024,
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
              0.197),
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
                  0.024,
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
                    0.024,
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
              0.197),
        ),
    },
    "hair-straight": {
      "Ép · Nón lá": (_, s) => s("01 Nón lá"),
      "Ép · Mũ lưỡi trai": (_, s) => s("01 Mũ lưỡi trai"),
      "Ép · Tai nghe": (_, s) => s("01 Tai nghe"),
    },
    "bag-tote": {
      Bag_Tote_Polo: (_, s) => s("04 Áo") === 2,
      Bag_Tote_Tee_Base: (_, s) => s("04 Áo") === 3,
      Bag_Tote_Blazer: (_, s) => s("04 Áo") === 4,
      Bag_Tote_Bomber: (_, s) => s("04 Áo") === 5,
      Bag_Tote_Cardigan: (_, s) => s("04 Áo") === 6,
      Bag_Tote_Sweatshirt: (_, s) => s("04 Áo") === 8,
      Bag_Tote_Hoodie: (_, s) => s("04 Áo") === 9,
    },
    "skirt-pleated": {
      "Váy · Đùi Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.53) / 1.01)),
      "Váy · Gối Left": (p) =>
        Math.min(1, Math.max(0, (p.rotX("mixamorigLeftLeg") - 0.35) / 1.19)),
      "Váy · Đùi Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.53) / 1.01),
        ),
      "Váy · Gối Right": (p) =>
        Math.min(1, Math.max(0, (p.rotX("mixamorigRightLeg") - 0.35) / 1.19)),
    },
    hoodie: {
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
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
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
      "Cargo · Left": (p, s) =>
        s("05 Quần") === 2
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
        s("05 Quần") === 2
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
            )
          : 0,
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
    },
    "tee-base": {
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95),
        ),
    },
    "scarf-knit": {
      Scarf_Knit_Polo: (_, s) => s("04 Áo") === 2,
      Scarf_Knit_Tee_Base: (_, s) => s("04 Áo") === 3,
      Scarf_Knit_Blazer: (_, s) => s("04 Áo") === 4,
      Scarf_Knit_Bomber: (_, s) => s("04 Áo") === 5,
      Scarf_Knit_Cardigan: (_, s) => s("04 Áo") === 6,
      Scarf_Knit_Sweatshirt: (_, s) => s("04 Áo") === 8,
    },
    tee: {
      "Váy · Đùi Left": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Váy · Đùi Right": (p, s) =>
        s("05 Quần") === 3
          ? Math.min(
              1,
              Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
            )
          : 0,
      "Ngồi · Left": (p) =>
        Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
      "Ngồi · Right": (p) =>
        Math.min(
          1,
          Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95),
        ),
    },
    "watch-classic": {
      Watch_Classic_Polo: (_, s) => s("04 Áo") === 2,
      Watch_Classic_Tee_Base: (_, s) => s("04 Áo") === 3,
      Watch_Classic_Blazer: (_, s) => s("04 Áo") === 4,
      Watch_Classic_Bomber: (_, s) => s("04 Áo") === 5,
      Watch_Classic_Cardigan: (_, s) => s("04 Áo") === 6,
      Watch_Classic_Sweatshirt: (_, s) => s("04 Áo") === 8,
      Watch_Classic_Hoodie: (_, s) => s("04 Áo") === 9,
    },
    "bracelet-jade": {
      Bracelet_Jade_Polo: (_, s) => s("04 Áo") === 2,
      Bracelet_Jade_Tee_Base: (_, s) => s("04 Áo") === 3,
      Bracelet_Jade_Blazer: (_, s) => s("04 Áo") === 4,
      Bracelet_Jade_Bomber: (_, s) => s("04 Áo") === 5,
      Bracelet_Jade_Cardigan: (_, s) => s("04 Áo") === 6,
      Bracelet_Jade_Sweatshirt: (_, s) => s("04 Áo") === 8,
      Bracelet_Jade_Hoodie: (_, s) => s("04 Áo") === 9,
    },
    "bow-ribbon": {
      Bow_Ribbon_Hair2: (_, s) => s("01 Tóc") === 2,
      Bow_Ribbon_Hair3: (_, s) => s("01 Tóc") === 3,
      Bow_Ribbon_Hair4: (_, s) => s("01 Tóc") === 4,
      Bow_Ribbon_Hair5: (_, s) => s("01 Tóc") === 5,
      Bow_Ribbon_Hair6: (_, s) => s("01 Tóc") === 6,
      Bow_Ribbon_Hair7: (_, s) => s("01 Tóc") === 7,
      Bow_Ribbon_Hair8: (_, s) => s("01 Tóc") === 8,
    },
  },
};
