"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { INITIAL_SYSTEM_CONFIGS, SystemGameConfig } from "../../lib/admin-mock-data";
import { PageHeader, Tabs } from "../../components/ui";
import { Sliders, Check, Save } from "lucide-react";

export default function GameConfigPage() {
  const { systemConfigs, showNotification } = useAdminStore();
  const [selectedKey, setSelectedKey] = useState<string>("EXP_LEVEL_CURVE");
  const [draftValues, setDraftValues] = useState<Record<string, any>>({});

  const fallbackConfig: SystemGameConfig = INITIAL_SYSTEM_CONFIGS[0] || {
    key: "EXP_LEVEL_CURVE",
    title: "Đường cong XP & Thăng cấp",
    category: "Tiến trình người chơi",
    version: "v4.2",
    updatedAt: "05/11/2026",
    parameters: [
      { key: "base_xp", label: "XP cấp 1 → 2", value: 100, unit: "XP" },
      { key: "max_level", label: "Cấp độ trần MVP", value: 50, unit: "Level" },
    ],
  };

  const currentConfig: SystemGameConfig =
    systemConfigs.find((c) => c.key === selectedKey) ||
    systemConfigs[0] ||
    fallbackConfig;

  const handleParamChange = (paramKey: string, val: any) => {
    setDraftValues({ ...draftValues, [paramKey]: val });
  };

  const handleSaveDraft = () => {
    showNotification(`Đã lưu thay đổi vào bản nháp ${currentConfig.key}`, "success");
  };

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header & Tabs */}
        <PageHeader
          title="Cấu hình game toàn cục (System Configs)"
          description="Các tham số cân bằng hệ thống ngoài Trồng trọt & Chăn nuôi: Tiến trình XP, Thể lực, Drop rates."
        >
          <Tabs
            items={systemConfigs.map((c) => ({ id: c.key, label: c.title }))}
            activeId={selectedKey}
            onChange={(id) => {
              setSelectedKey(id);
              setDraftValues({});
            }}
          />
        </PageHeader>

        {/* Config Detail Grid */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "20px", alignItems: "flex-start" }}>
          {/* Main Parameters Card */}
          <section
            style={{
              flex: "2 1 600px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "20px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>{currentConfig.title}</h2>
                <div style={{ fontSize: "12px", fontFamily: "'JetBrains Mono', monospace", color: "#59615A", marginTop: "2px" }}>
                  Mã cấu hình: {currentConfig.key} · Phiên bản: {currentConfig.version} · Cập nhật: {currentConfig.updatedAt}
                </div>
              </div>
              <span style={{ fontSize: "12px", backgroundColor: "#E5F1EA", color: "#14502F", padding: "4px 10px", borderRadius: "999px", fontWeight: 600 }}>
                {currentConfig.category}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {currentConfig.parameters.map((param) => {
                const val = draftValues[param.key] !== undefined ? draftValues[param.key] : param.value;
                return (
                  <div
                    key={param.key}
                    style={{
                      padding: "16px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "8px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "16px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "14px", color: "#161A17" }}>{param.label}</div>
                      <div style={{ fontSize: "11px", fontFamily: "'JetBrains Mono', monospace", color: "#8A9A8F" }}>{param.key}</div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => handleParamChange(param.key, e.target.value)}
                        style={{
                          height: "36px",
                          width: "120px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "6px",
                          padding: "0 10px",
                          fontSize: "14px",
                          fontWeight: 700,
                          textAlign: "right",
                          backgroundColor: "#FFFFFF",
                        }}
                      />
                      {param.unit && (
                        <span style={{ fontSize: "13px", color: "#59615A", minWidth: "40px" }}>{param.unit}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px" }}>
              <button
                type="button"
                onClick={handleSaveDraft}
                style={{
                  height: "40px",
                  padding: "0 20px",
                  borderRadius: "8px",
                  backgroundColor: "#1E6B47",
                  color: "#FFFFFF",
                  border: "none",
                  fontSize: "14px",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  cursor: "pointer",
                }}
              >
                <Save width={16} height={16} />
                Lưu vào bản nháp {currentConfig.key}
              </button>
            </div>
          </section>

          {/* Formula & Impact Side Panel */}
          <section
            style={{
              flex: "1 1 300px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Sliders width={18} height={18} color="#1E6B47" />
              <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>Công thức &amp; Đánh giá</h3>
            </div>

            <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px", fontSize: "13px", color: "#3F4741", lineHeight: "1.6" }}>
              {selectedKey === "EXP_LEVEL_CURVE" && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: "4px" }}>Công thức XP thăng cấp:</div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", backgroundColor: "#EEF1EC", padding: "6px 8px", borderRadius: "4px", fontSize: "12px" }}>
                    XP(Lv) = 100 × Lv^1.5 (Lv ≤ 10)
                  </div>
                  <div style={{ marginTop: "8px", color: "#59615A" }}>
                    Người chơi cần trung bình 45 phút hoạt động nông nghiệp để đạt Cấp 5, mở khóa Bắp Ngô.
                  </div>
                </div>
              )}

              {selectedKey === "STAMINA_RULES" && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: "4px" }}>Quy tắc tiêu hao &amp; hồi phục:</div>
                  <div>• Cuốc 1 ô đất: -2 điểm</div>
                  <div>• Tưới nước 1 ô: -1 điểm</div>
                  <div>• Thu hoạch: -1 điểm</div>
                  <div style={{ marginTop: "8px", color: "#59615A" }}>
                    Hồi tự nhiên: 20 điểm/giờ. Giới hạn 3 bữa ăn hồi phục mỗi ngày để tránh bot cày liên tục.
                  </div>
                </div>
              )}

              {selectedKey === "DROP_RATES" && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: "4px" }}>Cơ chế bảo vệ kinh tế:</div>
                  <div>• Tỷ lệ bội thu tính toán server-side.</div>
                  <div>• Không phụ thuộc vào client timestamp.</div>
                  <div style={{ marginTop: "8px", color: "#59615A" }}>
                    Chống exploit: Mọi hạt giống rơi đều đối chiếu với số lần cuốc đất thực tế.
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#14502F", fontSize: "12px", fontWeight: 600 }}>
              <Check width={14} height={14} />
              Đạt kiểm định Schema JSON Validation
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
