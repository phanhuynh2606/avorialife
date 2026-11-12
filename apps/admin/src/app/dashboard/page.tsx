"use client";

import React from "react";
import Link from "next/link";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";

export default function DashboardPage() {
  const { environment, auditLogs } = useAdminStore();

  const services = [
    { name: "PostgreSQL Database", detail: "Primary · 42ms ping", status: "Bình thường", color: "#14502F", bg: "#E5F1EA" },
    { name: "Redis Cache & PubSub", detail: "6 node cluster · 1.2 GB", status: "Bình thường", color: "#14502F", bg: "#E5F1EA" },
    { name: "Realtime Socket.IO", detail: "Zone City-1 · 342 CCU", status: "Bình thường", color: "#14502F", bg: "#E5F1EA" },
    { name: "BullMQ Worker Pool", detail: "4 workers · 0 failed jobs", status: "Bình thường", color: "#14502F", bg: "#E5F1EA" },
    { name: "Game Config Engine", detail: "v12 Live · ADR-026", status: "Đang chạy", color: "#1D4ED8", bg: "#EFF6FF" },
  ];

  const ccuHeights = [
    25, 20, 18, 15, 12, 14, 22, 35, 48, 60, 68, 75,
    72, 70, 78, 85, 92, 100, 95, 88, 82, 74, 65, 58,
  ];

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        {/* Top title and time filter */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: "16px" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "26px", fontWeight: 700, letterSpacing: "-0.01em" }}>
              Tổng quan vận hành ({environment})
            </h1>
            <p style={{ margin: "6px 0 0", color: "#59615A", fontSize: "14px" }}>
              Dữ liệu máy chủ thời gian thực · Trạng thái server Avoria Life
            </p>
          </div>
          <div style={{ display: "flex", backgroundColor: "#EEF1EC", borderRadius: "8px", padding: "4px", gap: "4px" }}>
            <button
              type="button"
              style={{
                height: "34px",
                padding: "0 14px",
                border: "none",
                borderRadius: "6px",
                backgroundColor: "#FFFFFF",
                fontSize: "13px",
                fontWeight: 600,
                color: "#161A17",
                boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                cursor: "pointer",
              }}
            >
              Hôm nay
            </button>
            <button
              type="button"
              style={{
                height: "34px",
                padding: "0 14px",
                border: "none",
                borderRadius: "6px",
                backgroundColor: "transparent",
                fontSize: "13px",
                color: "#59615A",
                cursor: "pointer",
              }}
            >
              7 ngày
            </button>
            <button
              type="button"
              style={{
                height: "34px",
                padding: "0 14px",
                border: "none",
                borderRadius: "6px",
                backgroundColor: "transparent",
                fontSize: "13px",
                color: "#59615A",
                cursor: "pointer",
              }}
            >
              30 ngày
            </button>
          </div>
        </div>

        {/* 4 KPI Metrics Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
          <div style={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E6E1", borderRadius: "12px", padding: "20px" }}>
            <div style={{ fontSize: "13px", color: "#59615A", fontWeight: 500 }}>CCU hiện tại</div>
            <div style={{ fontSize: "32px", fontWeight: 700, marginTop: "8px", letterSpacing: "-0.02em" }}>342</div>
            <div style={{ fontSize: "13px", color: "#59615A", marginTop: "6px" }}>
              Đỉnh hôm nay 518 · Mục tiêu v0.3: 1.000
            </div>
          </div>

          <div style={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E6E1", borderRadius: "12px", padding: "20px" }}>
            <div style={{ fontSize: "13px", color: "#59615A", fontWeight: 500 }}>DAU hoạt động</div>
            <div style={{ fontSize: "32px", fontWeight: 700, marginTop: "8px", letterSpacing: "-0.02em" }}>2.184</div>
            <div style={{ fontSize: "13px", color: "#14502F", marginTop: "6px", fontWeight: 500 }}>
              ▲ 6,2% so với hôm qua
            </div>
          </div>

          <div style={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E6E1", borderRadius: "12px", padding: "20px" }}>
            <div style={{ fontSize: "13px", color: "#59615A", fontWeight: 500 }}>Báo cáo vi phạm</div>
            <div style={{ fontSize: "32px", fontWeight: 700, marginTop: "8px", letterSpacing: "-0.02em", color: "#C2402F" }}>12</div>
            <div style={{ fontSize: "13px", color: "#59615A", marginTop: "6px" }}>
              <Link href="/moderation" style={{ color: "#1E6B47", fontWeight: 600 }}>Xem hàng chờ xử lý →</Link>
            </div>
          </div>

          <div style={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E6E1", borderRadius: "12px", padding: "20px" }}>
            <div style={{ fontSize: "13px", color: "#59615A", fontWeight: 500 }}>Tỷ lệ lỗi API (5xx)</div>
            <div style={{ fontSize: "32px", fontWeight: 700, marginTop: "8px", letterSpacing: "-0.02em" }}>0,12%</div>
            <div style={{ fontSize: "13px", color: "#59615A", marginTop: "6px" }}>
              Ngưỡng an toàn &lt; 1% · p95 142 ms
            </div>
          </div>
        </div>

        {/* Charts & Service Status */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
          {/* CCU Chart */}
          <section
            aria-labelledby="ccu-h"
            style={{
              flex: "3 1 520px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 id="ccu-h" style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Người chơi đồng thời (CCU 24 giờ)
              </h2>
              <span style={{ fontSize: "13px", color: "#59615A" }}>Đỉnh 518 lúc 19:00</span>
            </div>

            <div
              style={{
                marginTop: "24px",
                height: "170px",
                display: "flex",
                alignItems: "flex-end",
                gap: "4px",
                borderBottom: "1px solid #D3D8D1",
                paddingBottom: "2px",
              }}
            >
              {ccuHeights.map((h, i) => (
                <div
                  key={i}
                  title={`Giờ ${i}:00 — CCU ~${Math.round(h * 5.18)}`}
                  style={{
                    flex: 1,
                    height: `${h}%`,
                    backgroundColor: i === 17 ? "#1E6B47" : "#A6C5B3",
                    borderRadius: "2px 2px 0 0",
                    transition: "height 0.3s ease",
                  }}
                />
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#59615A", marginTop: "8px" }}>
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>Hiện tại (342)</span>
            </div>
          </section>

          {/* Service Status */}
          <section
            aria-labelledby="svc-h"
            style={{
              flex: "2 1 340px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 id="svc-h" style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Trạng thái dịch vụ
              </h2>
              <Link href="/monitoring" style={{ fontSize: "13px", fontWeight: 500, color: "#1E6B47" }}>
                Chi tiết
              </Link>
            </div>

            <div style={{ display: "flex", flexDirection: "column", marginTop: "8px" }}>
              {services.map((s) => (
                <div
                  key={s.name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 0",
                    borderBottom: "1px solid #EEF1EC",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "14px", fontWeight: 600, color: "#161A17" }}>{s.name}</div>
                    <div style={{ fontSize: "12px", color: "#59615A", marginTop: "2px" }}>{s.detail}</div>
                  </div>
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      padding: "3px 10px",
                      borderRadius: "999px",
                      backgroundColor: s.bg,
                      color: s.color,
                    }}
                  >
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Economy summary & Recent Audit Actions */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
          <section
            style={{
              flex: "1 1 500px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Dòng tiền Xu trong ngày</h2>
              <Link href="/economy" style={{ fontSize: "13px", fontWeight: 500, color: "#1E6B47" }}>
                Vào Ví & Ledger
              </Link>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px", marginTop: "16px" }}>
              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "12px 14px" }}>
                <div style={{ fontSize: "12px", color: "#59615A" }}>Xu phát ra (nguồn)</div>
                <div style={{ fontSize: "20px", fontWeight: 700, marginTop: "4px" }}>1.824.300</div>
              </div>
              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "12px 14px" }}>
                <div style={{ fontSize: "12px", color: "#59615A" }}>Xu tiêu thụ (sink)</div>
                <div style={{ fontSize: "20px", fontWeight: 700, marginTop: "4px" }}>1.641.900</div>
              </div>
              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "12px 14px" }}>
                <div style={{ fontSize: "12px", color: "#59615A" }}>Tỷ lệ Sink / Nguồn</div>
                <div style={{ fontSize: "20px", fontWeight: 700, marginTop: "4px", color: "#14502F" }}>90% (Cân bằng)</div>
              </div>
            </div>
          </section>

          <section
            style={{
              flex: "1 1 450px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Hoạt động quản trị gần nhất</h2>
              <Link href="/access" style={{ fontSize: "13px", fontWeight: 500, color: "#1E6B47" }}>
                Xem toàn bộ Audit Log
              </Link>
            </div>
            <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
              {auditLogs.slice(0, 3).map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: "10px 12px",
                    backgroundColor: "#F6F7F5",
                    borderRadius: "8px",
                    fontSize: "13px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, color: "#161A17" }}>
                      <span
                        style={{
                          fontFamily: "'JetBrains Mono', monospace",
                          fontSize: "11px",
                          backgroundColor: "#EEF1EC",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          marginRight: "6px",
                        }}
                      >
                        {log.action}
                      </span>
                      {log.target}
                    </div>
                    <div style={{ color: "#59615A", fontSize: "12px", marginTop: "2px" }}>
                      {log.reason}
                    </div>
                  </div>
                  <span style={{ fontSize: "12px", color: "#8A9A8F", whiteSpace: "nowrap" }}>
                    {log.time}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
