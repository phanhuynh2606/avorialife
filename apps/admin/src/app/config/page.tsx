"use client";

import type { AdminPublishResponse } from "@avoria/contracts";
import React, { useState } from "react";
import { ConfigEditorial } from "../../components/config/ConfigEditorial";
import { CropsConfigEditor } from "../../components/config/CropsConfigEditor";
import { LivestockConfigEditor } from "../../components/config/LivestockConfigEditor";
import { OtherConfigEditors } from "../../components/config/OtherConfigEditors";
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
  Textarea,
} from "../../components/ui";
import { Check, RotateCcw, Upload, Shield } from "lucide-react";
import { CharactersEditor } from "./CharactersEditor";
import { VehiclesEditor } from "./VehiclesEditor";

const JSON_DRAFT_DOMAINS: ReadonlySet<ConfigDomain> = new Set([
  "shipper",
  "weather",
  "marriage",
  "guild",
  "pets",
]);

const DOMAIN_OPTIONS: {
  id: ConfigDomain;
  label: string;
  icon: string;
  desc: string;
}[] = [
  {
    id: "shipper",
    label: "Shipper",
    icon: "🛵",
    desc: "Tuyến giao hàng, cước Xu/m, tiền boa, mốc VIP và giới hạn ngày",
  },
  {
    id: "weather",
    label: "Thời tiết & Mùa",
    icon: "🌦️",
    desc: "Chu kỳ 4 mùa, khung đổi thời tiết, tỉ lệ mưa và nắng gắt",
  },
  {
    id: "marriage",
    label: "Kết hôn",
    icon: "💍",
    desc: "Điều kiện, nhẫn, chăm vườn, nhiệm vụ đôi và Rương Tân Hôn",
  },
  {
    id: "guild",
    label: "Hợp Tác Xã",
    icon: "🏛️",
    desc: "5 cấp HTX, quỹ, 3 giống thần thoại, chia thưởng và BXH Phú Nông",
  },
  {
    id: "pets",
    label: "Thú cưng",
    icon: "🐾",
    desc: "4 loài thú cưng, giá mua, thức ăn, vuốt ve và buff khi no",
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
    user,
    domainVersions,
    cropsConfig,
    livestockMap,
    inventoryConfig,
    energyConfig,
    careConfig,
    homeConfig,
    rawConfig,
    setActiveDomain,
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

  const [selectedAnimal, setSelectedAnimal] = useState<string>("COW");
  const [publishScope, setPublishScope] = useState<
    "Staging" | "Production (Canary 10%)" | "Production (Toàn bộ)"
  >("Production (Toàn bộ)");
  const [publishReason, setPublishReason] = useState("");
  const [publication, setPublication] = useState<AdminPublishResponse | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  // null = chưa kiểm bản nháp hiện tại; publish chỉ mở sau khi server validate xong
  const [changes, setChanges] = useState<
    { path: string; from: unknown; to: unknown }[] | null
  >(null);
  const [validationError, setValidationError] = useState("");
  const [jsonDraftText, setJsonDraftText] = useState<string | null>(null);
  const isJsonDraftDomain = JSON_DRAFT_DOMAINS.has(activeDomain);
  const activeDomainMeta = DOMAIN_OPTIONS.find((d) => d.id === activeDomain);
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
  const activeRawValue = rawConfig[activeDomain];
  React.useEffect(() => setJsonDraftText(null), [activeDomain, activeRawValue]);

  const handleValidate = async () => {
    setIsValidating(true);
    setValidationError("");
    try {
      if (isJsonDraftDomain && jsonDraftText !== null) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(jsonDraftText);
        } catch {
          throw new Error(`JSON cấu hình ${activeDomainMeta?.label ?? activeDomain} chưa hợp lệ.`);
        }
        useAdminStore.setState((s) => ({ rawConfig: { ...s.rawConfig, [activeDomain]: parsed } }));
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
    if (!validationSuccess || publishing) return;
    setPublishing(true);
    const res = await publishDomainConfig(
      activeDomain,
      publishScope,
      publishReason,
      totpCode,
    );
    setPublishing(false);
    if (!res) return;
    setPublication(res);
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


  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <PageHeader
          title="Quản lý Cấu hình Game (Gameplay Config)"
          description="9 Domain độc lập theo ADR-026. Mọi domain đều có thể sửa tham số nháp trực tiếp → Kiểm tra Zod → Publish Staging/Prod → Rollback."
        />

        <ConfigEditorial publication={publication} canPublish={user?.role === "Owner"} />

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
            <LivestockConfigEditor animal={animal} selectedAnimal={selectedAnimal} setSelectedAnimal={setSelectedAnimal} />
            <CropsConfigEditor />
            <OtherConfigEditors />
            {activeDomain === "characters" && <CharactersEditor />}
            {activeDomain === "vehicles" && <VehiclesEditor />}
            {isJsonDraftDomain && (
              <div className="space-y-2 rounded-xl border bg-white p-5">
                <Label htmlFor="json-draft-config">
                  Bản nháp cấu hình {activeDomainMeta?.label ?? activeDomain} (JSON)
                </Label>
                <Textarea
                  id="json-draft-config"
                  className="min-h-96 font-mono text-sm"
                  spellCheck={false}
                  disabled={isValidating}
                  value={jsonDraftText ?? JSON.stringify(activeRawValue ?? {}, null, 2)}
                  onChange={(e) => { setJsonDraftText(e.target.value); setChanges(null); setValidationError(""); }}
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
                  disabled={!validationSuccess || publishing}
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
