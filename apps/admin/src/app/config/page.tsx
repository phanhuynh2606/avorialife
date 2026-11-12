"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { ConfigDomain } from "../../lib/admin-mock-data";
import { PageHeader } from "../../components/ui/PageHeader";
import { Check, RotateCcw, Upload, Shield, Edit3 } from "lucide-react";

const DOMAIN_OPTIONS: {
  id: ConfigDomain;
  label: string;
  icon: string;
  desc: string;
}[] = [
  {
    id: "crops",
    label: "Cây trồng",
    icon: "🌾",
    desc: "15 loại cây P1 (lúa mì, dâu tây, cà chua...)",
  },
  {
    id: "livestock",
    label: "Chăn nuôi",
    icon: "🐄",
    desc: "Gà, Vịt, Bò Sữa, Heo, Cá Đồng & chuồng trại",
  },
  {
    id: "inventory",
    label: "Túi đồ",
    icon: "🎒",
    desc: "MAX_STACK: 99, 30 ô gốc & các mốc nâng túi",
  },
  {
    id: "energy",
    label: "Thể lực",
    icon: "⚡",
    desc: "100 max, hồi 5p/điểm, gieo/chăm/thu hoạch",
  },
  {
    id: "care",
    label: "Chăm sóc & Phân bón",
    icon: "💧",
    desc: "Sâu bệnh, cỏ dại, héo sau 24h & phân bón",
  },
  {
    id: "home",
    label: "Nâng cấp nhà",
    icon: "🏡",
    desc: "3 cấp nhà, mở rộng rương & bếp 2 lò",
  },
  {
    id: "shop",
    label: "Cửa hàng & Bữa ăn",
    icon: "🛒",
    desc: "3 bữa ăn ngày & suất bán Xu/Lượng",
  },
  {
    id: "quest",
    label: "Nhiệm vụ",
    icon: "📜",
    desc: "Nhiệm vụ tân thủ & 3 nhiệm vụ hằng ngày",
  },
  {
    id: "cooking",
    label: "Bếp nấu",
    icon: "🍳",
    desc: "Bếp 2 lò, công thức món & hồi thể lực",
  },
];

