// Sinh bởi scripts/export-wardrobe-female.py, không sửa tay.
export interface Pose {
  head(bone: string, axis: number): number;
  rotX(bone: string): number;
}
export type Slots = Record<
  "04 Áo" | "05 Quần" | "04 Đầm · Ngân Hà" | "06 Giày dép",
  number
>;
type Driver = (p: Pose, s: Slots) => number | boolean;

export const FEMALE_SLOTS: Record<string, Partial<Slots>> = {
  tee: { "04 Áo": 1 },
  polo: { "04 Áo": 2 },
  "tee-base": { "04 Áo": 3 },
  blazer: { "04 Áo": 4 },
  bomber: { "04 Áo": 5 },
  cardigan: { "04 Áo": 6 },
  "ao-dai-mai": { "04 Áo": 7 },
  sweatshirt: { "04 Áo": 8 },
  hoodie: { "04 Áo": 9 },
  "dress-galaxy": { "04 Đầm · Ngân Hà": 1 },
  shorts: { "05 Quần": 1 },
  cargo: { "05 Quần": 2 },
  "skirt-pleated": { "05 Quần": 3 },
  "trousers-silk": { "05 Quần": 4 },
  joggers: { "05 Quần": 5 },
  trousers: { "05 Quần": 6 },
  "shoes-stardust": { "06 Giày dép": 2 },
  "shoes-celeste": { "06 Giày dép": 3 },
  runner: { "06 Giày dép": 1 },
  sandals: { "06 Giày dép": 4 },
  flipflop: { "06 Giày dép": 5 },
  sneakers: { "06 Giày dép": 6 },
  oxford: { "06 Giày dép": 7 },
};

// Thứ tự trùng số bit trong thuộc tính _hide của base-female.glb
export const FEMALE_HIDE: ((s: Slots) => unknown)[] = [
  (s) => s["04 Áo"] === 2 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới Polo
  (s) =>
    (s["05 Quần"] === 2 || (4 <= s["05 Quần"] && s["05 Quần"] <= 6)) &&
    !s["04 Đầm · Ngân Hà"], // Ẩn dưới Cargo
  (s) => s["04 Áo"] === 1 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới Tee
  (s) => s["04 Áo"] === 3 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới Base
  (s) => s["05 Quần"] === 1 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới Kaki
  (s) =>
    ((4 <= s["04 Áo"] && s["04 Áo"] <= 5) ||
      (7 <= s["04 Áo"] && s["04 Áo"] <= 8)) &&
    !s["04 Đầm · Ngân Hà"], // Ẩn dưới áo khoác
  (s) => s["04 Áo"] === 9 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới Hoodie
  (s) => s["05 Quần"] === 3 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới váy
  (s) => s["04 Áo"] === 6 && !s["04 Đầm · Ngân Hà"], // Ẩn dưới Cardigan
  (s) =>
    ((s["05 Quần"] === 3 && s["04 Áo"] > 0) ||
      (s["04 Áo"] === 6 && s["05 Quần"] > 0)) &&
    !s["04 Đầm · Ngân Hà"], // Ẩn eo khi phối váy hoặc Cardigan
  (s) => s["04 Đầm · Ngân Hà"], // Ẩn dưới đầm
];

export const femaleLift = (s: Slots) =>
  s["06 Giày dép"] === 10
    ? 0.022
    : s["06 Giày dép"] === 9
      ? 0.022
      : s["06 Giày dép"] === 8
        ? 0.022
        : s["06 Giày dép"] === 7
          ? 0.022
          : s["06 Giày dép"] === 6
            ? 0.022
            : s["06 Giày dép"] === 5
              ? 0.0144
              : s["06 Giày dép"] === 4
                ? 0.014
                : s["06 Giày dép"] === 3
                  ? 0.047
                  : s["06 Giày dép"] === 2
                    ? 0.047
                    : s["06 Giày dép"] === 1
                      ? 0.022
                      : 0;

