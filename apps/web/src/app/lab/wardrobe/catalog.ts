import palettes from "@avoria/game-config/wardrobe-palettes.json";
import type { Slots, WardrobeRules } from "./rules";
import { rules as nam } from "./wardrobe-nam.generated";
import { rules as nu } from "./wardrobe-nu.generated";

const SHOES = {
  sneakers: "Sneaker",
  "sneaker-runner": "Runner",
  "sneaker-high": "Cổ cao",
  "sneaker-slipon": "Slip-on",
  "sneaker-court": "Court",
  oxford: "Oxford",
  sandals: "Dép quai ngang",
  "sandals-flipflop": "Dép xỏ ngón",
};
const TOPS = {
  tee: "Áo thun",
  "tee-base": "Thun trơn",
  polo: "Polo",
  sweatshirt: "Thể thao",
  hoodie: "Hoodie",
  bomber: "Bomber",
  blazer: "Blazer",
};
const BOTTOMS = {
  shorts: "Quần đùi",
  cargo: "Túi hộp",
  joggers: "Jogger",
  trousers: "Quần tây",
};

export type SlotName =
  "dress" | "hair" | "top" | "bottom" | "shoes" | "accessory";
export interface SlotInfo {
  slot: SlotName;
  label: string;
  initial: string;
  options: Record<string, string>;
}
export interface Catalog {
  dir: string;
  rules: WardrobeRules;
  slots: SlotInfo[];
}

export const CATALOG: Record<string, Catalog> = {
  Nam: {
    dir: "/models/characters/wardrobe/nam/",
    rules: nam,
    slots: [
      {
        slot: "hair",
        label: "Kiểu tóc",
        initial: "hair-bun",
        options: {
          "hair-original": "Origin",
          "hair-fluffy": "Mái rủ",
          "hair-curly": "Xoăn",
          "hair-wolf": "Layer",
          "hair-bun": "Búi cao",
          "": "Trọc",
        },
      },
      {
        slot: "top",
        label: "Áo",
        initial: "bomber",
        options: {
          ...TOPS,
          tuxedo: "Tuxedo",
          "aodai-hac": "Áo dài Hạc Vân",
          "": "Bỏ áo",
        },
      },
      {
        slot: "bottom",
        label: "Quần",
        initial: "cargo",
        options: { ...BOTTOMS, "": "Bỏ quần" },
      },
      {
        slot: "shoes",
        label: "Giày dép",
        initial: "sneakers",
        options: { ...SHOES, "": "Chân trần" },
      },
      {
        slot: "accessory",
        label: "Phụ kiện",
        initial: "",
        options: {
          "glasses-luna": "Kính Viên Nguyệt",
          "pin-polaris": "Ghim Bắc Đẩu",
        },
      },
    ],
  },
  Nữ: {
    dir: "/models/characters/wardrobe/nu/",
    rules: nu,
    slots: [
      {
        slot: "dress",
        label: "Đầm",
        initial: "dress-galaxy",
        options: { "dress-galaxy": "Đầm Ngân Hà", "": "Áo và quần rời" },
      },
      {
        slot: "hair",
        label: "Kiểu tóc",
        initial: "hair-bun",
        options: {
          "hair-bun": "Búi cao",
          "hair-waves": "Sóng dài",
          "hair-braids": "Tết bím",
          "hair-bob": "Bob",
          "hair-ponytail": "Đuôi ngựa",
          "hair-space-buns": "Hai búi",
          "hair-straight": "Thẳng dài",
          "hair-wolf": "Layer",
        },
      },
      {
        slot: "top",
        label: "Áo",
        initial: "cardigan",
        options: {
          ...TOPS,
          cardigan: "Cardigan",
          "aodai-mai": "Áo dài Mai Xuân",
          "": "Bỏ áo",
        },
      },
      {
        slot: "bottom",
        label: "Quần, váy",
        initial: "skirt-pleated",
        options: {
          "skirt-pleated": "Váy xếp ly",
          ...BOTTOMS,
          "trousers-silk": "Quần lụa",
          "": "Bỏ quần",
        },
      },
      {
        slot: "shoes",
        label: "Giày dép",
        initial: "shoes-stardust",
        options: {
          "shoes-stardust": "Hài Sao Mai",
          "shoes-celeste": "Guốc Dạ Tinh",
          ...SHOES,
          "": "Chân trần",
        },
      },
      {
        slot: "accessory",
        label: "Phụ kiện",
        initial: "",
        options: {
          "glasses-luna": "Kính Viên Nguyệt",
          "tiara-astra": "Miện Tinh Tú",
          "headpiece-mai": "Mấn Mai Xuân",
          "earrings-dew": "Hoa tai Giọt Sương",
        },
      },
    ],
  },
};

export interface Palette {
  id: string;
  name: string;
  colors: Record<string, string>;
}
export const PALETTES = palettes as unknown as Record<string, Palette[]>;

/** Mỗi ô một món, riêng phụ kiện là danh sách cách nhau bởi dấu phẩy. */
export type Outfit = Record<SlotName, string>;

export function initialOutfit({ slots }: Catalog, q: URLSearchParams): Outfit {
  const outfit: Outfit = {
    dress: "",
    hair: "",
    top: "",
    bottom: "",
    shoes: "",
    accessory: "",
  };
  for (const { slot, initial, options } of slots) {
    const value = q.get(slot);
    const known =
      value !== null &&
      value.split(",").every((v) => Object.hasOwn(options, v) || v === "");
    outfit[slot] = known ? value : initial;
  }
  return outfit;
}

export function slotsOf({ rules }: Catalog, files: string[]): Slots {
  const chosen: Record<string, number> = Object.assign(
    {},
    ...files.map((file) => rules.items[file]),
  );
  return (slot) => chosen[slot] ?? 0;
}

/** Phụ kiện dùng được với bộ đang mặc hay không (miện cần búi cao, ghim cần Tuxedo). */
export function fits(catalog: Catalog, files: string[], file: string) {
  return (
    catalog.rules.needs[file]?.(slotsOf(catalog, [...files, file])) ?? true
  );
}

export function wornFiles(catalog: Catalog, outfit: Outfit) {
  const base = [
    outfit.hair,
    outfit.shoes,
    ...(outfit.dress ? [outfit.dress] : [outfit.top, outfit.bottom]),
  ].filter(Boolean);
  const worn = [...base];
  for (const file of outfit.accessory.split(","))
    if (file && fits(catalog, worn, file)) worn.push(file);
  return worn;
}
