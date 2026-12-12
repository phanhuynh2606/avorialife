import type { VehicleDef } from "./world";

export const PLATE_CAPACITY = 100_000;
const bikeSeries = (base: string) =>
  Array.from({ length: 9 }, (_, i) => "29-" + base + (i + 1));
const SERIES = {
  bicycle: [],
  ebike: bikeSeries("MĐ"),
  electric: bikeSeries("E"),
  motorbike: bikeSeries("H"),
  car: Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (letter) => "30" + letter),
};

export function plateSeries(def: VehicleDef) {
  return SERIES[
    def.kind === "motorbike" && def.energy === "electric"
      ? "electric"
      : def.kind
  ];
}

export function formatPlate(prefix?: string | null, number?: string | null) {
  return prefix && number
    ? prefix + " " + number.slice(0, 3) + "." + number.slice(3)
    : undefined;
}

// Also enforced by the partial unique index vehicle_plate_exclusive.
export const EXCLUSIVE_PLATE_ENDING = /([0-9])\1{3}$/;
export const EXCLUSIVE_PLATE_NUMBERS = ["12345", "56789", "68686", "86868"];

export function isExclusivePlate(number: string) {
  return (
    EXCLUSIVE_PLATE_ENDING.test(number) ||
    EXCLUSIVE_PLATE_NUMBERS.includes(number)
  );
}

const RARITIES = [
  "Thường",
  "Đẹp",
  "Hiếm",
  "Quý",
  "Sử thi",
  "Huyền thoại",
  "Thần thoại",
];
const SUFFIXES: Record<string, [number, string]> = {
  "16": [1, "Nhất lộc"],
  "18": [1, "Nhất phát"],
  "19": [1, "Nhất cửu"],
  "23": [1, "Mãi tài"],
  "26": [1, "Mãi lộc"],
  "28": [1, "Mãi phát"],
  "36": [1, "Tài lộc"],
  "38": [1, "Ông địa nhỏ · Tài phát"],
  "39": [1, "Thần tài nhỏ"],
  "56": [1, "Trường lộc"],
  "58": [1, "Trường phát"],
  "66": [2, "Song lộc"],
  "68": [1, "Lộc phát"],
  "78": [2, "Ông địa lớn"],
  "79": [2, "Thần tài lớn"],
  "86": [1, "Phát lộc"],
  "88": [2, "Song phát"],
  "99": [2, "Song cửu"],
  "168": [2, "Nhất lộc phát"],
  "186": [2, "Nhất phát lộc"],
  "268": [2, "Mãi lộc phát"],
  "286": [2, "Mãi phát lộc"],
  "368": [2, "Tài lộc phát"],
  "386": [2, "Tài phát lộc"],
  "568": [2, "Sinh lộc phát"],
  "686": [2, "Lộc phát lộc"],
  "868": [2, "Phát lộc phát"],
  "678": [2, "San bằng tất cả"],
  "789": [2, "Tiến tới đỉnh cao"],
  "1368": [3, "Nhất tài lộc phát"],
  "1568": [3, "Nhất sinh lộc phát"],
  "2368": [3, "Mãi tài lộc phát"],
  "3979": [4, "Thần tài hội tụ"],
  "3878": [4, "Ông địa hội tụ"],
  "6868": [4, "Lộc phát kép"],
  "8686": [4, "Phát lộc kép"],
  "6688": [4, "Song lộc song phát"],
  "8866": [4, "Song phát song lộc"],
  "4078": [3, "Bốn mùa không thất bát"],
  "1102": [3, "Độc nhất vô nhị"],
  "2204": [3, "Mãi mãi không chết"],
  "8386": [4, "Phát tài phát lộc"],
  "7979": [4, "Thần tài kép"],
  "3838": [3, "Ông địa kép"],
  "8989": [3, "Trường cửu kép"],
  "1818": [3, "Nhất phát kép"],
  "13688": [5, "Nhất tài lộc song phát"],
  "16868": [5, "Nhất lộc phát kép"],
  "36868": [5, "Tài lộc phát kép"],
  "56789": [6, "Rồng bay"],
  "98765": [5, "Lùi từ đỉnh"],
  "68686": [5, "Gánh lộc phát"],
  "86868": [5, "Gánh phát lộc"],
  "79797": [5, "Gánh thần tài"],
  "98989": [5, "Gánh trường cửu"],
  "00520": [3, "Anh yêu em"],
  "00521": [3, "Em yêu anh"],
  "01314": [3, "Trọn đời trọn kiếp"],
  "52013": [4, "Tình yêu vĩnh cửu"],
  "52099": [4, "Yêu mãi mãi"],
  "52020": [4, "Tình yêu đôi lứa"],
  "21402": [3, "Valentine"],
  "02009": [3, "Quốc khánh"],
  "03004": [3, "Ngày thống nhất"],
  "00001": [6, "Số đầu tiên"],
  "31415": [5, "Số π"],
  "11235": [5, "Fibonacci"],
  "02468": [5, "Tiến chẵn"],
  "13579": [5, "Tiến lẻ"],
  "86420": [4, "Lùi chẵn"],
  "97531": [4, "Lùi lẻ"],
};