export const FEMALE_MORPHS: Record<string, Record<string, Driver>> = {
  "base-female": {
    "Guốc · Dốc bàn chân": (_, s) =>
      s["06 Giày dép"] === 2 || s["06 Giày dép"] === 3,
  },
  tee: {
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95)),
  },
  polo: {
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95)),
  },
  "tee-base": {
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95)),
  },
  blazer: {
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
    "Cargo · Left": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96)),
    "Cargo · Right": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
  },
  bomber: {
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
    "Cargo · Left": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96)),
    "Cargo · Right": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
  },
  cardigan: {
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
    "Cargo · Left": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96)),
    "Cargo · Right": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
  },
  "ao-dai-mai": {
    "Tà trước · Bước": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          Math.max(
            Math.atan2(
              p.head("mixamorigLeftUpLeg", 1) - p.head("mixamorigLeftLeg", 1),
              p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
            ),
            Math.atan2(
              p.head("mixamorigRightUpLeg", 1) - p.head("mixamorigRightLeg", 1),
              p.head("mixamorigRightUpLeg", 2) - p.head("mixamorigRightLeg", 2),
            ),
          ) / 0.747,
        ),
      ),
    "Tà trước · Ngồi": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          (Math.max(
            Math.atan2(
              p.head("mixamorigLeftUpLeg", 1) - p.head("mixamorigLeftLeg", 1),
              p.head("mixamorigLeftUpLeg", 2) - p.head("mixamorigLeftLeg", 2),
            ),
            Math.atan2(
              p.head("mixamorigRightUpLeg", 1) - p.head("mixamorigRightLeg", 1),
              p.head("mixamorigRightUpLeg", 2) - p.head("mixamorigRightLeg", 2),
            ),
          ) -
            0.747) /
            0.824,
        ),
      ),
    "Tà trước · Vươn chân": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          Math.max(
            p.head("mixamorigLeftLeg", 1) - p.head("mixamorigLeftFoot", 1),
            p.head("mixamorigRightLeg", 1) - p.head("mixamorigRightFoot", 1),
          ) * 3.2,
        ),
      ),
    "Tà sau · Bước": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          Math.max(
            p.head("mixamorigLeftLeg", 1) - p.head("mixamorigLeftUpLeg", 1),
            p.head("mixamorigRightLeg", 1) - p.head("mixamorigRightUpLeg", 1),
          ) * 6.4,
        ),
      ),
    "Tà sau · Gót": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          Math.min(
            1,
            Math.max(
              0,
              (Math.max(
                p.head("mixamorigLeftFoot", 1) -
                  p.head("mixamorigLeftUpLeg", 1),
                p.head("mixamorigRightFoot", 1) -
                  p.head("mixamorigRightUpLeg", 1),
              ) -
                0.051) *
                2.8,
            ),
          ) *
            (1 -
              Math.min(
                1,
                Math.max(
                  0,
                  Math.min(
                    (0.525 -
                      p.head("mixamorigLeftUpLeg", 2) +
                      p.head("mixamorigLeftFoot", 2)) *
                      3.74,
                    (p.head("mixamorigLeftFoot", 1) -
                      p.head("mixamorigLeftUpLeg", 1) -
                      0.07) *
                      5,
                  ),
                  Math.min(
                    (0.525 -
                      p.head("mixamorigRightUpLeg", 2) +
                      p.head("mixamorigRightFoot", 2)) *
                      3.74,
                    (p.head("mixamorigRightFoot", 1) -
                      p.head("mixamorigRightUpLeg", 1) -
                      0.07) *
                      5,
                  ),
                ),
              )),
        ),
      ),
    "Tà sau · Chạy": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          Math.min(
            1,
            Math.max(
              0,
              Math.min(
                (0.525 -
                  p.head("mixamorigLeftUpLeg", 2) +
                  p.head("mixamorigLeftFoot", 2)) *
                  3.74,
                (p.head("mixamorigLeftFoot", 1) -
                  p.head("mixamorigLeftUpLeg", 1) -
                  0.07) *
                  5,
              ),
              Math.min(
                (0.525 -
                  p.head("mixamorigRightUpLeg", 2) +
                  p.head("mixamorigRightFoot", 2)) *
                  3.74,
                (p.head("mixamorigRightFoot", 1) -
                  p.head("mixamorigRightUpLeg", 1) -
                  0.07) *
                  5,
              ),
            ),
          ),
        ),
      ),
    "Xẻ · Left": (p) =>
      Math.min(
        1,
        Math.max(
          0,
          (1 *
            (p.head("mixamorigLeftFoot", 0) - p.head("mixamorigLeftUpLeg", 0)) -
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
  },
  sweatshirt: {
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
    "Cargo · Left": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96)),
    "Cargo · Right": (p, s) =>
      s["05 Quần"] === 2
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96),
          )
        : 0,
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
  },
  hoodie: {
    "Váy · Đùi Left": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Váy · Đùi Right": (p, s) =>
      s["05 Quần"] === 3
        ? Math.min(
            1,
            Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.39) / 1.15),
          )
        : 0,
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.35) / 0.95)),
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.35) / 0.95)),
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
            (p.head("mixamorigLeftFoot", 0) - p.head("mixamorigLeftUpLeg", 0)) -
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
  shorts: {
    "Ngồi · Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.59) / 0.96)),
    "Ngồi · Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.59) / 0.96)),
  },
  "skirt-pleated": {
    "Váy · Đùi Left": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigLeftUpLeg") - 0.53) / 1.01)),
    "Váy · Gối Left": (p) =>
      Math.min(1, Math.max(0, (p.rotX("mixamorigLeftLeg") - 0.35) / 1.19)),
    "Váy · Đùi Right": (p) =>
      Math.min(1, Math.max(0, (-p.rotX("mixamorigRightUpLeg") - 0.53) / 1.01)),
    "Váy · Gối Right": (p) =>
      Math.min(1, Math.max(0, (p.rotX("mixamorigRightLeg") - 0.35) / 1.19)),
  },
};