export default function ConfigManagementPage() {
  const {
    activeDomain,
    domainVersions,
    cropsConfig,
    livestockMap,
    inventoryConfig,
    energyConfig,
    careConfig,
    homeConfig,
    setActiveDomain,
    updateCropItem,
    updateLivestockItem,
    updateInventoryConfig,
    updateEnergyConfig,
    updateCareConfig,
    publishDomainConfig,
    rollbackDomainConfig,
    validateDomainConfig,
  } = useAdminStore();

  const [activeLivestockTab, setActiveLivestockTab] = useState<
    "animals" | "barns" | "feed"
  >("animals");
  const [selectedAnimal, setSelectedAnimal] = useState<string>("COW");
  const [selectedCropCode, setSelectedCropCode] =
    useState<string>("seed_wheat");
  const [publishScope, setPublishScope] = useState<
    "Staging" | "Production (Canary 10%)" | "Production (Toàn bộ)"
  >("Production (Toàn bộ)");
  const [publishReason, setPublishReason] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  // null = chưa kiểm bản nháp hiện tại; publish chỉ mở sau khi server validate xong
  const [changes, setChanges] = useState<
    { path: string; from: unknown; to: unknown }[] | null
  >(null);
  const [validationError, setValidationError] = useState("");
  const validationSuccess = changes !== null && !validationError;

  const currentVersion = domainVersions[activeDomain] || 1;
  const draftVersion = `v${currentVersion + 1}-draft`;

  // Đổi domain hoặc sửa nháp thì phải kiểm lại
  React.useEffect(() => {
    setChanges(null);
    setValidationError("");
  }, [
    activeDomain,
    cropsConfig,
    livestockMap,
    inventoryConfig,
    energyConfig,
    careConfig,
    homeConfig,
  ]);

  const handleValidate = async () => {
    setIsValidating(true);
    setValidationError("");
    try {
      setChanges((await validateDomainConfig(activeDomain)).changes);
    } catch (e) {
      setChanges(null);
      setValidationError((e as Error).message);
    } finally {
      setIsValidating(false);
    }
  };

  const handleRollback = () => {
    const v = Number(
      window.prompt(
        `Nạp phiên bản nào của ${activeDomain} vào bản nháp?`,
        String(currentVersion - 1),
      ),
    );
    if (Number.isInteger(v) && v >= 1 && v < currentVersion)
      rollbackDomainConfig(activeDomain, v);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validationSuccess) return;
    const res = await publishDomainConfig(
      activeDomain,
      publishScope,
      publishReason,
      totpCode,
    );
    if (!res.success) return;
    setChanges(null);
    setPublishReason("");
    setTotpCode("");
  };

  // Tính toán kinh tế cho loài vật nuôi đang chọn
  const defaultAnimal = Object.values(livestockMap)[0]!;
  const animal = (livestockMap[selectedAnimal] ||
    livestockMap.COW ||
    defaultAnimal)!;
  const sellPrice =
    animal.product?.sellXu ||
    (animal.meat ? Math.round(animal.meat.wholeXu / 2) : 0);
  const xuPerHour = Math.round(
    (60 / animal.cycleMinutes) * ((animal.product?.quantity || 1) * sellPrice),
  );
  const xpPerHour = Math.round((60 / animal.cycleMinutes) * animal.xpPerCycle);

  // Cây trồng đang chọn để sửa
  const selectedCrop =
    cropsConfig[selectedCropCode] ||
    cropsConfig.seed_wheat ||
    Object.values(cropsConfig)[0]!;

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <PageHeader
          title="Quản lý Cấu hình Game (Gameplay Config)"
          description="9 Domain độc lập theo ADR-026. Mọi domain đều có thể sửa tham số nháp trực tiếp → Kiểm tra Zod → Publish Staging/Prod → Rollback."
        />

        {/* Thanh chọn 9 Domain */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: "8px",
            backgroundColor: "#F6F7F5",
            padding: "8px",
            borderRadius: "12px",
            border: "1px solid #E3E6E1",
          }}
        >
          {DOMAIN_OPTIONS.map((domain) => {
            const isSelected = activeDomain === domain.id;
            const v = domainVersions[domain.id] || 1;
            return (
              <button
                key={domain.id}
                type="button"
                onClick={() => setActiveDomain(domain.id)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: "2px",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: isSelected
                    ? "1px solid #1E6B47"
                    : "1px solid transparent",
                  backgroundColor: isSelected ? "#FFFFFF" : "transparent",
                  color: isSelected ? "#1E6B47" : "#59615A",
                  boxShadow: isSelected ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "all 0.15s ease",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                  }}
                >
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: isSelected ? 700 : 600,
                    }}
                  >
                    {domain.icon} {domain.label}
                  </span>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      padding: "1px 5px",
                      borderRadius: "4px",
                      backgroundColor: isSelected ? "#E5F1EA" : "#EAECE8",
                      color: isSelected ? "#14502F" : "#59615A",
                    }}
                  >
                    v{v}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "11px",
                    color: "#8A9A8F",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    maxWidth: "100%",
                  }}
                >
                  {domain.desc}
                </span>
              </button>
            );
          })}
        </div>

        {/* Version Bar */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "16px 20px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "24px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <span style={{ fontSize: "12px", color: "#59615A" }}>
              Domain đang chọn
            </span>
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "14px",
                fontWeight: 700,
                color: "#1E6B47",
              }}
            >
              {activeDomain.toUpperCase()}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <span style={{ fontSize: "12px", color: "#59615A" }}>
              Bản đang chạy (Live)
            </span>
            <span
              style={{
                fontSize: "13px",
                fontWeight: 700,
                color: "#14502F",
                backgroundColor: "#E5F1EA",
                padding: "2px 8px",
                borderRadius: "4px",
                display: "inline-block",
              }}
            >
              {activeDomain}@v{currentVersion} (Active)
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <span style={{ fontSize: "12px", color: "#59615A" }}>
              Bản nháp đang chỉnh sửa
            </span>
            <span
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#8A4200",
                backgroundColor: "#FDF1E2",
                padding: "2px 8px",
                borderRadius: "4px",
                display: "inline-block",
              }}
            >
              {draftVersion}
            </span>
          </div>

          {currentVersion > 1 && (
            <button
              type="button"
              onClick={handleRollback}
              style={{
                height: "32px",
                padding: "0 12px",
                border: "1px solid #D3D8D1",
                borderRadius: "6px",
                backgroundColor: "#FFFFFF",
                color: "#59615A",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <RotateCcw width={13} height={13} />
              Rollback về v{currentVersion - 1}
            </button>
          )}

          {/* Stepper Status */}
          <div
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            <span style={{ color: "#14502F" }}>1. Sửa nháp</span>
            <span>→</span>
            <span style={{ color: validationSuccess ? "#14502F" : "#59615A" }}>
              2. Kiểm tra Schema
            </span>
            <span>→</span>
            <span style={{ color: "#59615A" }}>3. Publish</span>
          </div>
        </div>

        {/* Nội dung chi tiết theo Domain */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "16px",
            alignItems: "flex-start",
          }}
        >
          {/* Main Workspace Column */}
          <div
            style={{
              flex: "3 1 600px",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            {/* DOMAIN 1: CHĂN NUÔI (LIVESTOCK) */}
            {activeDomain === "livestock" && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                {/* Livestock Sub-tabs */}
                <div
                  style={{
                    display: "flex",
                    gap: "8px",
                    borderBottom: "1px solid #E3E6E1",
                    paddingBottom: "8px",
                  }}
                >
                  {[
                    { id: "animals", label: "5 Loài vật nuôi" },
                    { id: "barns", label: "Bậc chuồng trại (Tiers)" },
                    { id: "feed", label: "Thức ăn & Máng ăn (Feed)" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveLivestockTab(t.id as any)}
                      style={{
                        padding: "8px 14px",
                        fontSize: "13px",
                        fontWeight: 600,
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor:
                          activeLivestockTab === t.id ? "#1E6B47" : "#F6F7F5",
                        color:
                          activeLivestockTab === t.id ? "#FFFFFF" : "#59615A",
                        cursor: "pointer",
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {activeLivestockTab === "animals" && (
                  <div
                    style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}
                  >
                    {/* Danh sách 5 loài */}
                    <div
                      style={{
                        flex: "1 1 200px",
                        backgroundColor: "#FFFFFF",
                        border: "1px solid #E3E6E1",
                        borderRadius: "12px",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          padding: "12px 16px",
                          borderBottom: "1px solid #E3E6E1",
                          fontWeight: 700,
                          fontSize: "13px",
                        }}
                      >
                        Danh mục loài vật
                      </div>
                      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                        {Object.values(livestockMap).map((a) => {
                          const isSel = selectedAnimal === a.type;
                          return (
                            <li
                              key={a.type}
                              onClick={() => setSelectedAnimal(a.type)}
                              style={{
                                padding: "12px 16px",
                                borderBottom: "1px solid #EEF1EC",
                                backgroundColor: isSel ? "#F0F6F2" : "#FFFFFF",
                                borderLeft: isSel
                                  ? "3px solid #1E6B47"
                                  : "3px solid transparent",
                                cursor: "pointer",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                }}
                              >
                                <span
                                  style={{ fontWeight: 600, fontSize: "14px" }}
                                >
                                  {a.name}
                                </span>
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    backgroundColor:
                                      a.kind === "PRODUCE"
                                        ? "#E5F1EA"
                                        : "#FDF1E2",
                                    color:
                                      a.kind === "PRODUCE"
                                        ? "#14502F"
                                        : "#8A4200",
                                  }}
                                >
                                  {a.kind}
                                </span>
                              </div>
                              <div
                                style={{
                                  fontSize: "12px",
                                  color: "#59615A",
                                  marginTop: "2px",
                                }}
                              >
                                Cấp {a.unlockLevel} · {a.animalCostXu} Xu
                                {a.barn ? ` (ở chuồng ${a.barn})` : ""}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Parameter Editor cho loài đang chọn */}
                    <div
                      style={{
                        flex: "2 1 360px",
                        backgroundColor: "#FFFFFF",
                        border: "1px solid #E3E6E1",
                        borderRadius: "12px",
                        padding: "20px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "16px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                        }}
                      >
                        <div>
                          <h3
                            style={{
                              margin: 0,
                              fontSize: "18px",
                              fontWeight: 700,
                            }}
                          >
                            {animal.name} ({animal.type})
                          </h3>
                          <span style={{ fontSize: "12px", color: "#59615A" }}>
                            {animal.barn
                              ? `Sống chung chuồng ${animal.barn} (ADR-032)`
                              : `Chủ chuồng ${animal.type}`}{" "}
                            · Cấp mở khóa: Lv {animal.unlockLevel}
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: "12px",
                            padding: "4px 8px",
                            borderRadius: "6px",
                            backgroundColor: "#F6F7F5",
                            color: "#3F4741",
                            fontFamily: "'JetBrains Mono', monospace",
                          }}
                        >
                          {animal.kind === "PRODUCE"
                            ? "Đẻ trứng / Cho sữa lặp lại"
                            : "Nuôi 1 lứa / Xuất chuồng"}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: "12px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                          }}
                        >
                          <label style={{ fontSize: "12px", fontWeight: 600 }}>
                            Giá con giống (Xu)
                          </label>
                          <input
                            type="number"
                            value={animal.animalCostXu}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                animalCostXu: parseInt(e.target.value) || 0,
                              })
                            }
                            style={{
                              height: "36px",
                              padding: "0 10px",
                              border: "1px solid #D3D8D1",
                              borderRadius: "6px",
                              fontSize: "13px",
                            }}
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            {animal.type === "COW"
                              ? "200 Xu (chuồng cấp 1 là 1.500 Xu)"
                              : "Giá mua tại tiệm"}
                          </span>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                          }}
                        >
                          <label style={{ fontSize: "12px", fontWeight: 600 }}>
                            Chu kỳ sinh trưởng (phút)
                          </label>
                          <input
                            type="number"
                            value={animal.cycleMinutes}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                cycleMinutes: parseInt(e.target.value) || 0,
                              })
                            }
                            style={{
                              height: "36px",
                              padding: "0 10px",
                              border: "1px solid #D3D8D1",
                              borderRadius: "6px",
                              fontSize: "13px",
                            }}
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            Thời gian chờ thu hoạch
                          </span>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                          }}
                        >
                          <label style={{ fontSize: "12px", fontWeight: 600 }}>
                            Thức ăn tiêu hao / chu kỳ
                          </label>
                          <input
                            type="number"
                            value={animal.feedPerCycle}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                feedPerCycle: parseInt(e.target.value) || 0,
                              })
                            }
                            style={{
                              height: "36px",
                              padding: "0 10px",
                              border: "1px solid #D3D8D1",
                              borderRadius: "6px",
                              fontSize: "13px",
                            }}
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            Phần cám / cỏ tiêu thụ
                          </span>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                          }}
                        >
                          <label style={{ fontSize: "12px", fontWeight: 600 }}>
                            XP nhận được / chu kỳ
                          </label>
                          <input
                            type="number"
                            value={animal.xpPerCycle}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                xpPerCycle: parseInt(e.target.value) || 0,
                              })
                            }
                            style={{
                              height: "36px",
                              padding: "0 10px",
                              border: "1px solid #D3D8D1",
                              borderRadius: "6px",
                              fontSize: "13px",
                            }}
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            Kinh nghiệm khi chăm/thu
                          </span>
                        </div>
                      </div>

                      {/* Thông tin sản phẩm hoặc xẻ thịt */}
                      <div
                        style={{
                          backgroundColor: "#F6F7F5",
                          padding: "12px",
                          borderRadius: "8px",
                          fontSize: "13px",
                        }}
                      >
                        <div style={{ fontWeight: 600, marginBottom: "4px" }}>
                          {animal.kind === "PRODUCE"
                            ? "Sản phẩm thu được:"
                            : "Xuất chuồng & Xẻ thịt:"}
                        </div>
                        {animal.product && (
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>
                              {animal.product.name} ({animal.product.code})
                            </span>
                            <b>
                              {animal.product.quantity} cái · Bán{" "}
                              {animal.product.sellXu} Xu/đv
                            </b>
                          </div>
                        )}
                        {animal.meat && (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "4px",
                            }}
                          >
                            <div>
                              Bán nguyên con: <b>{animal.meat.wholeXu} Xu</b>
                            </div>
                            <div>
                              Xẻ thịt ({animal.meat.cut.name}):{" "}
                              <b>
                                {animal.meat.cut.quantity} miếng ·{" "}
                                {animal.meat.cut.sellXu} Xu/miếng
                              </b>{" "}
                              (Tổng:{" "}
                              {animal.meat.cut.quantity *
                                animal.meat.cut.sellXu}{" "}
                              Xu)
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab: Bậc chuồng trại */}
                {activeLivestockTab === "barns" && (
                  <div
                    style={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #E3E6E1",
                      borderRadius: "12px",
                      padding: "20px",
                    }}
                  >
                    <h3
                      style={{
                        margin: "0 0 12px",
                        fontSize: "16px",
                        fontWeight: 700,
                      }}
                    >
                      Bậc chuồng trại theo loài chủ chuồng (ADR-026)
                    </h3>
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "13px",
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            backgroundColor: "#F6F7F5",
                            color: "#59615A",
                            textAlign: "left",
                            borderBottom: "1px solid #E3E6E1",
                          }}
                        >
                          <th style={{ padding: "10px 12px" }}>Chuồng</th>
                          <th style={{ padding: "10px 12px" }}>
                            Bậc 1 (Mở khóa)
                          </th>
                          <th style={{ padding: "10px 12px" }}>
                            Bậc 2 (Nâng cấp)
                          </th>
                          <th style={{ padding: "10px 12px" }}>
                            Bậc 3 (Nâng cấp)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Chuồng Gà / Vịt (CHICKEN)
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 7 · 4 con · <b>300 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 10 · 6 con · <b>800 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 16 · 8 con · <b>1.500 Xu</b>
                          </td>
                        </tr>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Chuồng Bò Sữa (COW)
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 12 · 4 con · <b>1.500 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 14 · 6 con · <b>2.500 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 18 · 8 con · <b>4.000 Xu</b>
                          </td>
                        </tr>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Chuồng Heo (PIG)
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 14 · 4 con · <b>1.200 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 16 · 6 con · <b>2.000 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 20 · 8 con · <b>3.500 Xu</b>
                          </td>
                        </tr>
                        <tr>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Ao Cá Đồng (FISH)
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 17 · 4 con · <b>2.500 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 18 · 6 con · <b>4.000 Xu</b>
                          </td>
                          <td style={{ padding: "12px" }}>
                            Lv 20 · 8 con · <b>6.500 Xu</b>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Tab: Thức ăn & Máng ăn */}
                {activeLivestockTab === "feed" && (
                  <div
                    style={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #E3E6E1",
                      borderRadius: "12px",
                      padding: "20px",
                    }}
                  >
                    <h3
                      style={{
                        margin: "0 0 12px",
                        fontSize: "16px",
                        fontWeight: 700,
                      }}
                    >
                      Thức ăn gia súc & Công thức tự làm
                    </h3>
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "13px",
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            backgroundColor: "#F6F7F5",
                            color: "#59615A",
                            textAlign: "left",
                            borderBottom: "1px solid #E3E6E1",
                          }}
                        >
                          <th style={{ padding: "10px 12px" }}>Thức ăn</th>
                          <th style={{ padding: "10px 12px" }}>Mã Item</th>
                          <th style={{ padding: "10px 12px" }}>
                            Bao mua Shop (10 phần)
                          </th>
                          <th style={{ padding: "10px 12px" }}>
                            Công thức tự làm (1 phần)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Cám Gà / Vịt
                          </td>
                          <td
                            style={{
                              padding: "12px",
                              fontFamily: "'JetBrains Mono', monospace",
                            }}
                          >
                            feed_chicken
                          </td>
                          <td style={{ padding: "12px" }}>50 Xu</td>
                          <td style={{ padding: "12px" }}>
                            1 Lúa Mì (crop_wheat)
                          </td>
                        </tr>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Cỏ Khô (Bò Sữa)
                          </td>
                          <td
                            style={{
                              padding: "12px",
                              fontFamily: "'JetBrains Mono', monospace",
                            }}
                          >
                            feed_cow
                          </td>
                          <td style={{ padding: "12px" }}>150 Xu</td>
                          <td style={{ padding: "12px" }}>
                            1 Lúa Mì + 1 Bắp Ngô
                          </td>
                        </tr>
                        <tr style={{ borderBottom: "1px solid #EEF1EC" }}>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Cám Heo
                          </td>
                          <td
                            style={{
                              padding: "12px",
                              fontFamily: "'JetBrains Mono', monospace",
                            }}
                          >
                            feed_pig
                          </td>
                          <td style={{ padding: "12px" }}>200 Xu</td>
                          <td style={{ padding: "12px" }}>
                            1 Bắp Ngô + 1 Cà Rốt
                          </td>
                        </tr>
                        <tr>
                          <td style={{ padding: "12px", fontWeight: 600 }}>
                            Thính Cá
                          </td>
                          <td
                            style={{
                              padding: "12px",
                              fontFamily: "'JetBrains Mono', monospace",
                            }}
                          >
                            feed_fish
                          </td>
                          <td style={{ padding: "12px" }}>100 Xu</td>
                          <td style={{ padding: "12px" }}>1 Bắp Ngô</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* DOMAIN 2: CÂY TRỒNG (CROPS) - 15 LOẠI CÂY (CÓ BỘ EDITOR) */}
            {activeDomain === "crops" && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                {/* Form chỉnh sửa nhanh cây trồng đang chọn */}
                <div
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
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <Edit3 width={16} height={16} color="#1E6B47" />
                      <h3
                        style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}
                      >
                        Chỉnh sửa thông số cây: {selectedCrop.name} (
                        {selectedCrop.code})
                      </h3>
                    </div>
                    <span style={{ fontSize: "12px", color: "#59615A" }}>
                      Cấp mở khóa: Lv {selectedCrop.unlockLevel}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(130px, 1fr))",
                      gap: "12px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <label style={{ fontSize: "12px", fontWeight: 600 }}>
                        Giá hạt mua (Xu)
                      </label>
                      <input
                        type="number"
                        value={selectedCrop.seedCostXu}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            seedCostXu: parseInt(e.target.value) || 0,
                          })
                        }
                        style={{
                          height: "36px",
                          padding: "0 8px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "6px",
                          fontSize: "13px",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <label style={{ fontSize: "12px", fontWeight: 600 }}>
                        Thời gian chín (giây)
                      </label>
                      <input
                        type="number"
                        value={selectedCrop.growSeconds}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            growSeconds: parseInt(e.target.value) || 0,
                          })
                        }
                        style={{
                          height: "36px",
                          padding: "0 8px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "6px",
                          fontSize: "13px",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <label style={{ fontSize: "12px", fontWeight: 600 }}>
                        Sản lượng thu
                      </label>
                      <input
                        type="number"
                        value={selectedCrop.harvestQuantity}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            harvestQuantity: parseInt(e.target.value) || 0,
                          })
                        }
                        style={{
                          height: "36px",
                          padding: "0 8px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "6px",
                          fontSize: "13px",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <label style={{ fontSize: "12px", fontWeight: 600 }}>
                        Giá bán / đơn vị (Xu)
                      </label>
                      <input
                        type="number"
                        value={selectedCrop.sellXuPerUnit}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            sellXuPerUnit: parseInt(e.target.value) || 0,
                          })
                        }
                        style={{
                          height: "36px",
                          padding: "0 8px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "6px",
                          fontSize: "13px",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <label style={{ fontSize: "12px", fontWeight: 600 }}>
                        XP thu hoạch
                      </label>
                      <input
                        type="number"
                        value={selectedCrop.xpReward}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            xpReward: parseInt(e.target.value) || 0,
                          })
                        }
                        style={{
                          height: "36px",
                          padding: "0 8px",
                          border: "1px solid #D3D8D1",
                          borderRadius: "6px",
                          fontSize: "13px",
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Bảng 15 loại cây */}
                <div
                  style={{
                    backgroundColor: "#FFFFFF",
                    border: "1px solid #E3E6E1",
                    borderRadius: "12px",
                    padding: "20px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "12px",
                    }}
                  >
                    <h3
                      style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}
                    >
                      Danh mục 15 loại cây trồng (Click để sửa)
                    </h3>
                    <span style={{ fontSize: "12px", color: "#59615A" }}>
                      Click dòng để chọn cây chỉnh sửa ở trên
                    </span>
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "13px",
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            backgroundColor: "#F6F7F5",
                            color: "#59615A",
                            textAlign: "left",
                            borderBottom: "1px solid #E3E6E1",
                          }}
                        >
                          <th style={{ padding: "10px 12px" }}>Cây trồng</th>
                          <th style={{ padding: "10px 12px" }}>Mã hạt</th>
                          <th style={{ padding: "10px 12px" }}>Cấp mở</th>
                          <th
                            style={{ padding: "10px 12px", textAlign: "right" }}
                          >
                            Giá hạt (Xu)
                          </th>
                          <th
                            style={{ padding: "10px 12px", textAlign: "right" }}
                          >
                            Thời gian chín
                          </th>
                          <th
                            style={{ padding: "10px 12px", textAlign: "right" }}
                          >
                            Sản lượng
                          </th>
                          <th
                            style={{ padding: "10px 12px", textAlign: "right" }}
                          >
                            Giá bán/đv
                          </th>
                          <th
                            style={{ padding: "10px 12px", textAlign: "right" }}
                          >
                            XP
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.values(cropsConfig).map((crop) => {
                          const isSel = selectedCropCode === crop.code;
                          return (
                            <tr
                              key={crop.code}
                              onClick={() => setSelectedCropCode(crop.code)}
                              style={{
                                borderBottom: "1px solid #EEF1EC",
                                backgroundColor: isSel
                                  ? "#F0F6F2"
                                  : "transparent",
                                cursor: "pointer",
                              }}
                            >
                              <td
                                style={{
                                  padding: "10px 12px",
                                  fontWeight: 600,
                                  color: isSel ? "#1E6B47" : "inherit",
                                }}
                              >
                                {crop.name} {isSel && "✏️"}
                              </td>
                              <td
                                style={{
                                  padding: "10px 12px",
                                  fontFamily: "'JetBrains Mono', monospace",
                                  color: "#59615A",
                                }}
                              >
                                {crop.code}
                              </td>
                              <td style={{ padding: "10px 12px" }}>
                                Lv {crop.unlockLevel}
                              </td>
                              <td
                                style={{
                                  padding: "10px 12px",
                                  textAlign: "right",
                                }}
                              >
                                {crop.seedCostXu} Xu
                              </td>
                              <td
                                style={{
                                  padding: "10px 12px",
                                  textAlign: "right",
                                }}
                              >
                                {crop.growSeconds >= 3600
                                  ? `${crop.growSeconds / 3600}h`
                                  : `${crop.growSeconds / 60}p`}
                              </td>
                              <td
                                style={{
                                  padding: "10px 12px",
                                  textAlign: "right",
                                }}
                              >
                                {crop.harvestQuantity} đv
                              </td>
                              <td
                                style={{
                                  padding: "10px 12px",
                                  textAlign: "right",
                                  color: "#1E6B47",
                                  fontWeight: 600,
                                }}
                              >
                                {crop.sellXuPerUnit} Xu
                              </td>
                              <td
                                style={{
                                  padding: "10px 12px",
                                  textAlign: "right",
                                  fontWeight: 700,
                                  color: "#14502F",
                                }}
                              >
                                +{crop.xpReward} XP
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* DOMAIN 3: TÚI ĐỒ (INVENTORY) */}
            {activeDomain === "inventory" && (
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                  Thông số Túi đồ &amp; Mở rộng (INVENTORY_CONFIG)
                </h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "16px",
                  }}
                >
                  <div
                    style={{
                      padding: "14px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "8px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <label
                      style={{
                        fontSize: "12px",
                        color: "#59615A",
                        fontWeight: 600,
                      }}
                    >
                      Sức chứa mỗi ô đồ (MAX_STACK)
                    </label>
                    <input
                      type="number"
                      value={inventoryConfig.MAX_STACK}
                      onChange={(e) =>
                        updateInventoryConfig({
                          MAX_STACK: parseInt(e.target.value) || 0,
                        })
                      }
                      style={{
                        height: "38px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        padding: "0 10px",
                        fontSize: "16px",
                        fontWeight: 700,
                        color: "#1E6B47",
                      }}
                    />
                  </div>
                  <div
                    style={{
                      padding: "14px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "8px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <label
                      style={{
                        fontSize: "12px",
                        color: "#59615A",
                        fontWeight: 600,
                      }}
                    >
                      Số ô cơ bản ban đầu (BASE_SLOTS)
                    </label>
                    <input
                      type="number"
                      value={inventoryConfig.BASE_SLOTS}
                      onChange={(e) =>
                        updateInventoryConfig({
                          BASE_SLOTS: parseInt(e.target.value) || 0,
                        })
                      }
                      style={{
                        height: "38px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        padding: "0 10px",
                        fontSize: "16px",
                        fontWeight: 700,
                        color: "#1E6B47",
                      }}
                    />
                  </div>
                </div>

                <div>
                  <h4
                    style={{
                      margin: "12px 0 8px",
                      fontSize: "14px",
                      fontWeight: 600,
                    }}
                  >
                    Các bậc mở rộng túi đồ (bagUpgrades - Tăng dần)
                  </h4>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "13px",
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          backgroundColor: "#F6F7F5",
                          color: "#59615A",
                          textAlign: "left",
                          borderBottom: "1px solid #E3E6E1",
                        }}
                      >
                        <th style={{ padding: "8px 12px" }}>Bậc mở</th>
                        <th style={{ padding: "8px 12px" }}>Sức chứa mới</th>
                        <th style={{ padding: "8px 12px" }}>Cấp yêu cầu</th>
                        <th style={{ padding: "8px 12px", textAlign: "right" }}>
                          Chi phí Xu
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryConfig.bagUpgrades.map((u, i) => (
                        <tr
                          key={i}
                          style={{ borderBottom: "1px solid #EEF1EC" }}
                        >
                          <td style={{ padding: "10px 12px", fontWeight: 600 }}>
                            Nâng cấp #{i + 1}
                          </td>
                          <td style={{ padding: "10px 12px" }}>{u.slots} ô</td>
                          <td style={{ padding: "10px 12px" }}>
                            Lv {u.unlockLevel}
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              textAlign: "right",
                              fontWeight: 700,
                              color: "#1E6B47",
                            }}
                          >
                            {u.costXu.toLocaleString("vi-VN")} Xu
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* DOMAIN 4: THỂ LỰC (ENERGY) */}
            {activeDomain === "energy" && (
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                  Quy tắc Thể lực &amp; Hồi phục (ENERGY_CONFIG)
                </h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "12px",
                  }}
                >
                  {[
                    {
                      key: "DEFAULT_MAX_ENERGY",
                      label: "Thể lực tối đa ban đầu",
                      val: energyConfig.DEFAULT_MAX_ENERGY,
                      unit: "điểm",
                    },
                    {
                      key: "PLANT_SEED_COST",
                      label: "Tiêu hao khi gieo hạt",
                      val: energyConfig.PLANT_SEED_COST,
                      unit: "điểm",
                    },
                    {
                      key: "CARE_PLOT_COST",
                      label: "Tiêu hao khi chăm ô đất",
                      val: energyConfig.CARE_PLOT_COST,
                      unit: "điểm",
                    },
                    {
                      key: "CARE_PLOT_XP",
                      label: "XP khi chăm ô đất",
                      val: energyConfig.CARE_PLOT_XP,
                      unit: "XP",
                    },
                    {
                      key: "CLEAR_WITHERED_COST",
                      label: "Tiêu hao dọn cây héo",
                      val: energyConfig.CLEAR_WITHERED_COST,
                      unit: "điểm",
                    },
                    {
                      key: "HARVEST_COST",
                      label: "Tiêu hao khi thu hoạch",
                      val: energyConfig.HARVEST_COST,
                      unit: "điểm",
                    },
                    {
                      key: "NATURAL_RECOVER_MINUTES",
                      label: "Hồi phục tự nhiên",
                      val: energyConfig.NATURAL_RECOVER_MINUTES,
                      unit: "phút / điểm",
                    },
                    {
                      key: "OVERNIGHT_HOURS",
                      label: "Hồi đầy qua đêm (offline)",
                      val: energyConfig.OVERNIGHT_HOURS,
                      unit: "giờ",
                    },
                    {
                      key: "FILL_TROUGH_COST",
                      label: "Đổ đầy máng ăn",
                      val: energyConfig.FILL_TROUGH_COST,
                      unit: "điểm",
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      style={{
                        padding: "12px",
                        backgroundColor: "#F6F7F5",
                        borderRadius: "8px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                      }}
                    >
                      <label
                        style={{
                          fontSize: "12px",
                          color: "#59615A",
                          fontWeight: 600,
                        }}
                      >
                        {item.label}
                      </label>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <input
                          type="number"
                          value={item.val}
                          onChange={(e) =>
                            updateEnergyConfig({
                              [item.key]: parseInt(e.target.value) || 0,
                            })
                          }
                          style={{
                            height: "34px",
                            width: "100%",
                            padding: "0 8px",
                            border: "1px solid #D3D8D1",
                            borderRadius: "6px",
                            fontSize: "14px",
                            fontWeight: 700,
                            color: "#14502F",
                          }}
                        />
                        <span
                          style={{
                            fontSize: "12px",
                            color: "#59615A",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.unit}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* DOMAIN 5: CHĂM SÓC & PHÂN BÓN (CARE) */}
            {activeDomain === "care" && (
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                  Chăm sóc ô đất &amp; 3 Loại phân bón (CARE_CONFIG)
                </h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr 1fr",
                    gap: "12px",
                  }}
                >
                  <div
                    style={{
                      padding: "12px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "8px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <label
                      style={{
                        fontSize: "12px",
                        color: "#59615A",
                        fontWeight: 600,
                      }}
                    >
                      Tỷ lệ sâu bệnh (0.0 – 1.0)
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={careConfig.pestChance}
                      onChange={(e) =>
                        updateCareConfig({
                          pestChance: parseFloat(e.target.value) || 0,
                        })
                      }
                      style={{
                        height: "34px",
                        padding: "0 8px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        fontSize: "14px",
                        fontWeight: 700,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      padding: "12px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "8px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <label
                      style={{
                        fontSize: "12px",
                        color: "#59615A",
                        fontWeight: 600,
                      }}
                    >
                      Tỷ lệ cỏ dại (0.0 – 1.0)
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={careConfig.weedChance}
                      onChange={(e) =>
                        updateCareConfig({
                          weedChance: parseFloat(e.target.value) || 0,
                        })
                      }
                      style={{
                        height: "34px",
                        padding: "0 8px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        fontSize: "14px",
                        fontWeight: 700,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      padding: "12px",
                      backgroundColor: "#F6F7F5",
                      borderRadius: "8px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <label
                      style={{
                        fontSize: "12px",
                        color: "#59615A",
                        fontWeight: 600,
                      }}
                    >
                      Héo sau (giây, 86400 = 24h)
                    </label>
                    <input
                      type="number"
                      value={careConfig.witherAfterSeconds}
                      onChange={(e) =>
                        updateCareConfig({
                          witherAfterSeconds: parseInt(e.target.value) || 0,
                        })
                      }
                      style={{
                        height: "34px",
                        padding: "0 8px",
                        border: "1px solid #D3D8D1",
                        borderRadius: "6px",
                        fontSize: "14px",
                        fontWeight: 700,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <h4
                    style={{
                      margin: "12px 0 8px",
                      fontSize: "14px",
                      fontWeight: 600,
                    }}
                  >
                    Danh mục phân bón
                  </h4>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "13px",
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          backgroundColor: "#F6F7F5",
                          color: "#59615A",
                          textAlign: "left",
                          borderBottom: "1px solid #E3E6E1",
                        }}
                      >
                        <th style={{ padding: "8px 12px" }}>Phân bón</th>
                        <th style={{ padding: "8px 12px" }}>Mã Code</th>
                        <th style={{ padding: "8px 12px" }}>Cấp mở</th>
                        <th style={{ padding: "8px 12px" }}>Giá mua</th>
                        <th style={{ padding: "8px 12px", textAlign: "right" }}>
                          Giảm thời gian chín
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(careConfig.fertilizers).map((f) => (
                        <tr
                          key={f.code}
                          style={{ borderBottom: "1px solid #EEF1EC" }}
                        >
                          <td style={{ padding: "10px 12px", fontWeight: 600 }}>
                            {f.name}
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              fontFamily: "'JetBrains Mono', monospace",
                            }}
                          >
                            {f.code}
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            Lv {f.unlockLevel}
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            {f.priceXu} Xu
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              textAlign: "right",
                              fontWeight: 700,
                              color: "#1E6B47",
                            }}
                          >
                            -{f.reduction * 100}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* DOMAIN 6: NÂNG CẤP NHÀ (HOME) */}
            {activeDomain === "home" && (
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                  Bậc nhà chính &amp; Mở khóa tiện ích (HOME_CONFIG)
                </h3>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "13px",
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        backgroundColor: "#F6F7F5",
                        color: "#59615A",
                        textAlign: "left",
                        borderBottom: "1px solid #E3E6E1",
                      }}
                    >
                      <th style={{ padding: "10px 12px" }}>Cấp nhà</th>
                      <th style={{ padding: "10px 12px" }}>Cấp mở khóa</th>
                      <th style={{ padding: "10px 12px" }}>Chi phí Xu</th>
                      <th style={{ padding: "10px 12px" }}>Thời gian xây</th>
                      <th style={{ padding: "10px 12px" }}>Rương đồ</th>
                      <th style={{ padding: "10px 12px" }}>Tiện ích mở khóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {homeConfig.houseLevels.map((h) => (
                      <tr
                        key={h.level}
                        style={{ borderBottom: "1px solid #EEF1EC" }}
                      >
                        <td style={{ padding: "12px", fontWeight: 600 }}>
                          Nhà Cấp {h.level}
                        </td>
                        <td style={{ padding: "12px" }}>Lv {h.unlockLevel}</td>
                        <td
                          style={{
                            padding: "12px",
                            fontWeight: 700,
                            color: "#1E6B47",
                          }}
                        >
                          {h.costXu > 0
                            ? `${h.costXu.toLocaleString("vi-VN")} Xu`
                            : "Miễn phí"}
                        </td>
                        <td style={{ padding: "12px" }}>
                          {h.buildMinutes > 0
                            ? `${h.buildMinutes} phút`
                            : "Ngay lập tức"}
                        </td>
                        <td style={{ padding: "12px" }}>
                          <b>{h.chestSlots} ô</b>
                        </td>
                        <td style={{ padding: "12px" }}>
                          {h.unlocks.join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* CÁC DOMAIN CÒN LẠI: SHOP, QUEST, COOKING */}
            {["shop", "quest", "cooking"].includes(activeDomain) && (
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "24px",
                }}
              >
                <h3
                  style={{
                    margin: "0 0 12px",
                    fontSize: "16px",
                    fontWeight: 700,
                  }}
                >
                  Cấu hình Domain {activeDomain.toUpperCase()}
                </h3>
                <p style={{ margin: 0, fontSize: "13px", color: "#59615A" }}>
                  Đang đồng bộ từ packages/game-config theo schema ADR-026. Hỗ
                  trợ validate và publish độc lập từng domain lên môi trường
                  Staging/Production.
                </p>
              </div>
            )}
          </div>

          {/* Right Sidebar: Validation & Publish Action Box */}
          <aside
            style={{
              flex: "1 1 320px",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            {/* Validation Checklist */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "18px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "12px",
                }}
              >
                <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700 }}>
                  Kiểm tra Zod Schema
                </h4>
                <button
                  type="button"
                  onClick={handleValidate}
                  style={{
                    padding: "4px 8px",
                    borderRadius: "6px",
                    border: "1px solid #D3D8D1",
                    backgroundColor: "#FFFFFF",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {isValidating ? "Đang quét..." : "Validate"}
                </button>
              </div>

              {validationError ? (
                <p
                  role="alert"
                  style={{
                    margin: 0,
                    fontSize: "13px",
                    color: "#A12A1E",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {validationError}
                </p>
              ) : changes === null ? (
                <p style={{ margin: 0, fontSize: "13px", color: "#59615A" }}>
                  Bấm Validate để server kiểm bản nháp và liệt kê khác biệt so
                  với bản đang chạy. Publish mở sau khi validate.
                </p>
              ) : changes.length === 0 ? (
                <p style={{ margin: 0, fontSize: "13px", color: "#14502F" }}>
                  Hợp lệ, không khác bản đang chạy.
                </p>
              ) : (
                <ul
                  style={{
                    listStyle: "none",
                    margin: 0,
                    padding: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    fontSize: "12px",
                    maxHeight: "240px",
                    overflowY: "auto",
                  }}
                >
                  {changes.map((c) => (
                    <li
                      key={c.path}
                      style={{
                        display: "flex",
                        gap: "8px",
                        alignItems: "baseline",
                      }}
                    >
                      <Check width={13} height={13} color="#14502F" />
                      <span
                        style={{ color: "#3F4741", wordBreak: "break-all" }}
                      >
                        <b>{c.path}</b>: {JSON.stringify(c.from)} →{" "}
                        {JSON.stringify(c.to)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Economic Impact Card (nếu chọn livestock) */}
            {activeDomain === "livestock" && (
              <section
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "18px",
                }}
              >
                <h4
                  style={{
                    margin: "0 0 10px",
                    fontSize: "14px",
                    fontWeight: 700,
                  }}
                >
                  Ước tính kinh tế ({animal.name})
                </h4>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr auto",
                    gap: "6px",
                    fontSize: "13px",
                  }}
                >
                  <span style={{ color: "#59615A" }}>Xu sinh ra / giờ:</span>
                  <b style={{ color: "#14502F" }}>{xuPerHour} Xu/h</b>
                  <span style={{ color: "#59615A" }}>XP sinh ra / giờ:</span>
                  <b style={{ color: "#14502F" }}>{xpPerHour} XP/h</b>
                  <span style={{ color: "#59615A" }}>Thức ăn / giờ:</span>
                  <b>
                    {Math.round(
                      (60 / animal.cycleMinutes) * animal.feedPerCycle * 10,
                    ) / 10}{" "}
                    phần
                  </b>
                </div>
              </section>
            )}

            {/* Publish Form */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "18px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700 }}>
                Publish {activeDomain}@v{currentVersion + 1}
              </h4>

              <form
                onSubmit={handlePublish}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <label style={{ fontSize: "12px", fontWeight: 600 }}>
                    Môi trường áp dụng
                  </label>
                  <select
                    value={publishScope}
                    onChange={(e) => setPublishScope(e.target.value as any)}
                    style={{
                      height: "38px",
                      border: "1px solid #D3D8D1",
                      borderRadius: "6px",
                      padding: "0 8px",
                      fontSize: "13px",
                    }}
                  >
                    <option value="Staging">Staging (Thử nghiệm)</option>
                    <option value="Production (Canary 10%)">
                      Production (Canary 10%)
                    </option>
                    <option value="Production (Toàn bộ)">
                      Production (Toàn bộ Server)
                    </option>
                  </select>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <label style={{ fontSize: "12px", fontWeight: 600 }}>
                    Lý do publish *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={publishReason}
                    onChange={(e) => setPublishReason(e.target.value)}
                    placeholder={`Ví dụ: Cập nhật thông số ${activeDomain} v${currentVersion + 1} theo PD-08`}
                    style={{
                      border: "1px solid #D3D8D1",
                      borderRadius: "6px",
                      padding: "8px",
                      fontSize: "12px",
                    }}
                  />
                </div>

                {publishScope.includes("Production") && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                      backgroundColor: "#FDECEA",
                      padding: "10px",
                      borderRadius: "6px",
                    }}
                  >
                    <label
                      style={{
                        fontSize: "12px",
                        fontWeight: 700,
                        color: "#B42318",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      <Shield width={13} height={13} />
                      TOTP MFA (6 số):
                    </label>
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      style={{
                        height: "36px",
                        border: "1px solid #B42318",
                        borderRadius: "4px",
                        textAlign: "center",
                        letterSpacing: "0.2em",
                        fontFamily: "'JetBrains Mono', monospace",
                      }}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!validationSuccess}
                  title={validationSuccess ? undefined : "Validate bản nháp trước khi publish"}
                  style={{
                    opacity: validationSuccess ? 1 : 0.5,
                    height: "40px",
                    borderRadius: "6px",
                    backgroundColor: "#1E6B47",
                    color: "#FFFFFF",
                    fontWeight: 600,
                    fontSize: "13px",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                  }}
                >
                  <Upload width={15} height={15} />
                  Xuất bản {activeDomain}@v{currentVersion + 1}
                </button>
              </form>
            </section>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
