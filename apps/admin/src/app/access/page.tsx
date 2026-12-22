"use client";

import { auditFilters, auditGroup, auditLabel, auditTarget } from "../../constants/audit-labels";
import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import React, { useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import {
  formatHumanValue,
  formatPathLabel,
} from "../../constants/config-meta";
import { useAdminStore } from "../../lib/admin-store";
import type { AuditLogEntry } from "../../lib/admin-mock-data";
import { adminApi, useTotpRequired } from "../../lib/admin-api";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
  useTableSort,
} from "../../components/ui";
import { cn } from "../../lib/utils";

const ROLES = [
  { id: "OWNER", name: "Chủ quản", desc: "Toàn quyền, điều chỉnh ví và phát hành cấu hình." },
  { id: "OPERATOR", name: "Vận hành", desc: "Vận hành: kiểm duyệt, giftcode, sự kiện, thông báo." },
  { id: "SUPPORT", name: "Hỗ trợ", desc: "Tra cứu người chơi, báo cáo và cấu hình (chỉ xem)." },
];
const ACTION_LABEL: Record<string, string> = {
  "players.read": "Xem người chơi",
  "players.adjust": "Điều chỉnh ví",
  "players.moderate": "Cấm trò chuyện hoặc khóa tài khoản",
  "players.reset_password": "Đặt lại mật khẩu",
  "reports.read": "Xem báo cáo chat",
  "reports.resolve": "Xử lý báo cáo",
  "chat.banned_words": "Quản lý từ cấm",
  "config.read": "Xem cấu hình",
  "config.publish": "Phát hành cấu hình",
  "giftcodes.manage": "Quản lý giftcode",
  "audit.read": "Xem nhật ký quản trị",
  "analytics.read": "Xem phân tích",
  "ops.manage": "Sự kiện, bảo trì, thông báo",
  "ops.broadcast": "Gửi thư kèm quà",
};

