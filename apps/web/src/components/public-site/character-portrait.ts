export const characterPortrait = (body: "nam" | "nu" | null) =>
  body ? `/images/characters/${body}.webp` : "/brand/xomvuon-icon.webp";
