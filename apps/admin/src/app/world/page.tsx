"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { Globe, Radio, Settings, Send, Users } from "lucide-react";
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "../../components/ui";

export default function WorldZonesPage() {
  const { zones, broadcastAnnouncement } = useAdminStore();
  const [broadcastTarget, setBroadcastTarget] = useState("Tất cả người chơi online");
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [maintenanceZones, setMaintenanceZones] = useState<Record<string, boolean>>({});

  const handleSendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMessage.trim()) return;
    broadcastAnnouncement(broadcastTarget, broadcastMessage.trim());
    setBroadcastMessage("");
  };

  const toggleZoneMaintenance = (zoneId: string) => {
    setMaintenanceZones({
      ...maintenanceZones,
      [zoneId]: !maintenanceZones[zoneId],
    });
  };

  const totalCcu = zones.reduce((acc, z) => acc + (maintenanceZones[z.id] ? 0 : z.ccu), 0);

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header */}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: "16px" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "26px", fontWeight: 700, letterSpacing: "-0.01em" }}>
              Thế giới &amp; Quản lý Zone (City Gateway)
            </h1>
            <p style={{ margin: "6px 0 0", color: "#59615A", fontSize: "14px" }}>
              Giám sát kênh Socket.IO, tải CCU từng khu vực và tham số di chuyển server-authoritative (ADR-003).
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "12px", backgroundColor: "#FFFFFF", padding: "8px 16px", borderRadius: "8px", border: "1px solid #E3E6E1" }}>
            <Users width={18} height={18} color="#1E6B47" />
            <div>
              <div style={{ fontSize: "11px", color: "#59615A" }}>Tổng CCU trong Zone</div>
              <div style={{ fontSize: "18px", fontWeight: 700, color: "#14502F" }}>{totalCcu} người chơi</div>
            </div>
          </div>
        </div>

        {/* 2-Column Layout */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "20px", alignItems: "flex-start" }}>
          {/* Left Column: Zones List & Status */}
          <section
            style={{
              flex: "2 1 600px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #E3E6E1", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Globe width={18} height={18} color="#1E6B47" />
                <h2 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>Khu vực thành phố Avoria ({zones.length} zones)</h2>
              </div>
              <span style={{ fontSize: "12px", color: "#59615A" }}>Tick-rate 10Hz · AOI Grid Broadcast</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column" }}>
              {zones.map((z) => {
                const isMaint = maintenanceZones[z.id];
                const ccuPercent = Math.min(100, Math.round((z.ccu / z.maxCcu) * 100));

                return (
                  <div
                    key={z.id}
                    style={{
                      padding: "18px 20px",
                      borderBottom: "1px solid #EEF1EC",
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "16px",
                      backgroundColor: isMaint ? "#FDECEA" : "#FFFFFF",
                    }}
                  >
                    <div style={{ flex: "1 1 240px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "15px", fontWeight: 700, color: isMaint ? "#B42318" : "#161A17" }}>
                          {z.name}
                        </span>
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor: isMaint ? "#B42318" : "#E5F1EA",
                            color: isMaint ? "#FFFFFF" : "#14502F",
                          }}
                        >
                          {isMaint ? "Đang bảo trì" : `${z.channels} kênh hoạt động`}
                        </span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#59615A", marginTop: "4px" }}>
                        {z.description}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 700, color: isMaint ? "#8A9A8F" : "#14502F" }}>
                          {isMaint ? "0" : z.ccu} / {z.maxCcu} CCU
                        </div>
                        <div style={{ height: "4px", backgroundColor: "#E3E6E1", borderRadius: "2px", width: "100px", marginTop: "4px" }}>
                          <div
                            style={{
                              height: "4px",
                              width: isMaint ? "0%" : `${ccuPercent}%`,
                              backgroundColor: ccuPercent > 80 ? "#B45309" : "#2F8F5F",
                              borderRadius: "2px",
                            }}
                          />
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant={isMaint ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => toggleZoneMaintenance(z.id)}
                        className={isMaint ? "border border-[#14502F] bg-[#E5F1EA] text-[#14502F] hover:bg-[#d5e9dd]" : ""}
                      >
                        {isMaint ? "Mở lại Zone" : "Bảo trì Zone"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right Column: Parameters & Server Broadcast */}
          <div style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: "20px" }}>
            {/* Realtime Parameters */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Settings width={18} height={18} color="#1E6B47" />
                <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>Tham số Gateway Realtime</h3>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #EEF1EC" }}>
                  <span style={{ color: "#59615A" }}>Sức chứa mỗi kênh:</span>
                  <span style={{ fontWeight: 600 }}>200 người</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #EEF1EC" }}>
                  <span style={{ color: "#59615A" }}>Ngưỡng mở kênh mới:</span>
                  <span style={{ fontWeight: 600 }}>&gt; 190 người (95%)</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #EEF1EC" }}>
                  <span style={{ color: "#59615A" }}>Tốc độ di chuyển:</span>
                  <span style={{ fontWeight: 600 }}>1,5 m/giây (Authoritative)</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #EEF1EC" }}>
                  <span style={{ color: "#59615A" }}>Giới hạn chat:</span>
                  <span style={{ fontWeight: 600 }}>5 tin / 10 giây</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                  <span style={{ color: "#59615A" }}>Kiểm tra va chạm:</span>
                  <span style={{ fontWeight: 600, color: "#14502F" }}>Server Grid Walkability</span>
                </div>
              </div>
            </section>

            {/* Server Announcement Broadcast */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Radio width={18} height={18} color="#1E6B47" />
                <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>Phát thanh toàn server</h3>
              </div>
              <p style={{ margin: 0, fontSize: "12px", color: "#59615A" }}>
                Gửi thông điệp khẩn cấp hiển thị trên thanh banner của toàn bộ người chơi đang online.
              </p>

              <form onSubmit={handleSendBroadcast} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Khu vực nhận:</Label>
                  <Select value={broadcastTarget} onValueChange={setBroadcastTarget}>
                    <SelectTrigger className="h-9 text-[13px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Tất cả người chơi online">Tất cả người chơi online</SelectItem>
                      <SelectItem value="Quảng trường trung tâm">Chỉ Quảng trường trung tâm</SelectItem>
                      <SelectItem value="Khu phố mua sắm">Chỉ Khu phố mua sắm</SelectItem>
                      <SelectItem value="Công viên Avoria">Chỉ Công viên Avoria</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Nội dung thông báo:</Label>
                  <Textarea
                    rows={3}
                    required
                    placeholder="VD: Máy chủ sẽ khởi động lại sau 15 phút để bảo trì định kỳ…"
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    className="text-[13px]"
                  />
                </div>

                <Button type="submit" size="sm" className="h-[38px]">
                  <Send className="w-3.5 h-3.5" />
                  Gửi thông báo
                </Button>
              </form>
            </section>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
