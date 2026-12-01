"use client";

import type { AdminPublishResponse } from "@avoria/contracts";
import React, { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Backpack,
  Beef,
  Bike,
  Building2,
  Car,
  Check,
  CloudSun,
  Droplets,
  Heart,
  Home,
  PawPrint,
  RotateCcw,
  ScrollText,
  Shield,
  ShoppingCart,
  Upload,
  User,
  UtensilsCrossed,
  Wheat,
  Zap,
} from "lucide-react";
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
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
import { CharactersEditor } from "./CharactersEditor";
import { VehiclesEditor } from "./VehiclesEditor";
import { cn } from "../../lib/utils";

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
  icon: LucideIcon;
  desc: string;
}[] = [
  {
    id: "shipper",
    label: "Shipper",
    icon: Bike,
    desc: "Tuyến giao hàng, cước Xu/m, tiền boa, mốc VIP và giới hạn ngày",
  },
  {
    id: "weather",
    label: "Thời tiết & Mùa",
    icon: CloudSun,
    desc: "Chu kỳ 4 mùa, khung đổi thời tiết, tỉ lệ mưa và nắng gắt",
  },
  {
    id: "marriage",
    label: "Kết hôn",
    icon: Heart,
    desc: "Điều kiện, nhẫn, chăm vườn, nhiệm vụ đôi và Rương Tân Hôn",
  },
  {
    id: "guild",
    label: "Hợp Tác Xã",
    icon: Building2,
    desc: "5 cấp HTX, quỹ, 3 giống thần thoại, chia thưởng và BXH Phú Nông",
  },
  {
    id: "pets",
    label: "Thú cưng",
    icon: PawPrint,
    desc: "4 loài thú cưng, giá mua, thức ăn, vuốt ve và buff khi no",
  },
  {
    id: "vehicles",
    label: "Xe",
    icon: Car,
    desc: "13 mẫu xe: giá Xu/Kim cương, cấp mở, tốc độ, quãng đường",
  },
  {
    id: "characters",
    label: "Nhân vật",
    icon: User,
    desc: "Nhân vật chọn sẵn: giá, cấp mở, bật/tắt, luật đổi",
  },
  {
    id: "crops",
    label: "Cây trồng",
    icon: Wheat,
    desc: "15 loại cây P1 (lúa mì, dâu tây, cà chua…)",
  },
  {
    id: "livestock",
    label: "Chăn nuôi",
    icon: Beef,
    desc: "Gà, Vịt, Bò Sữa, Heo, Cá Đồng & chuồng trại",
  },
  {
    id: "inventory",
    label: "Túi đồ",
    icon: Backpack,
    desc: "MAX_STACK: 99, 30 ô gốc & các mốc nâng túi",
  },
  {
    id: "energy",
    label: "Thể lực",
    icon: Zap,
    desc: "100 max, hồi 5p/điểm, gieo/chăm/thu hoạch",
  },
  {
    id: "care",
    label: "Chăm sóc & Phân bón",
    icon: Droplets,
    desc: "Sâu bệnh, cỏ dại, héo sau 24h & phân bón",
  },
  {
    id: "home",
    label: "Nâng cấp nhà",
    icon: Home,
    desc: "3 cấp nhà, mở rộng rương & bếp 2 lò",
  },
  {
    id: "shop",
    label: "Cửa hàng & Bữa ăn",
    icon: ShoppingCart,
    desc: "3 bữa ăn ngày & suất bán Xu/Lượng",
  },
  {
    id: "quest",
    label: "Nhiệm vụ",
    icon: ScrollText,
    desc: "Nhiệm vụ tân thủ & 3 nhiệm vụ hằng ngày",
  },
  {
    id: "cooking",
    label: "Bếp nấu",
    icon: UtensilsCrossed,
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

  const [versions, setVersions] = useState<
    { version: number; status: string }[]
  >([]);
  const [versionsError, setVersionsError] = useState("");
  React.useEffect(() => {
    let active = true;
    setVersions([]);
    setVersionsError("");
    adminApi<{ version: number; status: string }[]>(
      `config/${activeDomain}/versions`,
    )
      .then((data) => {
        if (active) setVersions(data);
      })
      .catch((error: Error) => {
        if (active) setVersionsError(error.message);
      });
    return () => {
      active = false;
    };
  }, [activeDomain, domainVersions]);

  const [selectedAnimal, setSelectedAnimal] = useState<string>("COW");
  const [publishScope, setPublishScope] = useState<
    "Staging" | "Production (Canary 10%)" | "Production (Toàn bộ)"
  >("Production (Toàn bộ)");
  const [publishReason, setPublishReason] = useState("");
  const [publication, setPublication] = useState<AdminPublishResponse | null>(
    null,
  );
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
          throw new Error(
            `JSON cấu hình ${activeDomainMeta?.label ?? activeDomain} chưa hợp lệ.`,
          );
        }
        useAdminStore.setState((s) => ({
          rawConfig: { ...s.rawConfig, [activeDomain]: parsed },
        }));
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
    if (
      Number.isInteger(v) &&
      versions.some((item) => item.version === v) &&
      v < currentVersion
    ) {
      rollbackDomainConfig(activeDomain, v);
    }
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
      <div className="space-y-6">
        <PageHeader
          title="Quản lý Cấu hình Game"
          description="Các Domain độc lập theo ADR-026. Chỉnh tham số bản nháp → Kiểm tra Zod Schema → Publish Staging/Prod → Rollback."
        />

        <ConfigEditorial
          publication={publication}
          canPublish={user?.role === "Owner"}
        />

        {/* Lưới chọn Domain */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-2 rounded-xl border border-border bg-muted/35 p-2.5">
          {DOMAIN_OPTIONS.map((domain) => {
            const Icon = domain.icon;
            const isSelected = activeDomain === domain.id;
            const v = domainVersions[domain.id] || 1;
            return (
              <button
                key={domain.id}
                type="button"
                onClick={() => setActiveDomain(domain.id)}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left transition-all cursor-pointer",
                  isSelected
                    ? "border-primary bg-card text-foreground shadow-sm"
                    : "border-transparent bg-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 min-w-0 text-xs font-semibold">
                    <Icon
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        isSelected ? "text-primary" : "text-muted-foreground",
                      )}
                    />
                    <span className="truncate">{domain.label}</span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
                      isSelected
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    v{v}
                  </span>
                </div>
                <span className="w-full truncate text-[11px] text-muted-foreground">
                  {domain.desc}
                </span>
              </button>
            );
          })}
        </div>

        {/* Version Bar */}
        <Card>
          <CardContent className="flex flex-wrap items-center gap-6 px-5 py-4">
            <div className="space-y-0.5">
              <div className="text-[11px] text-muted-foreground">
                Domain đang chọn
              </div>
              <div className="font-mono text-sm font-bold text-primary">
                {activeDomain.toUpperCase()}
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-muted-foreground">
                Bản đang chạy (Live)
              </div>
              <span className="inline-flex rounded-md border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {activeDomain}@v{currentVersion} (Active)
              </span>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-muted-foreground">
                Bản nháp chỉnh sửa
              </div>
              <span className="inline-flex rounded-md border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                {draftVersion}
              </span>
            </div>

            {currentVersion > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRollback}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rollback về v{currentVersion - 1}
              </Button>
            )}

            <div className="ml-auto flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-primary">1. Sửa nháp</span>
              <span className="text-muted-foreground">→</span>
              <span
                className={
                  validationSuccess ? "text-primary" : "text-muted-foreground"
                }
              >
                2. Kiểm tra Schema
              </span>
              <span className="text-muted-foreground">→</span>
              <span className="text-muted-foreground">3. Publish</span>
            </div>
          </CardContent>
        </Card>

        {/* Nội dung chính & Sidebar Publish */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-5 min-w-0">
            <LivestockConfigEditor
              animal={animal}
              selectedAnimal={selectedAnimal}
              setSelectedAnimal={setSelectedAnimal}
            />
            <CropsConfigEditor />
            <OtherConfigEditors />
            {activeDomain === "characters" && <CharactersEditor />}
            {activeDomain === "vehicles" && <VehiclesEditor />}
            {isJsonDraftDomain && (
              <Card>
                <CardHeader className="pb-3">
                  <Label htmlFor="json-draft-config" className="text-sm font-semibold">
                    Bản nháp cấu hình {activeDomainMeta?.label ?? activeDomain}{" "}
                    (JSON)
                  </Label>
                </CardHeader>
                <CardContent>
                  <Textarea
                    id="json-draft-config"
                    className="min-h-96 font-mono text-xs leading-relaxed"
                    spellCheck={false}
                    disabled={isValidating}
                    value={
                      jsonDraftText ??
                      JSON.stringify(activeRawValue ?? {}, null, 2)
                    }
                    onChange={(e) => {
                      setJsonDraftText(e.target.value);
                      setChanges(null);
                      setValidationError("");
                    }}
                  />
                </CardContent>
              </Card>
            )}

            {["shop", "quest", "cooking"].includes(activeDomain) && (
              <Card>
                <CardContent className="p-6 space-y-2">
                  <h3 className="text-base font-bold text-foreground">
                    Cấu hình Domain {activeDomain.toUpperCase()}
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Đang đồng bộ từ packages/game-config theo schema ADR-026. Hỗ
                    trợ validate và publish độc lập từng domain lên môi trường
                    Staging/Production.
                  </p>
                </CardContent>
              </Card>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-5">
            {/* Validation Checklist */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <CardTitle className="text-sm">Kiểm tra Zod Schema</CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleValidate}
                  disabled={isValidating}
                  className="h-7 px-2.5 text-xs"
                >
                  {isValidating ? "Đang quét…" : "Validate"}
                </Button>
              </CardHeader>
              <CardContent>
                {validationError ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500 whitespace-pre-wrap"
                  >
                    {validationError}
                  </p>
                ) : changes === null ? (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Bấm Validate để server kiểm bản nháp và liệt kê khác biệt so
                    với bản đang chạy. Publish chỉ mở sau khi validate thành
                    công.
                  </p>
                ) : changes.length === 0 ? (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    Hợp lệ, không khác bản đang chạy.
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs max-h-60 overflow-y-auto">
                    {changes.map((c) => (
                      <li key={c.path} className="flex items-start gap-2">
                        <Check className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-500" />
                        <span className="break-all text-muted-foreground">
                          <strong className="font-mono text-foreground">
                            {c.path}
                          </strong>
                          : {JSON.stringify(c.from)} → {JSON.stringify(c.to)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Economic Impact Card */}
            {activeDomain === "livestock" && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">
                    Ước tính kinh tế ({animal.name})
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-[1fr_auto] gap-y-2 text-xs">
                  <span className="text-muted-foreground">
                    Xu sinh ra / giờ
                  </span>
                  <strong className="font-mono text-primary tabular-nums">
                    {xuPerHour} Xu/h
                  </strong>
                  <span className="text-muted-foreground">
                    XP sinh ra / giờ
                  </span>
                  <strong className="font-mono text-primary tabular-nums">
                    {xpPerHour} XP/h
                  </strong>
                  <span className="text-muted-foreground">Thức ăn / giờ</span>
                  <strong className="font-mono text-foreground tabular-nums">
                    {Math.round(
                      (60 / animal.cycleMinutes) * animal.feedPerCycle * 10,
                    ) / 10}{" "}
                    phần
                  </strong>
                </CardContent>
              </Card>
            )}

            {/* Publish Form */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">
                  Publish {activeDomain}@v{currentVersion + 1}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handlePublish} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Môi trường áp dụng</Label>
                    <Select
                      value={publishScope}
                      onValueChange={(val) =>
                        setPublishScope(
                          val as
                            | "Staging"
                            | "Production (Canary 10%)"
                            | "Production (Toàn bộ)",
                        )
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Staging">
                          Staging (Thử nghiệm)
                        </SelectItem>
                        <SelectItem value="Production (Canary 10%)">
                          Production (Canary 10%)
                        </SelectItem>
                        <SelectItem value="Production (Toàn bộ)">
                          Production (Toàn bộ Server)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Lý do publish <span className="text-destructive">*</span>
                    </Label>
                    <Textarea
                      rows={2}
                      required
                      value={publishReason}
                      onChange={(e) => setPublishReason(e.target.value)}
                      placeholder={`Ví dụ: Cập nhật thông số ${activeDomain} v${currentVersion + 1} theo PD-08`}
                      className="text-xs min-h-[64px]"
                    />
                  </div>

                  {publishScope.includes("Production") && (
                    <div className="space-y-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3">
                      <Label className="flex items-center gap-1.5 text-xs font-semibold text-rose-500">
                        <Shield className="h-3.5 w-3.5" />
                        TOTP MFA (6 chữ số)
                      </Label>
                      <Input
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="123456"
                        value={totpCode}
                        onChange={(e) =>
                          setTotpCode(
                            e.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                        className="h-9 border-rose-500/40 text-center font-mono tracking-[0.25em] tabular-nums"
                      />
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={!validationSuccess || publishing}
                    title={
                      validationSuccess
                        ? undefined
                        : "Validate bản nháp trước khi publish"
                    }
                    className="w-full font-semibold"
                  >
                    <Upload className="h-4 w-4" />
                    Xuất bản {activeDomain}@v{currentVersion + 1}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