export function describePlate(plate: string) {
  const n = plate.slice(-6).replace(".", "");
  const digits = Array.from(n, Number);
  const tags: [number, string][] = [];
  for (let i = 0; i <= 3; i++) {
    const match = SUFFIXES[n.slice(i)];
    if (match) tags.push(match);
  }
  const last = n.slice(-1);
  if (/^(\d)\1{4}$/.test(n))
    tags.push(["689".includes(last) ? 6 : 5, "Ngũ quý " + last]);
  else if (/(\d)\1{3}$/.test(n)) tags.push([4, "Tứ quý " + last]);
  else if (/(\d)\1{2}$/.test(n)) tags.push([3, "Tam hoa " + last]);
  if (new Set(n).size > 1) {
    const [a, b, c, d, e] = n;
    if (a === b && b !== c) tags.push([1, "Kép đầu"]);
    if ((a !== b && b === c && c !== d) || (b !== c && c === d && d !== e))
      tags.push([1, "Kép giữa"]);
    if (c !== d && d === e) tags.push([1, "Kép đuôi"]);
    if (c === e && c !== d) tags.push([2, "Gánh 3 cuối"]);
    if (b === d && c === e && b !== c) tags.push([3, "Hai đôi xen kẽ"]);
    if (a === e && n.slice(1, 4) === "888") tags.push([4, "Kẹp tài lộc"]);
    if (a === e && n.slice(1, 4) === "000") tags.push([4, "Kẹp ngọc"]);
    if (/^(\d)(\d).\2\1$/.test(n)) tags.push([3, "Gánh 5"]);
    if (/^(\d)(\d)\1\2\1$/.test(n)) tags.push([4, "Lặp xen kẽ"]);
    if (/^(\d)\1.\1\1$/.test(n)) tags.push([4, "Gánh kép"]);
    if (/^(\d)(\d)\2\2\1$/.test(n)) tags.push([4, "Gánh tam hoa"]);
    if (/(\d)(\d)\2\1$/.test(n) && n[1] !== n[2]) tags.push([3, "Soi gương"]);
    if (/(\d)\1(\d)\2$/.test(n) && n[1] !== n[3]) tags.push([2, "Kép đôi"]);
    if (/^(\d)\1{2}(\d)\2$/.test(n)) tags.push([4, "Ba hai"]);
    if (/^(\d)\1(\d)\2{2}$/.test(n)) tags.push([4, "Hai ba"]);
    if (/^[01]+$/.test(n)) tags.push([4, "Nhị phân"]);
    if (/^0*[1-9]0*$/.test(n))
      tags.push([n.startsWith("0000") ? 5 : 4, "Một chữ số khác 0"]);
  }
  if (/^[02468]+$/.test(n)) tags.push([1, "Toàn số chẵn"]);
  if (/^[13579]+$/.test(n)) tags.push([1, "Toàn số lẻ"]);
  for (const step of [1, -1]) {
    let length = 1;
    while (length < 5 && digits[5 - length]! - digits[4 - length]! === step)
      length++;
    if (length >= 3)
      tags.push([
        length === 5 && step === 1 ? 5 : length - 1,
        (step === 1 ? "Tiến " : "Lùi ") + length,
      ]);
  }
  tags.sort((a, b) => b[0] - a[0]);
  return {
    rarity: RARITIES[tags[0]?.[0] ?? 0],
    tags: tags.map(([, name]) => name),
    points: digits.reduce((sum, digit) => sum + digit, 0) % 10,
  };
}
