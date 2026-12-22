"use client";

import { EmptyList } from "../../components/EmptyList";
import { CodeDetails } from "../../components/CodeDetails";
import type { AdminPublishResponse } from "@avoria/contracts";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, RotateCcw, Search, Shield, Upload } from "lucide-react";
import { CodeComparison } from "../../components/config/CodeComparison";
import { ConfigEditorial } from "../../components/config/ConfigEditorial";
import { CropsConfigEditor } from "../../components/config/CropsConfigEditor";
import { LivestockConfigEditor } from "../../components/config/LivestockConfigEditor";
import { OtherConfigEditors } from "../../components/config/OtherConfigEditors";
import { StructuredConfig } from "../../components/config/StructuredConfig";
import { AdminShell } from "../../components/AdminShell";
import {
  CONFIG_DOMAINS_META,
  CONFIG_DOMAIN_MAP,
  DOMAIN_GROUPS,
  formatHumanValue,
  formatPathLabel,
  type DomainGroupId,
} from "../../constants/config-meta";
import { configFieldErrors } from "../../lib/config-schema";
import { ConfigFieldResults } from "../../components/config/ConfigFieldResults";
import { adminApi, useTotpRequired } from "../../lib/admin-api";
import { draftPayload, useAdminStore, useCan } from "../../lib/admin-store";
import { ConfigDomain } from "../../lib/admin-mock-data";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
  PageHeader,
  Textarea,
} from "../../components/ui";
import { CharactersEditor } from "./CharactersEditor";
import { VehiclesEditor } from "./VehiclesEditor";
import { cn } from "../../lib/utils";

// Các domain đã có màn chỉnh sửa thiết kế riêng
const SPECIALIZED_DOMAINS: ReadonlySet<ConfigDomain> = new Set([
  "livestock",
  "crops",
  "inventory",
  "energy",
  "care",
  "home",
  "characters",
  "vehicles",
]);

