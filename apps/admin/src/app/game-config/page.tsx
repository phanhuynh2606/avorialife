"use client";

import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search, SlidersHorizontal } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { StructuredConfig } from "../../components/config/StructuredConfig";
import {
  CONFIG_DOMAINS_META,
  CONFIG_DOMAIN_MAP,
  DOMAIN_GROUPS,
  type DomainGroupId,
} from "../../constants/config-meta";
import type { ConfigDomain } from "../../lib/admin-mock-data";
import { useAdminStore } from "../../lib/admin-store";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  PageHeader,
  Skeleton,
} from "../../components/ui";
import { cn } from "../../lib/utils";

function summarizeDomain(value: unknown): string {
  if (!value || typeof value !== "object") return "Chưa có dữ liệu";
  const keys = Object.keys(value as Record<string, unknown>);
  return `${keys.length} nhóm / thông số`;
}

export default function GameConfigPage() {
  const { rawConfig, domainVersions, configError } = useAdminStore();
  const [groupFilter, setGroupFilter] = useState<"all" | DomainGroupId>("all");
  const [query, setQuery] = useState("");
  const [selectedDomain, setSelectedDomain] = useState<ConfigDomain>("crops");

  const loadedCount = Object.keys(rawConfig).length;

  const filteredDomains = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CONFIG_DOMAINS_META.filter((meta) => {
      if (groupFilter !== "all" && meta.group !== groupFilter) return false;
      if (!q) return true;
      return (
        meta.label.toLowerCase().includes(q) ||
        meta.id.toLowerCase().includes(q) ||
        meta.desc.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, query]);

  const activeDomain: ConfigDomain = filteredDomains.some(
    (d) => d.id === selectedDomain,
  )
    ? selectedDomain
    : (filteredDomains[0]?.id ?? "crops");

  const activeMeta = CONFIG_DOMAIN_MAP[activeDomain];
  const activeValue = rawConfig[activeDomain];
  const activeVersion = domainVersions[activeDomain] ?? 1;

  return (
    <AdminShell>
      <div className="flex flex-1 flex-col gap-6">
        <PageHeader
          title="Tra cứu Cấu hình Game"
          description="Tra cứu thông số đang áp dụng theo từng phân hệ."
        >
          {!!filteredDomains.length && !configError && (
            <Button asChild size="sm">
              <Link href={`/config?domain=${activeDomain}`}>
                Chỉnh sửa {activeMeta?.label ?? activeDomain}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </PageHeader>

        {/* Thanh tìm kiếm & lọc nhóm */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGroupFilter("all")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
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
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  groupFilter === g.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm phân hệ cấu hình…"
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        {configError ? (
          <EmptyList error={configError} />
        ) : loadedCount === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-4">
              <CardContent className="p-4 space-y-2.5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </CardContent>
            </Card>
            <Card className="lg:col-span-8">
              <CardContent className="p-6 space-y-3">
                <Skeleton className="h-7 w-48" />
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-44 w-full" />
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Cột trái: Danh sách phân hệ */}
            <Card className="lg:col-span-4 flex flex-col overflow-hidden lg:sticky lg:top-[5.5rem] lg:max-h-[calc(100dvh-7.5rem)]">
              <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b border-border py-3.5">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  Danh sách phân hệ
                </CardTitle>
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {filteredDomains.length}
                </Badge>
              </CardHeader>

              <div className="flex-1 overflow-y-auto divide-y divide-border/60">
                {filteredDomains.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    <EmptyList
                      filters={[
                        query,
                        DOMAIN_GROUPS.find((g) => g.id === groupFilter)?.label,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      clear={() => {
                        setQuery("");
                        setGroupFilter("all");
                      }}
                    />
                  </div>
                ) : (
                  filteredDomains.map((meta) => {
                    const Icon = meta.icon;
                    const isSelected = meta.id === activeDomain;
                    const version = domainVersions[meta.id] ?? 1;
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() => setSelectedDomain(meta.id)}
                        className={cn(
                          "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer border-l-2",
                          isSelected
                            ? "bg-primary/10 border-l-primary"
                            : "border-l-transparent hover:bg-muted/40",
                        )}
                      >
                        <div
                          className={cn(
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                            isSelected
                              ? "border-primary/30 bg-primary/15 text-primary"
                              : "border-border bg-muted/60 text-muted-foreground",
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {meta.label}
                            </span>
                            <span className="shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                              v{version}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                            {meta.desc}
                          </p>
                          <div className="mt-1 font-mono text-[11px] text-muted-foreground/80">
                            {summarizeDomain(rawConfig[meta.id])}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </Card>

            {/* Cột phải: Nội dung chi tiết trực quan */}
            {!!filteredDomains.length && (
              <div className="lg:col-span-8 space-y-4 min-w-0">
                <Card>
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 py-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {activeMeta && (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/12 text-primary">
                          <activeMeta.icon className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-base">
                            {activeMeta?.label ?? activeDomain}
                          </CardTitle>
                          <span className="rounded-md border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Bản đang chạy v{activeVersion}
                          </span>
                        </div>
                        <CardDescription className="mt-0.5">
                          {activeMeta?.desc}
                        </CardDescription>
                      </div>
                    </div>

                    <Button asChild size="sm" variant="outline">
                      <Link href={`/config?domain=${activeDomain}`}>
                        Mở trình chỉnh sửa
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </CardHeader>
                </Card>

                <CodeDetails title="Mã phân hệ" code={activeDomain} />
                <StructuredConfig
                  key={activeDomain}
                  data={activeValue}
                  domain={activeDomain}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
