"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  INITIAL_ROLES_INFO,
  INITIAL_ROLE_MATRIX,
} from "../../lib/admin-mock-data";
import {
  Button,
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

// Danh sách vai trò và ma trận quyền chưa có API; giữ dữ liệu mẫu.
export default function AccessAndAuditPage() {
  const { auditLogs, user } = useAdminStore();
  const [selectedLogId, setSelectedLogId] = useState<string>(
    auditLogs[0]?.id || "",
  );
  const [actionFilter, setActionFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");

  const filteredLogs = auditLogs.filter((log) => {
    const matchAction =
      actionFilter === "all" ||
      (actionFilter === "CONFIG" && log.action.startsWith("CONFIG_")) ||
      (actionFilter === "ADMIN_ADJUST" && log.action === "ADMIN_ADJUST") ||
      (actionFilter === "PLAYER" && log.action.startsWith("PLAYER_")) ||
      (actionFilter === "SESSION" && log.action.startsWith("SESSION_"));
    const matchScope = scopeFilter === "all" || log.scope === scopeFilter;
    return matchAction && matchScope;
  });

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
      <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        {/* Title */}
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: "26px",
              fontWeight: 700,
              letterSpacing: "-0.01em",
            }}
          >
            Phân quyền RBAC &amp; Audit Log
          </h1>
          <p style={{ margin: "6px 0 0", color: "#59615A", fontSize: "14px" }}>
            Phân quyền theo vai trò và hành động (ADR-027). Lưu vết kiểm toán
            bất biến (ai, lúc nào, cũ/mới, lý do).
          </p>
        </div>

        {/* Role Cards Overview */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "12px",
          }}
        >
          {INITIAL_ROLES_INFO.map((r) => (
            <div
              key={r.name}
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "16px",
              }}
            >
              <div
                style={{ fontSize: "15px", fontWeight: 700, color: "#161A17" }}
              >
                {r.name}
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "#59615A",
                  marginTop: "4px",
                  lineHeight: 1.45,
                }}
              >
                {r.desc}
              </div>
              <div
                style={{
                  fontSize: "12px",
                  marginTop: "10px",
                  fontWeight: 600,
                  color: "#14502F",
                }}
              >
                {r.members}
              </div>
            </div>
          ))}
        </div>

        {/* Role Permissions Matrix */}
        <section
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
              alignItems: "baseline",
              flexWrap: "wrap",
              gap: "12px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
              Ma trận phân quyền (RBAC Matrix)
            </h2>
            <div
              style={{
                display: "flex",
                gap: "14px",
                fontSize: "12px",
                color: "#3F4741",
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "2px",
                    backgroundColor: "#14502F",
                  }}
                />
                Toàn quyền
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "2px",
                    backgroundColor: "#1D4ED8",
                  }}
                />
                Sửa / xử lý
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "2px",
                    backgroundColor: "#8E968F",
                  }}
                />
                Chỉ xem
              </span>
            </div>
          </div>

          <div className="overflow-x-auto mt-3">
            <Table className="min-w-[820px] text-[13px]">
              <TableHeader>
                <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                  <TableHead className="px-3.5 h-10">Phân hệ / Module</TableHead>
                  <TableHead className="px-3.5 h-10">Owner</TableHead>
                  <TableHead className="px-3.5 h-10">Content Admin</TableHead>
                  <TableHead className="px-3.5 h-10">Support</TableHead>
                  <TableHead className="px-3.5 h-10">Moderator</TableHead>
                  <TableHead className="px-3.5 h-10">Dev / Ops</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {INITIAL_ROLE_MATRIX.map((m) => (
                  <TableRow key={m.module}>
                    <TableCell className="px-3.5 py-3 font-semibold text-[#161A17]">
                      {m.module}
                    </TableCell>
                    {m.cells.map((c, idx) => (
                      <TableCell key={idx} className="px-3.5 py-3">
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 600,
                            padding: "3px 8px",
                            borderRadius: "4px",
                            backgroundColor:
                              c.type === "full"
                                ? "#E5F1EA"
                                : c.type === "edit"
                                  ? "#EFF6FF"
                                  : c.type === "view"
                                    ? "#F6F7F5"
                                    : "transparent",
                            color:
                              c.type === "full"
                                ? "#14502F"
                                : c.type === "edit"
                                  ? "#1D4ED8"
                                  : c.type === "view"
                                    ? "#59615A"
                                    : "#CBD5E1",
                          }}
                        >
                          {c.text}
                        </span>
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>

        {/* Audit Log Table and Detail Panel */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "16px",
            alignItems: "flex-start",
          }}
        >
          {/* Audit Logs List */}
          <section
            style={{
              flex: "3 1 540px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid #E3E6E1",
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Nhật ký kiểm toán (Audit Log)
              </h2>
              <div className="flex gap-2 flex-wrap">
                <Select value={actionFilter} onValueChange={setActionFilter}>
                  <SelectTrigger className="h-9 w-[200px] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Mọi hành động</SelectItem>
                    <SelectItem value="CONFIG">Cấu hình (CONFIG_*)</SelectItem>
                    <SelectItem value="ADMIN_ADJUST">
                      Điều chỉnh ví (ADMIN_ADJUST)
                    </SelectItem>
                    <SelectItem value="PLAYER">Kỷ luật (PLAYER_MUTE/BAN)</SelectItem>
                    <SelectItem value="SESSION">Phiên quản trị (SESSION_*)</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={scopeFilter} onValueChange={setScopeFilter}>
                  <SelectTrigger className="h-9 w-[160px] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Mọi môi trường</SelectItem>
                    <SelectItem value="Production">Production</SelectItem>
                    <SelectItem value="Staging">Staging</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table className="min-w-[650px] text-[13px]">
                <TableHeader>
                  <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                    <SortableTableHead sortKey="time" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("time")} className="px-3.5 h-10">Thời gian</SortableTableHead>
                    <SortableTableHead sortKey="action" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("action")} className="px-3.5 h-10">Hành động</SortableTableHead>
                    <SortableTableHead sortKey="target" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("target")} className="px-3.5 h-10">Đối tượng tác động</SortableTableHead>
                    <TableHead className="px-3.5 h-10">Lý do</TableHead>
                    <TableHead className="px-3.5 h-10 text-right">
                      Thao tác
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedLogs.map((log) => {
                    const isSelected = log.id === selectedLogId;
                    return (
                      <TableRow
                        key={log.id}
                        className={isSelected ? "bg-[#F0F6F2] hover:bg-[#F0F6F2]" : ""}
                      >
                        <TableCell className="px-3.5 py-3 text-[#59615A] whitespace-nowrap">
                          {log.time}
                        </TableCell>
                        <TableCell className="px-3.5 py-3">
                          <span
                            style={{
                              fontFamily: "'JetBrains Mono', monospace",
                              fontSize: "11px",
                              backgroundColor: "#EEF1EC",
                              padding: "3px 8px",
                              borderRadius: "4px",
                              fontWeight: 600,
                              color: "#161A17",
                            }}
                          >
                            {log.action}
                          </span>
                        </TableCell>
                        <TableCell className="px-3.5 py-3 font-semibold">
                          {log.target}
                        </TableCell>
                        <TableCell className="px-3.5 py-3 text-[#3F4741] max-w-[200px]">
                          {log.reason}
                        </TableCell>
                        <TableCell className="px-3.5 py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedLogId(log.id)}
                            className={`h-8 px-3 text-xs font-semibold ${
                              isSelected
                                ? "border-[#1E6B47] bg-[#E5F1EA] text-[#14502F] hover:bg-[#d5e9dd]"
                                : ""
                            }`}
                          >
                            Chi tiết
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div
              style={{
                padding: "12px 16px",
                fontSize: "13px",
                color: "#59615A",
              }}
            >
              Hiển thị {filteredLogs.length} bản ghi kiểm toán
            </div>
          </section>

          {/* Right Column: Selected Log Detail & Security Panel */}
          <aside
            style={{
              flex: "2 1 340px",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            {/* Log Detail Card */}
            {selectedLog && (
              <section
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                  Chi tiết bản ghi
                </h2>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "max-content 1fr",
                    gap: "8px 14px",
                    fontSize: "13px",
                  }}
                >
                  <span style={{ color: "#59615A" }}>Hành động:</span>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontWeight: 600,
                    }}
                  >
                    {selectedLog.action}
                  </span>

                  <span style={{ color: "#59615A" }}>Người thực hiện:</span>
                  <span style={{ fontWeight: 600 }}>{selectedLog.actor}</span>

                  <span style={{ color: "#59615A" }}>Thời điểm:</span>
                  <span>{selectedLog.time}</span>

                  <span style={{ color: "#59615A" }}>Phạm vi:</span>
                  <span>{selectedLog.scope}</span>

                  <span style={{ color: "#59615A" }}>IP / Phiên:</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                    {selectedLog.ip}
                  </span>

                  <span style={{ color: "#59615A" }}>Lý do:</span>
                  <span style={{ color: "#161A17" }}>{selectedLog.reason}</span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    marginTop: "4px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#3F4741",
                    }}
                  >
                    Trước → Sau (Diff)
                  </span>
                  <pre
                    style={{
                      margin: 0,
                      backgroundColor: "#14211A",
                      color: "#E3EBE5",
                      borderRadius: "8px",
                      padding: "12px 14px",
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: "12px",
                      lineHeight: 1.6,
                      whiteSpace: "pre-wrap",
                      overflowX: "auto",
                    }}
                  >
                    {selectedLog.diff}
                  </pre>
                </div>
              </section>
            )}

            {/* Admin Account Security & Active Sessions */}
            <section
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Bảo mật tài khoản quản trị
              </h2>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "13px",
                  paddingBottom: "10px",
                  borderBottom: "1px solid #EEF1EC",
                }}
              >
                <span>MFA TOTP bắt buộc</span>
                <span style={{ fontWeight: 600, color: "#14502F" }}>
                  Bật (Google Auth)
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "13px",
                  paddingBottom: "10px",
                  borderBottom: "1px solid #EEF1EC",
                }}
              >
                <span>Thời hạn phiên admin</span>
                <span style={{ fontWeight: 600 }}>2 giờ</span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "13px",
                  paddingBottom: "10px",
                  borderBottom: "1px solid #EEF1EC",
                }}
              >
                <span>Xác nhận 2 bước publish Prod</span>
                <span style={{ fontWeight: 600, color: "#14502F" }}>Bật</span>
              </div>

              {/* Active Sessions */}
              <div style={{ marginTop: "4px" }}>
                <h3
                  style={{
                    margin: "0 0 8px",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#3F4741",
                  }}
                >
                  Phiên đăng nhập đang hoạt động
                </h3>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  {user?.sessions.map((sess) => (
                    <div
                      key={sess.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "8px 10px",
                        backgroundColor: "#F6F7F5",
                        borderRadius: "8px",
                        fontSize: "13px",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {sess.device}{" "}
                          {sess.isCurrent && (
                            <span
                              style={{
                                fontSize: "11px",
                                color: "#14502F",
                                fontWeight: 700,
                              }}
                            >
                              · phiên này
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "11px", color: "#59615A" }}>
                          IP: {sess.ip} · {sess.expiresIn}
                        </div>
                      </div>

                      {!sess.isCurrent && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled
                          title="Chưa hỗ trợ thu hồi phiên"
                          className="h-[30px] px-2.5 bg-[#FDECEA] text-[#B42318] text-xs font-semibold"
                        >
                          Thu hồi
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
