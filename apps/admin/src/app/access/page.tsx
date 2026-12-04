"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import {
  formatHumanValue,
  formatPathLabel,
} from "../../constants/config-meta";
import { useAdminStore } from "../../lib/admin-store";
import {
  INITIAL_ROLES_INFO,
  INITIAL_ROLE_MATRIX,
  type AuditLogEntry,
} from "../../lib/admin-mock-data";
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

// Danh sách vai trò và ma trận quyền chưa có API; giữ dữ liệu mẫu.
export default function AccessAndAuditPage() {
  const { auditLogs, user } = useAdminStore();
  const [selectedLogId, setSelectedLogId] = useState<string>(
    auditLogs[0]?.id || "",
  );
  const [actionFilter, setActionFilter] = useState("all");

  const filteredLogs = auditLogs.filter(
    (log) =>
      actionFilter === "all" ||
      (actionFilter === "CONFIG" && log.action.startsWith("CONFIG_")) ||
      (actionFilter === "ADMIN_ADJUST" && log.action === "ADMIN_ADJUST") ||
      (actionFilter === "PLAYER" && log.action.startsWith("PLAYER_")) ||
      (actionFilter === "SESSION" && log.action.startsWith("SESSION_")),
  );

  const selectedLog =
    auditLogs.find((l) => l.id === selectedLogId) || auditLogs[0];

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "time" | "action" | "target"
  >();
  const sortedLogs = sortRows(filteredLogs, {
    time: (l) => l.time,
    action: (l) => l.action,
    target: (l) => l.target,
  });

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Phân quyền RBAC & Audit Log"
          description="Phân quyền theo vai trò và hành động (ADR-027). Lưu vết kiểm toán bất biến (ai, lúc nào, cũ/mới, lý do)."
        />

        {/* Role Cards Overview */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {INITIAL_ROLES_INFO.map((r) => (
            <Card
              key={r.name}
              className="transition-colors hover:border-primary/35"
            >
              <CardContent className="p-4 flex flex-col justify-between h-full gap-3">
                <div>
                  <div className="text-sm font-bold text-foreground">
                    {r.name}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {r.desc}
                  </p>
                </div>
                <div className="text-xs font-semibold text-primary">
                  {r.members}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Role Permissions Matrix */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border py-4">
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Ma trận phân quyền (RBAC Matrix)
            </CardTitle>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                Toàn quyền
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                Sửa / xử lý
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-muted-foreground/50" />
                Chỉ xem
              </span>
            </div>
          </CardHeader>

          <Table className="min-w-[820px] text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Phân hệ / Module</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Content Admin</TableHead>
                <TableHead>Support</TableHead>
                <TableHead>Moderator</TableHead>
                <TableHead>Dev / Ops</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {INITIAL_ROLE_MATRIX.map((m) => (
                <TableRow key={m.module}>
                  <TableCell className="font-semibold text-foreground">
                    {m.module}
                  </TableCell>
                  {m.cells.map((c, idx) => (
                    <TableCell key={idx}>
                      <span
                        className={cn(
                          "inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                          c.type === "full" &&
                            "border-emerald-500/25 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400",
                          c.type === "edit" &&
                            "border-sky-500/25 bg-sky-500/12 text-sky-700 dark:text-sky-400",
                          c.type === "view" &&
                            "border-border bg-muted/60 text-muted-foreground",
                          c.type !== "full" &&
                            c.type !== "edit" &&
                            c.type !== "view" &&
                            "border-transparent bg-transparent text-muted-foreground/40",
                        )}
                      >
                        {c.text}
                      </span>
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
              <CardTitle>Nhật ký kiểm toán (Audit Log)</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Select value={actionFilter} onValueChange={setActionFilter}>
                  <SelectTrigger className="h-9 w-[200px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Mọi hành động</SelectItem>
                    <SelectItem value="CONFIG">Cấu hình (CONFIG_*)</SelectItem>
                    <SelectItem value="ADMIN_ADJUST">
                      Điều chỉnh ví (ADMIN_ADJUST)
                    </SelectItem>
                    <SelectItem value="PLAYER">
                      Kỷ luật (PLAYER_MUTE/BAN)
                    </SelectItem>
                    <SelectItem value="SESSION">
                      Phiên quản trị (SESSION_*)
                    </SelectItem>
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
                {sortedLogs.map((log) => {
                  const isSelected = log.id === selectedLogId;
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
                          {log.action}
                        </span>
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">
                        {log.target}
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
                      {selectedLog.action}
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

                    <span className="text-muted-foreground">Phạm vi</span>
                    <span className="text-foreground">{selectedLog.scope}</span>

                    <span className="text-muted-foreground">IP / Phiên</span>
                    <span className="font-mono text-foreground">
                      {selectedLog.ip}
                    </span>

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
                      MFA TOTP bắt buộc
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Bật (Google Auth)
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
                      Xác nhận 2 bước publish Prod
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Bật
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Phiên đăng nhập đang hoạt động
                  </h3>
                  <div className="space-y-2">
                    {user?.sessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/35 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground truncate">
                            {sess.device}{" "}
                            {sess.isCurrent && (
                              <span className="text-primary">· phiên này</span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            IP: {sess.ip} · {sess.expiresIn}
                          </div>
                        </div>

                        {!sess.isCurrent && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled
                            title="Chưa hỗ trợ thu hồi phiên"
                            className="h-7 px-2.5 text-[11px] text-rose-500"
                          >
                            Thu hồi
                          </Button>
                        )}
                      </div>
                    ))}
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