export default function AccessAndAuditPage() {
  const totpRequired = useTotpRequired();
  const { auditLogs, loading, accessDenied, loadErrors } = useAdminStore();
  const [rbacError, setRbacError] = useState("");
  const [rbac, setRbac] = useState<{
    permissions: Record<string, string[]>;
    members: Record<string, number>;
  } | null>(null);
  useEffect(() => {
    adminApi<NonNullable<typeof rbac>>("rbac")
      .then(setRbac)
      .catch((err: Error) => setRbacError(err.message));
  }, []);
  const [selectedLogId, setSelectedLogId] = useState<string>(
    auditLogs[0]?.id || "",
  );
  const [actionFilter, setActionFilter] = useState("all");

  const filteredLogs = auditLogs.filter(
    (log) => actionFilter === "all" || auditGroup(log.action) === actionFilter,
  );
  const selectedLog =
    filteredLogs.find((l) => l.id === selectedLogId) ?? filteredLogs[0];

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "time" | "action" | "target"
  >();
  const sortedLogs = sortRows(filteredLogs, {
    time: (l) => l.time,
    action: (l) => auditLabel(l.action),
    target: (l) => auditTarget(l.target) ?? "",
  });

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Phân quyền và nhật ký quản trị"
          description="Xem quyền của từng vai trò và tra cứu ai đã thay đổi gì, khi nào và vì sao."
        />

        {/* Vai trò + ma trận đọc từ ADMIN_PERMISSIONS của server, không gõ cứng ở client */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {ROLES.map((r) => (
            <Card key={r.id}>
              <CardContent className="p-4 flex flex-col justify-between h-full gap-3">
                <div>
                  <div className="text-sm font-bold text-foreground">{r.name}</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{r.desc}</p>
                </div>
                <div className="text-xs font-semibold text-primary">
                  {rbac ? `${rbac.members[r.id] ?? 0} tài khoản đang bật` : "…"}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border py-4">
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Ma trận phân quyền theo hành động {rbacError && <span role="alert">Lỗi tải phân quyền. {rbacError}</span>}
            </CardTitle>
          </CardHeader>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Hành động</TableHead>
                {ROLES.map((r) => (
                  <TableHead key={r.id}>{r.name}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(rbac?.permissions ?? {}).map(([action, roles]) => (
                <TableRow key={action}>
                  <TableCell>
                    <div className="font-semibold text-foreground">{ACTION_LABEL[action] ?? "Quyền khác"}</div>
                    <CodeDetails code={action} />
                  </TableCell>
                  {ROLES.map((r) => (
                    <TableCell key={r.id}>
                      {roles.includes(r.id) ? (
                        <span className="inline-flex rounded-md border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Được phép
                        </span>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        {/* Audit Log Table & Detail Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-7 xl:col-span-8 overflow-hidden">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border py-4">
              <CardTitle>Nhật ký quản trị</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Select value={actionFilter} onValueChange={setActionFilter}>
                  <SelectTrigger className="h-9 w-[200px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Mọi hành động</SelectItem>
                    {Object.entries(auditFilters).map(([group, label]) => (
                      <SelectItem key={group} value={group}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <Table className="min-w-[650px] text-[13px]">
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    sortKey="time"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={() => toggleSort("time")}
                  >
                    Thời gian
                  </SortableTableHead>
                  <SortableTableHead
                    sortKey="action"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={() => toggleSort("action")}
                  >
                    Hành động
                  </SortableTableHead>
                  <SortableTableHead
                    sortKey="target"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={() => toggleSort("target")}
                  >
                    Đối tượng tác động
                  </SortableTableHead>
                  <TableHead>Lý do</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!sortedLogs.length && (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <EmptyList
                        denied={accessDenied.includes("Nhật ký")}
                        loading={loading}
                        error={loadErrors.includes("Nhật ký") ? "Không tải được nhật ký." : undefined}
                        filters={auditFilters[actionFilter as keyof typeof auditFilters]}
                        clear={() => setActionFilter("all")}
                      />
                    </TableCell>
                  </TableRow>
                )}
                {sortedLogs.map((log) => {
                  const isSelected = log.id === selectedLog?.id;
                  return (
                    <TableRow
                      key={log.id}
                      onClick={() => setSelectedLogId(log.id)}
                      className={cn(
                        "cursor-pointer",
                        isSelected && "bg-primary/10 hover:bg-primary/15",
                      )}
                    >
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground tabular-nums">
                        {log.time}
                      </TableCell>
                      <TableCell>
                        <span className="rounded-md border border-border bg-muted/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                          {auditLabel(log.action)}
                        </span>
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">
                        {auditTarget(log.target)}
                      </TableCell>
                      <TableCell className="max-w-[200px] text-muted-foreground truncate">
                        {log.reason}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLogId(log.id);
                          }}
                          className="h-7 px-2.5 text-xs"
                        >
                          Chi tiết
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground tabular-nums">
              Hiển thị {filteredLogs.length} bản ghi kiểm toán
            </div>
          </Card>

          <aside className="lg:col-span-5 xl:col-span-4 space-y-5">
            {selectedLog && (
              <Card>
                <CardHeader className="border-b border-border pb-3.5">
                  <CardTitle>Chi tiết bản ghi</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  <div className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-xs">
                    <span className="text-muted-foreground">Hành động</span>
                    <span className="font-mono font-semibold text-primary">
                      {auditLabel(selectedLog.action)}
                    </span>

                    <span className="text-muted-foreground">
                      Người thực hiện
                    </span>
                    <span className="font-semibold text-foreground">
                      {selectedLog.actor}
                    </span>

                    <span className="text-muted-foreground">Thời điểm</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {selectedLog.time}
                    </span>

                    {selectedLog.target && <><span className="text-muted-foreground">Đối tượng</span>
                    <CodeDetails code={selectedLog.target} title={auditTarget(selectedLog.target)} /></>}
                    <span className="text-muted-foreground">Tham chiếu</span>
                    <CodeDetails code={selectedLog.action} title="Mã hành động" />

                    <span className="text-muted-foreground">Lý do</span>
                    <span className="text-foreground/90">
                      {selectedLog.reason}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Thay đổi (Trước → Sau)
                    </div>
                    <AuditDiffView log={selectedLog} />
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="border-b border-border pb-3.5">
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Bảo mật tài khoản quản trị
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="divide-y divide-border/70 text-xs">
                  <div className="flex justify-between py-2.5 first:pt-0">
                    <span className="text-muted-foreground">
                      Mã xác thực khi đăng nhập
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {totpRequired ? "Bắt buộc" : "Không bắt buộc"}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-muted-foreground">
                      Thời hạn phiên admin
                    </span>
                    <span className="font-mono font-semibold text-foreground">
                      2 giờ
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5 last:pb-0">
                    <span className="text-muted-foreground">
                      Mã xác thực khi phát hành
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {totpRequired ? "Bắt buộc" : "Không bắt buộc"}
                    </span>
                  </div>
                </div>

              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}

interface DiffRow {
  path: string;
  before: unknown;
  after: unknown;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function collectDiffRows(
  before: unknown,
  after: unknown,
  prefix = "",
  out: DiffRow[] = [],
): DiffRow[] {
  if (isObj(before) && isObj(after) && Array.isArray(before) === Array.isArray(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const k of keys) {
      const nextPrefix = prefix ? `${prefix}.${k}` : k;
      collectDiffRows(
        (before as Record<string, unknown>)[k],
        (after as Record<string, unknown>)[k],
        nextPrefix,
        out,
      );
    }
    return out;
  }
  if (isObj(before) && after === undefined) {
    for (const [k, v] of Object.entries(before)) {
      collectDiffRows(v, undefined, prefix ? `${prefix}.${k}` : k, out);
    }
    return out;
  }
  if (before === undefined && isObj(after)) {
    for (const [k, v] of Object.entries(after)) {
      collectDiffRows(undefined, v, prefix ? `${prefix}.${k}` : k, out);
    }
    return out;
  }
  if (before !== after) {
    out.push({ path: prefix || "(gốc)", before, after });
  }
  return out;
}

function AuditDiffView({ log }: { log: AuditLogEntry }) {
  const hasStructured =
    log.beforeData !== undefined || log.afterData !== undefined;

  if (!hasStructured) {
    return (
      <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs leading-relaxed text-foreground">
        {log.diff || "Không có chi tiết thay đổi."}
      </div>
    );
  }

  const rows = collectDiffRows(log.beforeData, log.afterData);
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs text-muted-foreground">
        Không có trường thay đổi.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="max-h-72 overflow-y-auto divide-y divide-border/70">
        {rows.map((row) => (
          <div key={row.path} className="bg-muted/20 px-3.5 py-2.5 text-xs space-y-1">
            <div className="font-semibold text-foreground">
              {formatPathLabel(row.path)}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              {row.before !== undefined && (
                <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-rose-600 dark:text-rose-400 line-through">
                  {formatHumanValue(row.before)}
                </span>
              )}
              {row.before !== undefined && row.after !== undefined && (
                <span>→</span>
              )}
              {row.after !== undefined && (
                <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatHumanValue(row.after)}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
