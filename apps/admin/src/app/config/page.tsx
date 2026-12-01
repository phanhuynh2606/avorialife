"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { adminApi } from "../../lib/admin-api";
import { useAdminStore } from "../../lib/admin-store";
import { ConfigDomain } from "../../lib/admin-mock-data";
import {
  Button,
  Input,
  Label,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  useTableSort,
} from "../../components/ui";
import { Check, RotateCcw, Upload, Shield, Edit3 } from "lucide-react";
import { CharactersEditor } from "./CharactersEditor";
import { VehiclesEditor } from "./VehiclesEditor";

const DOMAIN_OPTIONS: {
  id: ConfigDomain;
  label: string;
  icon: string;
  desc: string;
}[] = [
  {
    id: "marriage",
    label: "Kết hôn",
    icon: "💍",
    desc: "Điều kiện, nhẫn, chăm vườn, nhiệm vụ đôi và Rương Tân Hôn",
  },
  {
    id: "vehicles",
    label: "Xe",
    icon: "🚗",
    desc: "13 mẫu xe: giá Xu/Kim cương, cấp mở, tốc độ, quãng đường",
  },
  {
    id: "characters",
    label: "Nhân vật",
    icon: "🧍",
    desc: "Nhân vật chọn sẵn: giá, cấp mở, bật/tắt, luật đổi",
  },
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
    rawConfig,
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

  const [versions, setVersions] = useState<{ version: number; status: string }[]>([]);
  const [versionsError, setVersionsError] = useState("");
  React.useEffect(() => {
    let active = true;
    setVersions([]);
    setVersionsError("");
    adminApi<{ version: number; status: string }[]>(`config/${activeDomain}/versions`)
      .then((data) => { if (active) setVersions(data); })
      .catch((error: Error) => { if (active) setVersionsError(error.message); });
    return () => { active = false; };
  }, [activeDomain, domainVersions]);

  const [activeLivestockTab, setActiveLivestockTab] = useState<
    "animals" | "barns" | "feed"
  >("animals");
  const [selectedAnimal, setSelectedAnimal] = useState<string>("COW");
  const [selectedCropCode, setSelectedCropCode] =
    useState<string>("seed_wheat");

  const {
    sortKey: cropSortKey,
    sortDir: cropSortDir,
    toggleSort: toggleCropSort,
    sortRows: sortCropRows,
  } = useTableSort<
    "name" | "code" | "unlockLevel" | "seedCostXu" | "growSeconds" | "harvestQuantity" | "sellXuPerUnit" | "xpReward"
  >();
  const sortedCrops = sortCropRows(Object.values(cropsConfig), {
    name: (c) => c.name,
    code: (c) => c.code,
    unlockLevel: (c) => c.unlockLevel,
    seedCostXu: (c) => c.seedCostXu,
    growSeconds: (c) => c.growSeconds,
    harvestQuantity: (c) => c.harvestQuantity,
    sellXuPerUnit: (c) => c.sellXuPerUnit,
    xpReward: (c) => c.xpReward,
  });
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
  const [marriageText, setMarriageText] = useState<string | null>(null);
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
    rawConfig,
  ]);
  React.useEffect(() => setMarriageText(null), [activeDomain, rawConfig.marriage]);

  const handleValidate = async () => {
    setIsValidating(true);
    setValidationError("");
    try {
      if (activeDomain === "marriage" && marriageText !== null) {
        let marriage: unknown;
        try {
          marriage = JSON.parse(marriageText);
        } catch {
          throw new Error("JSON cấu hình kết hôn chưa hợp lệ.");
        }
        useAdminStore.setState((s) => ({ rawConfig: { ...s.rawConfig, marriage } }));
      }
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
        `Nạp phiên bản nào của ${activeDomain} vào bản nháp? ${versionsError || `Có: ${versions.map((item) => item.version).join(", ")}`}`,
        String(currentVersion - 1),
      ),
    );
    if (Number.isInteger(v) && versions.some((item) => item.version === v) && v < currentVersion)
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
              <Button
                key={domain.id}
                type="button"
                variant="ghost"
                onClick={() => setActiveDomain(domain.id)}
                className={`h-auto flex-col items-start justify-start gap-0.5 px-3 py-2.5 text-left whitespace-normal ${
                  isSelected
                    ? "border border-[#1E6B47] bg-white text-[#1E6B47] shadow-sm hover:bg-white hover:text-[#1E6B47]"
                    : "border border-transparent text-[#59615A]"
                }`}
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
              </Button>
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRollback}
              className="h-8 px-3 text-xs font-semibold text-[#59615A]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rollback về v{currentVersion - 1}
            </Button>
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
                    <Button
                      key={t.id}
                      type="button"
                      variant={activeLivestockTab === t.id ? "default" : "ghost"}
                      size="sm"
                      onClick={() => setActiveLivestockTab(t.id as any)}
                      className={
                        activeLivestockTab === t.id
                          ? "h-9 px-3.5 text-[13px] font-semibold"
                          : "h-9 px-3.5 text-[13px] font-semibold bg-[#F6F7F5] text-[#59615A]"
                      }
                    >
                      {t.label}
                    </Button>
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
                        <div className="flex flex-col gap-1">
                          <Label className="text-xs">Giá con giống (Xu)</Label>
                          <Input
                            type="number"
                            value={animal.animalCostXu}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                animalCostXu: parseInt(e.target.value) || 0,
                              })
                            }
                            className="h-9 text-[13px]"
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            {animal.type === "COW"
                              ? "200 Xu (chuồng cấp 1 là 1.500 Xu)"
                              : "Giá mua tại tiệm"}
                          </span>
                        </div>

                        <div className="flex flex-col gap-1">
                          <Label className="text-xs">
                            Chu kỳ sinh trưởng (phút)
                          </Label>
                          <Input
                            type="number"
                            value={animal.cycleMinutes}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                cycleMinutes: parseInt(e.target.value) || 0,
                              })
                            }
                            className="h-9 text-[13px]"
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            Thời gian chờ thu hoạch
                          </span>
                        </div>

                        <div className="flex flex-col gap-1">
                          <Label className="text-xs">
                            Thức ăn tiêu hao / chu kỳ
                          </Label>
                          <Input
                            type="number"
                            value={animal.feedPerCycle}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                feedPerCycle: parseInt(e.target.value) || 0,
                              })
                            }
                            className="h-9 text-[13px]"
                          />
                          <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                            Phần cám / cỏ tiêu thụ
                          </span>
                        </div>

                        <div className="flex flex-col gap-1">
                          <Label className="text-xs">
                            XP nhận được / chu kỳ
                          </Label>
                          <Input
                            type="number"
                            value={animal.xpPerCycle}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                xpPerCycle: parseInt(e.target.value) || 0,
                              })
                            }
                            className="h-9 text-[13px]"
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
                    <Table className="text-[13px]">
                      <TableHeader>
                        <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                          <TableHead className="px-3 h-10">Chuồng</TableHead>
                          <TableHead className="px-3 h-10">
                            Bậc 1 (Mở khóa)
                          </TableHead>
                          <TableHead className="px-3 h-10">
                            Bậc 2 (Nâng cấp)
                          </TableHead>
                          <TableHead className="px-3 h-10">
                            Bậc 3 (Nâng cấp)
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Chuồng Gà / Vịt (CHICKEN)
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 7 · 4 con · <b>300 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 10 · 6 con · <b>800 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 16 · 8 con · <b>1.500 Xu</b>
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Chuồng Bò Sữa (COW)
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 12 · 4 con · <b>1.500 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 14 · 6 con · <b>2.500 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 18 · 8 con · <b>4.000 Xu</b>
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Chuồng Heo (PIG)
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 14 · 4 con · <b>1.200 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 16 · 6 con · <b>2.000 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 20 · 8 con · <b>3.500 Xu</b>
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Ao Cá Đồng (FISH)
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 17 · 4 con · <b>2.500 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 18 · 6 con · <b>4.000 Xu</b>
                          </TableCell>
                          <TableCell className="p-3">
                            Lv 20 · 8 con · <b>6.500 Xu</b>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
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
                    <Table className="text-[13px]">
                      <TableHeader>
                        <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                          <TableHead className="px-3 h-10">Thức ăn</TableHead>
                          <TableHead className="px-3 h-10">Mã Item</TableHead>
                          <TableHead className="px-3 h-10">
                            Bao mua Shop (10 phần)
                          </TableHead>
                          <TableHead className="px-3 h-10">
                            Công thức tự làm (1 phần)
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Cám Gà / Vịt
                          </TableCell>
                          <TableCell className="p-3 font-mono">
                            feed_chicken
                          </TableCell>
                          <TableCell className="p-3">50 Xu</TableCell>
                          <TableCell className="p-3">
                            1 Lúa Mì (crop_wheat)
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Cỏ Khô (Bò Sữa)
                          </TableCell>
                          <TableCell className="p-3 font-mono">
                            feed_cow
                          </TableCell>
                          <TableCell className="p-3">150 Xu</TableCell>
                          <TableCell className="p-3">
                            1 Lúa Mì + 1 Bắp Ngô
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Cám Heo
                          </TableCell>
                          <TableCell className="p-3 font-mono">
                            feed_pig
                          </TableCell>
                          <TableCell className="p-3">200 Xu</TableCell>
                          <TableCell className="p-3">
                            1 Bắp Ngô + 1 Cà Rốt
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="p-3 font-semibold">
                            Thính Cá
                          </TableCell>
                          <TableCell className="p-3 font-mono">
                            feed_fish
                          </TableCell>
                          <TableCell className="p-3">100 Xu</TableCell>
                          <TableCell className="p-3">1 Bắp Ngô</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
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
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Giá hạt mua (Xu)</Label>
                      <Input
                        type="number"
                        value={selectedCrop.seedCostXu}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            seedCostXu: parseInt(e.target.value) || 0,
                          })
                        }
                        className="h-9 px-2 text-[13px]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Thời gian chín (giây)</Label>
                      <Input
                        type="number"
                        value={selectedCrop.growSeconds}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            growSeconds: parseInt(e.target.value) || 0,
                          })
                        }
                        className="h-9 px-2 text-[13px]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Sản lượng thu</Label>
                      <Input
                        type="number"
                        value={selectedCrop.harvestQuantity}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            harvestQuantity: parseInt(e.target.value) || 0,
                          })
                        }
                        className="h-9 px-2 text-[13px]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">Giá bán / đơn vị (Xu)</Label>
                      <Input
                        type="number"
                        value={selectedCrop.sellXuPerUnit}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            sellXuPerUnit: parseInt(e.target.value) || 0,
                          })
                        }
                        className="h-9 px-2 text-[13px]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs">XP thu hoạch</Label>
                      <Input
                        type="number"
                        value={selectedCrop.xpReward}
                        onChange={(e) =>
                          updateCropItem(selectedCrop.code, {
                            xpReward: parseInt(e.target.value) || 0,
                          })
                        }
                        className="h-9 px-2 text-[13px]"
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
                  <div className="overflow-x-auto">
                    <Table className="text-[13px]">
                      <TableHeader>
                        <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                          <SortableTableHead sortKey="name" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("name")} className="px-3 h-10">Cây trồng</SortableTableHead>
                          <SortableTableHead sortKey="code" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("code")} className="px-3 h-10">Mã hạt</SortableTableHead>
                          <SortableTableHead sortKey="unlockLevel" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("unlockLevel")} className="px-3 h-10">Cấp mở</SortableTableHead>
                          <SortableTableHead sortKey="seedCostXu" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("seedCostXu")} align="right" className="px-3 h-10">
                            Giá hạt (Xu)
                          </SortableTableHead>
                          <SortableTableHead sortKey="growSeconds" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("growSeconds")} align="right" className="px-3 h-10">
                            Thời gian chín
                          </SortableTableHead>
                          <SortableTableHead sortKey="harvestQuantity" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("harvestQuantity")} align="right" className="px-3 h-10">
                            Sản lượng
                          </SortableTableHead>
                          <SortableTableHead sortKey="sellXuPerUnit" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("sellXuPerUnit")} align="right" className="px-3 h-10">
                            Giá bán/đv
                          </SortableTableHead>
                          <SortableTableHead sortKey="xpReward" activeKey={cropSortKey} direction={cropSortDir} onSort={() => toggleCropSort("xpReward")} align="right" className="px-3 h-10">
                            XP
                          </SortableTableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedCrops.map((crop) => {
                          const isSel = selectedCropCode === crop.code;
                          return (
                            <TableRow
                              key={crop.code}
                              onClick={() => setSelectedCropCode(crop.code)}
                              className={
                                isSel
                                  ? "bg-[#F0F6F2] hover:bg-[#F0F6F2] cursor-pointer"
                                  : "cursor-pointer"
                              }
                            >
                              <TableCell
                                className={`px-3 py-2.5 font-semibold ${
                                  isSel ? "text-[#1E6B47]" : ""
                                }`}
                              >
                                {crop.name} {isSel && "✏️"}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 font-mono text-[#59615A]">
                                {crop.code}
                              </TableCell>
                              <TableCell className="px-3 py-2.5">
                                Lv {crop.unlockLevel}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right">
                                {crop.seedCostXu} Xu
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right">
                                {crop.growSeconds >= 3600
                                  ? `${crop.growSeconds / 3600}h`
                                  : `${crop.growSeconds / 60}p`}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right">
                                {crop.harvestQuantity} đv
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right text-[#1E6B47] font-semibold">
                                {crop.sellXuPerUnit} Xu
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right font-bold text-[#14502F]">
                                +{crop.xpReward} XP
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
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
                    <Label className="text-xs text-[#59615A]">
                      Sức chứa mỗi ô đồ (MAX_STACK)
                    </Label>
                    <Input
                      type="number"
                      value={inventoryConfig.MAX_STACK}
                      onChange={(e) =>
                        updateInventoryConfig({
                          MAX_STACK: parseInt(e.target.value) || 0,
                        })
                      }
                      className="h-[38px] text-base font-bold text-[#1E6B47] bg-white"
                    />
                  </div>
                  <div className="p-3.5 bg-[#F6F7F5] rounded-lg flex flex-col gap-1.5">
                    <Label className="text-xs text-[#59615A]">
                      Số ô cơ bản ban đầu (BASE_SLOTS)
                    </Label>
                    <Input
                      type="number"
                      value={inventoryConfig.BASE_SLOTS}
                      onChange={(e) =>
                        updateInventoryConfig({
                          BASE_SLOTS: parseInt(e.target.value) || 0,
                        })
                      }
                      className="h-[38px] text-base font-bold text-[#1E6B47] bg-white"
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
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                        <TableHead className="px-3 h-9">Bậc mở</TableHead>
                        <TableHead className="px-3 h-9">Sức chứa mới</TableHead>
                        <TableHead className="px-3 h-9">Cấp yêu cầu</TableHead>
                        <TableHead className="px-3 h-9 text-right">
                          Chi phí Xu
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {inventoryConfig.bagUpgrades.map((u, i) => (
                        <TableRow key={i}>
                          <TableCell className="px-3 py-2.5 font-semibold">
                            Nâng cấp #{i + 1}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">{u.slots} ô</TableCell>
                          <TableCell className="px-3 py-2.5">
                            Lv {u.unlockLevel}
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-right font-bold text-[#1E6B47]">
                            {u.costXu.toLocaleString("vi-VN")} Xu
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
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
                      <Label className="text-xs text-[#59615A]">
                        {item.label}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          value={item.val}
                          onChange={(e) =>
                            updateEnergyConfig({
                              [item.key]: parseInt(e.target.value) || 0,
                            })
                          }
                          className="h-[34px] px-2 text-sm font-bold text-[#14502F] bg-white"
                        />
                        <span className="text-xs text-[#59615A] whitespace-nowrap">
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
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 bg-[#F6F7F5] rounded-lg flex flex-col gap-1">
                    <Label className="text-xs text-[#59615A]">
                      Tỷ lệ sâu bệnh (0.0 – 1.0)
                    </Label>
                    <Input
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
                      className="h-[34px] px-2 text-sm font-bold bg-white"
                    />
                  </div>
                  <div className="p-3 bg-[#F6F7F5] rounded-lg flex flex-col gap-1">
                    <Label className="text-xs text-[#59615A]">
                      Tỷ lệ cỏ dại (0.0 – 1.0)
                    </Label>
                    <Input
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
                      className="h-[34px] px-2 text-sm font-bold bg-white"
                    />
                  </div>
                  <div className="p-3 bg-[#F6F7F5] rounded-lg flex flex-col gap-1">
                    <Label className="text-xs text-[#59615A]">
                      Héo sau (giây, 86400 = 24h)
                    </Label>
                    <Input
                      type="number"
                      value={careConfig.witherAfterSeconds}
                      onChange={(e) =>
                        updateCareConfig({
                          witherAfterSeconds: parseInt(e.target.value) || 0,
                        })
                      }
                      className="h-[34px] px-2 text-sm font-bold bg-white"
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
                  <Table className="text-[13px]">
                    <TableHeader>
                      <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                        <TableHead className="px-3 h-9">Phân bón</TableHead>
                        <TableHead className="px-3 h-9">Mã Code</TableHead>
                        <TableHead className="px-3 h-9">Cấp mở</TableHead>
                        <TableHead className="px-3 h-9">Giá mua</TableHead>
                        <TableHead className="px-3 h-9 text-right">
                          Giảm thời gian chín
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Object.values(careConfig.fertilizers).map((f) => (
                        <TableRow key={f.code}>
                          <TableCell className="px-3 py-2.5 font-semibold">
                            {f.name}
                          </TableCell>
                          <TableCell className="px-3 py-2.5 font-mono">
                            {f.code}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            Lv {f.unlockLevel}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            {f.priceXu} Xu
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-right font-bold text-[#1E6B47]">
                            -{f.reduction * 100}%
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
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
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                      <TableHead className="px-3 h-10">Cấp nhà</TableHead>
                      <TableHead className="px-3 h-10">Cấp mở khóa</TableHead>
                      <TableHead className="px-3 h-10">Chi phí Xu</TableHead>
                      <TableHead className="px-3 h-10">Thời gian xây</TableHead>
                      <TableHead className="px-3 h-10">Rương đồ</TableHead>
                      <TableHead className="px-3 h-10">Tiện ích mở khóa</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {homeConfig.houseLevels.map((h) => (
                      <TableRow key={h.level}>
                        <TableCell className="p-3 font-semibold">
                          Nhà Cấp {h.level}
                        </TableCell>
                        <TableCell className="p-3">Lv {h.unlockLevel}</TableCell>
                        <TableCell className="p-3 font-bold text-[#1E6B47]">
                          {h.costXu > 0
                            ? `${h.costXu.toLocaleString("vi-VN")} Xu`
                            : "Miễn phí"}
                        </TableCell>
                        <TableCell className="p-3">
                          {h.buildMinutes > 0
                            ? `${h.buildMinutes} phút`
                            : "Ngay lập tức"}
                        </TableCell>
                        <TableCell className="p-3">
                          <b>{h.chestSlots} ô</b>
                        </TableCell>
                        <TableCell className="p-3">
                          {h.unlocks.join(", ")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {activeDomain === "characters" && <CharactersEditor />}
            {activeDomain === "vehicles" && <VehiclesEditor />}
            {activeDomain === "marriage" && (
              <div className="space-y-2 rounded-xl border bg-white p-5">
                <Label htmlFor="marriage-config">Bản nháp cấu hình kết hôn (JSON)</Label>
                <Textarea
                  id="marriage-config"
                  className="min-h-96 font-mono text-sm"
                  spellCheck={false}
                  disabled={isValidating}
                  value={marriageText ?? JSON.stringify(rawConfig.marriage ?? {}, null, 2)}
                  onChange={(e) => { setMarriageText(e.target.value); setChanges(null); setValidationError(""); }}
                />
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
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleValidate}
                  className="h-7 px-2.5 text-xs font-semibold"
                >
                  {isValidating ? "Đang quét..." : "Validate"}
                </Button>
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

              <form onSubmit={handlePublish} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Môi trường áp dụng</Label>
                  <Select
                    value={publishScope}
                    onValueChange={(val) => setPublishScope(val as any)}
                  >
                    <SelectTrigger className="h-[38px] text-[13px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Staging">Staging (Thử nghiệm)</SelectItem>
                      <SelectItem value="Production (Canary 10%)">
                        Production (Canary 10%)
                      </SelectItem>
                      <SelectItem value="Production (Toàn bộ)">
                        Production (Toàn bộ Server)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Lý do publish *</Label>
                  <Textarea
                    rows={2}
                    required
                    value={publishReason}
                    onChange={(e) => setPublishReason(e.target.value)}
                    placeholder={`Ví dụ: Cập nhật thông số ${activeDomain} v${currentVersion + 1} theo PD-08`}
                    className="text-xs min-h-[60px]"
                  />
                </div>

                {publishScope.includes("Production") && (
                  <div className="flex flex-col gap-1 bg-[#FDECEA] p-2.5 rounded-md">
                    <Label className="text-xs font-bold text-[#B42318] flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5" />
                      TOTP MFA (6 số):
                    </Label>
                    <Input
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      className="h-9 border-[#B42318] text-center tracking-[0.2em] font-mono bg-white"
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={!validationSuccess}
                  title={validationSuccess ? undefined : "Validate bản nháp trước khi publish"}
                  className="h-10 text-[13px] font-semibold"
                >
                  <Upload className="w-4 h-4" />
                  Xuất bản {activeDomain}@v{currentVersion + 1}
                </Button>
              </form>
            </section>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