function ConfigManagementContent() {
  const searchParams = useSearchParams();
  const store = useAdminStore();
  const {
    activeDomain,
    domainVersions,
    livestockMap,
    rawConfig,
    publishedConfig,
    configLoaded,
    configError,
    loadAll,
    setActiveDomain,
    publishDomainConfig,
    rollbackDomainConfig,
    validateDomainConfig,
    loadDraft,
  } = store;
  const draft = draftPayload(store, activeDomain);

  const canPublish = useCan("config.publish");
  const [choosing, setChoosing] = useState(false);
  const [groupFilter, setGroupFilter] = useState<"all" | DomainGroupId>("all");
  const [domainSearch, setDomainSearch] = useState("");
  const [versions, setVersions] = useState<
    { version: number; status: string }[]
  >([]);
  const [versionsError, setVersionsError] = useState("");
  const [rollbackOpen, setRollbackOpen] = useState(false);

  const [selectedAnimal, setSelectedAnimal] = useState<string>("COW");
  const [publishReason, setPublishReason] = useState("");
  const [publication, setPublication] = useState<AdminPublishResponse | null>(
    null,
  );
  const [publishing, setPublishing] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const totpRequired = useTotpRequired();
  const [isValidating, setIsValidating] = useState(false);
  // null = chưa kiểm bản nháp hiện tại; publish chỉ mở sau khi server validate xong
  const [changes, setChanges] = useState<
    { path: string; from: unknown; to: unknown }[] | null
  >(null);
  const [fieldQuery, setFieldQuery] = useState("");
  const [invalidPaths, setInvalidPaths] = useState<string[]>([]);
  const [dialog, setDialog] = useState<"changes" | "publish" | null>(null);
  const [validationError, setValidationError] = useState("");

  // Đồng bộ domain từ URL ?domain=... (khi mở từ trang Tra cứu Cấu hình)
  useEffect(() => {
    const param = searchParams.get("domain") as ConfigDomain | null;
    if (param && param in CONFIG_DOMAIN_MAP) {
      setActiveDomain(param);
    }
  }, [searchParams, setActiveDomain]);

  useEffect(() => {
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

  const activeDomainMeta = CONFIG_DOMAIN_MAP[activeDomain];
  // 0 thay đổi thì publish chỉ tạo version trùng nội dung → khoá luôn
  const validationSuccess =
    changes !== null && changes.length > 0 && !validationError;
  const currentVersion = domainVersions[activeDomain] || 1;
  const draftVersion = `v${currentVersion + 1}`;
  const isSpecializedDomain = SPECIALIZED_DOMAINS.has(activeDomain);

  const filteredDomains = useMemo(() => {
    const q = domainSearch.trim().toLowerCase();
    return CONFIG_DOMAINS_META.filter((meta) => {
      if (groupFilter !== "all" && meta.group !== groupFilter) return false;
      if (!q) return true;
      return (
        meta.label.toLowerCase().includes(q) ||
        meta.id.toLowerCase().includes(q) ||
        meta.desc.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, domainSearch]);

  useEffect(() => {
    setFieldQuery("");
    setInvalidPaths([]);
    setPublishReason("");
    setTotpCode("");
  }, [activeDomain]);

  useEffect(() => {
    setChanges(null);
    setValidationError("");
    setDialog(null);
  }, [activeDomain, draft]);

  const errors = invalidPaths.length
    ? configFieldErrors(activeDomain, draft)
    : new Map<string, string>();

  const handleValidate = async () => {
    setIsValidating(true);
    setValidationError("");
    const current = () => {
      const state = useAdminStore.getState();
      return (
        activeDomain === state.activeDomain &&
        draft === draftPayload(state, activeDomain)
      );
    };
    try {
      const result = await validateDomainConfig(activeDomain);
      if (!current()) return;
      setInvalidPaths([]);
      setChanges(result.changes);
    } catch (e) {
      if (!current()) return;
      setChanges(null);
      const message = (e as Error).message;
      setValidationError(message);
      const issues = configFieldErrors(activeDomain, draft);
      if (issues.size && message.startsWith("Config ")) {
        setFieldQuery("");
        setInvalidPaths([...issues.keys()]);
      }
    } finally {
      setIsValidating(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validationSuccess || publishing) return;
    setPublishing(true);
    const res = await publishDomainConfig(
      activeDomain,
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

  // Chưa có bản Published thật thì không hiện form: tránh sửa/publish trên dữ liệu rỗng
  if (!configLoaded) {
    return (
      <AdminShell>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            {configError ? (
              <>
                <p role="alert" className="text-sm text-rose-500">
                  Không tải được cấu hình: {configError}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => loadAll()}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Thử lại
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Đang tải cấu hình đang chạy…
              </p>
            )}
          </CardContent>
        </Card>
      </AdminShell>
    );
  }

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

  const rollbackCandidates = versions.filter((v) => v.version < currentVersion);

  return (
    <AdminShell>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <PageHeader
          title="Sửa cấu hình game"
          description={`${CONFIG_DOMAINS_META.length} phân hệ. Kiểm tra bản nháp và xem khác biệt trước khi phát hành.`}
        />

        <Button
          variant="outline"
          aria-expanded={choosing}
          onClick={() => setChoosing(!choosing)}
        >
          <Search className="h-4 w-4" />
          {choosing
            ? "Đóng bộ chọn"
            : `${activeDomain === "events" ? "Sửa mẫu sự kiện" : activeDomainMeta?.label} · Đổi phân hệ`}
        </Button>
        {activeDomain === "events" && (
          <Link
            className="text-sm text-primary underline"
            href="/ops?tab=events"
          >
            Mở đợt sự kiện (lên lịch)
          </Link>
        )}
        {choosing && (
          <Card>
            <CardContent className="p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGroupFilter("all")}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                      groupFilter === "all"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    Tất cả ({CONFIG_DOMAINS_META.length})
                  </button>
                  {DOMAIN_GROUPS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGroupFilter(g.id)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                        groupFilter === g.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    autoFocus
                    aria-label="Tìm phân hệ"
                    value={domainSearch}
                    onChange={(e) => setDomainSearch(e.target.value)}
                    placeholder="Tìm phân hệ…"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>

              {filteredDomains.length === 0 && (
                <EmptyList
                  filters={[
                    domainSearch,
                    DOMAIN_GROUPS.find((g) => g.id === groupFilter)?.label,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  clear={() => {
                    setDomainSearch("");
                    setGroupFilter("all");
                  }}
                />
              )}
              <div className="grid max-h-72 overflow-y-auto grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {filteredDomains.map((domain) => {
                  const Icon = domain.icon;
                  const isSelected = activeDomain === domain.id;
                  const v = domainVersions[domain.id];
                  return (
                    <button
                      key={domain.id}
                      type="button"
                      onClick={() => {
                        setActiveDomain(domain.id);
                        setChoosing(false);
                        setDomainSearch("");
                        setGroupFilter("all");
                      }}
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left transition-all cursor-pointer",
                        isSelected
                          ? "border-primary bg-primary/10 text-foreground shadow-sm"
                          : "border-border/60 bg-muted/25 text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <div className="flex w-full flex-col items-start gap-1">
                        <span className="flex max-w-full items-center gap-1.5 min-w-0 text-xs font-semibold">
                          <Icon
                            className={cn(
                              "h-3.5 w-3.5 shrink-0",
                              isSelected
                                ? "text-primary"
                                : "text-muted-foreground",
                            )}
                          />
                          <span className="truncate">{domain.label}</span>
                        </span>
                        <span
                          className={cn(
                            "max-w-full rounded px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums",
                            isSelected
                              ? "bg-primary/15 text-primary"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {v
                            ? `Đang dùng bản lưu v${v}`
                            : "Đang dùng giá trị mặc định"}
                        </span>
                      </div>
                      <span className="w-full text-[11px] text-muted-foreground">
                        {domain.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}
        {/* Version Bar */}
        <Card>
          <CardContent className="flex flex-wrap items-center gap-6 px-5 py-4">
            <div className="space-y-0.5">
              <div className="text-[11px] text-muted-foreground">
                Bản đang chạy
              </div>
              <span className="inline-flex rounded-md border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {domainVersions[activeDomain]
                  ? `Đang dùng bản lưu v${currentVersion}`
                  : "Đang dùng giá trị mặc định"}
              </span>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-muted-foreground">
                Bản nháp chỉnh sửa
              </div>
              <span className="inline-flex rounded-md border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                {draftVersion}
              </span>
              <CodeDetails title="Mã phân hệ" code={activeDomain} />
            </div>

            {currentVersion > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRollbackOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục phiên bản cũ
              </Button>
            )}
          </CardContent>
        </Card>

        <CodeComparison
          key={`${activeDomain}:${currentVersion}`}
          domain={activeDomain}
          version={currentVersion}
          live={publishedConfig[activeDomain]}
          canPublish={canPublish}
          onDraft={(data) => loadDraft(activeDomain, data)}
        />

        <div className="flex items-center gap-3">
          <Input
            type="search"
            value={fieldQuery}
            aria-label="Tìm trường trong phân hệ"
            placeholder="Tìm trường theo tên, ví dụ giá, cấp…"
            onChange={(event) => {
              setFieldQuery(event.target.value);
              setInvalidPaths([]);
            }}
          />
          {(fieldQuery || invalidPaths.length > 0) && (
            <Button
              variant="outline"
              onClick={() => {
                setFieldQuery("");
                setInvalidPaths([]);
              }}
            >
              Bỏ lọc
            </Button>
          )}
        </div>
        <div className="space-y-5 min-w-0">
          {fieldQuery.trim() || invalidPaths.length ? (
            <ConfigFieldResults
              domain={activeDomain}
              draft={draft}
              base={publishedConfig[activeDomain]}
              query={fieldQuery}
              errors={errors}
              paths={invalidPaths}
              onChange={(value) => loadDraft(activeDomain, value)}
            />
          ) : (
            <>
              <LivestockConfigEditor
                animal={animal}
                selectedAnimal={selectedAnimal}
                setSelectedAnimal={setSelectedAnimal}
              />
              <CropsConfigEditor />
              <OtherConfigEditors />
              {activeDomain === "characters" && <CharactersEditor />}
              {activeDomain === "vehicles" && <VehiclesEditor />}
              {!isSpecializedDomain && (
                <StructuredConfig
                  key={activeDomain}
                  data={rawConfig[activeDomain]}
                  domain={activeDomain}
                  base={publishedConfig[activeDomain]}
                  editable
                  onChange={(value) => loadDraft(activeDomain, value)}
                />
              )}
            </>
          )}
        </div>
        {/* Economic Impact Card */}
        {activeDomain === "livestock" && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">
                Ước tính kinh tế ({animal.name})
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-[1fr_auto] gap-y-2 text-xs">
              <span className="text-muted-foreground">Xu sinh ra / giờ</span>
              <strong className="font-mono text-primary tabular-nums">
                {xuPerHour} Xu/h
              </strong>
              <span className="text-muted-foreground">XP sinh ra / giờ</span>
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

        <ConfigEditorial publication={publication} canPublish={canPublish} />
        <div className="sticky bottom-2 mt-auto z-20 flex flex-wrap items-center justify-end gap-2 rounded-xl border bg-card p-3 shadow-lg">
          <div className="mr-auto max-w-xl text-sm" role="status">
            {errors.size ? (
              <Button
                variant="outline"
                className="text-destructive"
                onClick={() => {
                  const target =
                    document.querySelector<HTMLElement>("[data-field-error]");
                  target?.scrollIntoView({ block: "center" });
                  (
                    target?.querySelector<HTMLElement>(
                      "input, textarea, [role=combobox], [role=switch]",
                    ) ?? target
                  )?.focus({ preventScroll: true });
                }}
              >
                Tới lỗi đầu tiên ({errors.size})
              </Button>
            ) : validationError ? (
              <p className="max-h-24 overflow-auto text-destructive">
                {validationError}
              </p>
            ) : changes ? (
              changes.length ? (
                `${changes.length} thay đổi hợp lệ`
              ) : (
                "Hợp lệ, không có thay đổi"
              )
            ) : (
              activeDomainMeta?.label
            )}
            {!canPublish && (
              <p className="text-xs">
                Bạn có thể kiểm tra nhưng chưa có quyền phát hành.
              </p>
            )}
          </div>
          <Button
            disabled={isValidating || publishing}
            onClick={handleValidate}
          >
            {isValidating ? "Đang kiểm tra…" : "Kiểm tra"}
          </Button>
          <Button
            variant="outline"
            disabled={!validationSuccess}
            onClick={() => setDialog("changes")}
          >
            Xem khác biệt
          </Button>
          {canPublish && (
            <Button
              disabled={!validationSuccess || publishing}
              onClick={() => setDialog("publish")}
            >
              Phát hành
            </Button>
          )}
        </div>
        <Modal
          isOpen={dialog === "changes"}
          onClose={() => setDialog(null)}
          title="Khác biệt so với bản đang chạy"
        >
          {changes && (
            <ul className="space-y-2 text-xs max-h-64 overflow-y-auto">
              {changes.map((c) => (
                <li
                  key={c.path}
                  className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/30 p-2.5"
                >
                  <Check className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-500" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-foreground break-words">
                      {formatPathLabel(c.path)}
                    </div>
                    <div className="text-muted-foreground break-words">
                      <span className="line-through opacity-75">
                        {formatHumanValue(c.from)}
                      </span>
                      {" → "}
                      <span className="font-semibold text-primary">
                        {formatHumanValue(c.to)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Modal>
        {canPublish && (
          <Modal
            isOpen={dialog === "publish"}
            onClose={() => setDialog(null)}
            title={`Phát hành ${activeDomainMeta?.label} v${currentVersion + 1}`}
          >
            <form onSubmit={handlePublish} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Lý do phát hành <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  rows={2}
                  required
                  value={publishReason}
                  onChange={(e) => setPublishReason(e.target.value)}
                  placeholder={`Ví dụ: Cập nhật thông số ${activeDomainMeta?.label ?? activeDomain} v${currentVersion + 1}`}
                  className="text-xs min-h-[64px]"
                />
              </div>

              {totpRequired && (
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
                      setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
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
                    : changes?.length === 0
                      ? "Không có thay đổi để phát hành"
                      : "Kiểm tra bản nháp trước khi phát hành"
                }
                className="w-full font-semibold"
              >
                <Upload className="h-4 w-4" />
                Phát hành {activeDomainMeta?.label} v{currentVersion + 1}
              </Button>
            </form>
          </Modal>
        )}
      </div>

      {/* Modal chọn phiên bản Rollback (thay window.prompt) */}
      <Modal
        isOpen={rollbackOpen}
        onClose={() => setRollbackOpen(false)}
        title={`Khôi phục ${activeDomainMeta?.label ?? activeDomain}`}
        description="Chọn phiên bản cũ để nạp vào bản nháp, sau đó kiểm tra lại và phát hành để áp dụng."
      >
        <div className="space-y-3">
          {versionsError ? (
            <p role="alert" className="text-xs text-rose-500">
              {versionsError}
            </p>
          ) : rollbackCandidates.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Chưa có phiên bản cũ hơn để khôi phục.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
              {rollbackCandidates.map((item) => (
                <div
                  key={item.version}
                  className="flex items-center justify-between gap-3 px-4 py-3 bg-card"
                >
                  <div>
                    <div className="font-mono text-sm font-semibold text-foreground">
                      {activeDomainMeta?.label} v{item.version}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {{
                        DRAFT: "Bản nháp",
                        VALIDATED: "Đã kiểm tra",
                        PUBLISHED: "Đã phát hành",
                        ARCHIVED: "Đã lưu trữ",
                      }[item.status] ?? "Phiên bản cũ"}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      rollbackDomainConfig(activeDomain, item.version);
                      setRollbackOpen(false);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Nạp vào nháp
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </AdminShell>
  );
}

export default function ConfigManagementPage() {
  return (
    <Suspense fallback={null}>
      <ConfigManagementContent />
    </Suspense>
  );
}
