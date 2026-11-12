"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  INITIAL_ROLES_INFO,
  INITIAL_ROLE_MATRIX,
} from "../../lib/admin-mock-data";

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

          <div style={{ overflowX: "auto", marginTop: "12px" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                minWidth: "820px",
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
                  <th style={{ padding: "10px 14px" }}>Phân hệ / Module</th>
                  <th style={{ padding: "10px 14px" }}>Owner</th>
                  <th style={{ padding: "10px 14px" }}>Content Admin</th>
                  <th style={{ padding: "10px 14px" }}>Support</th>
                  <th style={{ padding: "10px 14px" }}>Moderator</th>
                  <th style={{ padding: "10px 14px" }}>Dev / Ops</th>
                </tr>
              </thead>
              <tbody>
                {INITIAL_ROLE_MATRIX.map((m) => (
                  <tr
                    key={m.module}
                    style={{ borderBottom: "1px solid #EEF1EC" }}
                  >
                    <td
                      style={{
                        padding: "12px 14px",
                        fontWeight: 600,
                        color: "#161A17",
                      }}
                    >
                      {m.module}
                    </td>
                    {m.cells.map((c, idx) => (
                      <td key={idx} style={{ padding: "12px 14px" }}>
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
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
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
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  style={{
                    height: "36px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 10px",
                    fontSize: "13px",
                    backgroundColor: "#FFFFFF",
                  }}
                >
                  <option value="all">Mọi hành động</option>
                  <option value="CONFIG">Cấu hình (CONFIG_*)</option>
                  <option value="ADMIN_ADJUST">
                    Điều chỉnh ví (ADMIN_ADJUST)
                  </option>
                  <option value="PLAYER">Kỷ luật (PLAYER_MUTE/BAN)</option>
                  <option value="SESSION">Phiên quản trị (SESSION_*)</option>
                </select>

                <select
                  value={scopeFilter}
                  onChange={(e) => setScopeFilter(e.target.value)}
                  style={{
                    height: "36px",
                    border: "1px solid #D3D8D1",
                    borderRadius: "8px",
                    padding: "0 10px",
                    fontSize: "13px",
                    backgroundColor: "#FFFFFF",
                  }}
                >
                  <option value="all">Mọi môi trường</option>
                  <option value="Production">Production</option>
                  <option value="Staging">Staging</option>
                </select>
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: "650px",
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
                    <th style={{ padding: "10px 14px" }}>Thời gian</th>
                    <th style={{ padding: "10px 14px" }}>Hành động</th>
                    <th style={{ padding: "10px 14px" }}>Đối tượng tác động</th>
                    <th style={{ padding: "10px 14px" }}>Lý do</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((log) => {
                    const isSelected = log.id === selectedLogId;
                    return (
                      <tr
                        key={log.id}
                        style={{
                          borderBottom: "1px solid #EEF1EC",
                          backgroundColor: isSelected
                            ? "#F0F6F2"
                            : "transparent",
                        }}
                      >
                        <td
                          style={{
                            padding: "12px 14px",
                            color: "#59615A",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {log.time}
                        </td>
                        <td style={{ padding: "12px 14px" }}>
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
                        </td>
                        <td style={{ padding: "12px 14px", fontWeight: 600 }}>
                          {log.target}
                        </td>
                        <td
                          style={{
                            padding: "12px 14px",
                            color: "#3F4741",
                            maxWidth: "200px",
                          }}
                        >
                          {log.reason}
                        </td>
                        <td
                          style={{ padding: "12px 14px", textAlign: "right" }}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedLogId(log.id)}
                            style={{
                              height: "32px",
                              padding: "0 12px",
                              borderRadius: "6px",
                              border: isSelected
                                ? "1px solid #1E6B47"
                                : "1px solid #D3D8D1",
                              backgroundColor: isSelected
                                ? "#E5F1EA"
                                : "#FFFFFF",
                              color: isSelected ? "#14502F" : "#161A17",
                              fontSize: "12px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Chi tiết
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
                        <button
                          type="button"
                          disabled
                          title="Chưa hỗ trợ thu hồi phiên"
                          style={{
                            height: "30px",
                            padding: "0 10px",
                            border: "none",
                            borderRadius: "6px",
                            backgroundColor: "#FDECEA",
                            color: "#B42318",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Thu hồi
                        </button>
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
