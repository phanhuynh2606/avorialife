"use client";

import React from "react";
import { PlayerData } from "../../../lib/admin-mock-data";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../../components/ui";

interface PlayerStatsGridProps {
  player: PlayerData;
}

// Lưới hiển thị chỉ số nhân vật, cấp độ, ví và chuồng trại (ADR-004 & ADR-005)
export function PlayerStatsGrid({ player }: PlayerStatsGridProps) {
  const xpPercent = Math.round((player.xp / player.xpMax) * 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* 6 Metric Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "12px" }}>
        <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px" }}>
          <div style={{ fontSize: "12px", color: "#59615A" }}>Cấp độ</div>
          <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>Lv {player.level}</div>
          <div style={{ height: "6px", backgroundColor: "#E3E6E1", borderRadius: "3px", marginTop: "8px" }}>
            <div style={{ height: "6px", width: `${xpPercent}%`, backgroundColor: "#2F8F5F", borderRadius: "3px" }} />
          </div>
          <div style={{ fontSize: "11px", color: "#59615A", marginTop: "6px" }}>
            {player.xp.toLocaleString()} / {player.xpMax.toLocaleString()} XP
          </div>
        </div>

        <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px" }}>
          <div style={{ fontSize: "12px", color: "#59615A" }}>Số dư Xu</div>
          <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>{player.xu.toLocaleString()}</div>
          <div style={{ fontSize: "11px", color: "#59615A", marginTop: "6px" }}>Ví người chơi</div>
        </div>

        <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px" }}>
          <div style={{ fontSize: "12px", color: "#59615A" }}>Lượng (gems)</div>
          <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px", color: "#0D6EFD" }}>
            {player.gems ?? player.ruby}
          </div>
          <div style={{ fontSize: "11px", color: "#59615A", marginTop: "6px" }}>Tiền tệ cao cấp</div>
        </div>

        <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px" }}>
          <div style={{ fontSize: "12px", color: "#59615A" }}>Thể lực</div>
          <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>
            {player.energy} / {player.energyMax}
          </div>
          <div style={{ fontSize: "11px", color: "#59615A", marginTop: "6px" }}>Hồi 1 điểm / 5p</div>
        </div>

        <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px" }}>
          <div style={{ fontSize: "12px", color: "#59615A" }}>Ô đất canh tác</div>
          <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>{player.plots}</div>
          <div style={{ fontSize: "11px", color: "#59615A", marginTop: "6px" }}>Trần theo cấp độ</div>
        </div>

        <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px" }}>
          <div style={{ fontSize: "12px", color: "#59615A" }}>Nhà chính</div>
          <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>{player.house}</div>
          <div style={{ fontSize: "11px", color: "#59615A", marginTop: "6px" }}>Rương 40 ô</div>
        </div>
      </div>

      {/* Livestock Overview Table */}
      <div>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600 }}>Chuồng trại &amp; Chăn nuôi</h3>
        <Table className="text-[13px]">
          <TableHeader>
            <TableRow>
              <TableHead className="px-0 h-9">Chuồng</TableHead>
              <TableHead className="px-0 h-9">Bậc</TableHead>
              <TableHead className="px-0 h-9">Số con</TableHead>
              <TableHead className="px-0 h-9">Máng ăn</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="px-0 py-2.5 font-semibold">Gà / Vịt</TableCell>
              <TableCell className="px-0 py-2.5">2</TableCell>
              <TableCell className="px-0 py-2.5">6 / 6</TableCell>
              <TableCell className="px-0 py-2.5 text-[#14502F]">9 / 12 phần (Đầy đủ)</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="px-0 py-2.5 font-semibold">Bò sữa</TableCell>
              <TableCell className="px-0 py-2.5">1</TableCell>
              <TableCell className="px-0 py-2.5">4 / 4</TableCell>
              <TableCell className="px-0 py-2.5 text-[#8A4200] font-semibold">3 / 8 phần (Sắp hết)</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="px-0 py-2.5 font-semibold">Heo thịt</TableCell>
              <TableCell className="px-0 py-2.5">1</TableCell>
              <TableCell className="px-0 py-2.5">2 / 4</TableCell>
              <TableCell className="px-0 py-2.5">8 / 16 phần</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
