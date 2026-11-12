"use client";

import React from "react";
import { PlayerData } from "../../../lib/admin-mock-data";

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
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid #E3E6E1", color: "#59615A", textAlign: "left" }}>
              <th style={{ padding: "8px 0" }}>Chuồng</th>
              <th style={{ padding: "8px 0" }}>Bậc</th>
              <th style={{ padding: "8px 0" }}>Số con</th>
              <th style={{ padding: "8px 0" }}>Máng ăn</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
              <td style={{ padding: "10px 0", fontWeight: 600 }}>Gà / Vịt</td>
              <td style={{ padding: "10px 0" }}>2</td>
              <td style={{ padding: "10px 0" }}>6 / 6</td>
              <td style={{ padding: "10px 0", color: "#14502F" }}>9 / 12 phần (Đầy đủ)</td>
            </tr>
            <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
              <td style={{ padding: "10px 0", fontWeight: 600 }}>Bò sữa</td>
              <td style={{ padding: "10px 0" }}>1</td>
              <td style={{ padding: "10px 0" }}>4 / 4</td>
              <td style={{ padding: "10px 0", color: "#8A4200", fontWeight: 600 }}>3 / 8 phần (Sắp hết)</td>
            </tr>
            <tr>
              <td style={{ padding: "10px 0", fontWeight: 600 }}>Heo thịt</td>
              <td style={{ padding: "10px 0" }}>1</td>
              <td style={{ padding: "10px 0" }}>2 / 4</td>
              <td style={{ padding: "10px 0" }}>8 / 16 phần</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
