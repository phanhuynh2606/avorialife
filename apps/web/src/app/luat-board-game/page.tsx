import type { Metadata } from "next";
import { BoardGameGuide } from "../../components/public-site/BoardGameGuide";

export const metadata: Metadata = {
  title: "Luật board game — Avoria Life",
  description:
    "Cách vào bàn ở Công Viên và Cung Giải Trí. Xem cách chơi Cờ Caro, Ô Ăn Quan, Cờ Cá Ngựa, Cờ Tỷ Phú, Tiến Lên và các trò khác trong Avoria Life.",
};

export default function BoardGameRulesPage() {
  return <BoardGameGuide />;
}
