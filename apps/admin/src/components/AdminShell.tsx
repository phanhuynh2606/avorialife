"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAdminStore } from "../lib/admin-store";
import { adminToken } from "../lib/admin-api";
import { ADMIN_NAV_GROUPS, NavGroup } from "../constants/navigation";
import { Loading } from "./ui";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    logout,
    environment,
    setEnvironment,
    notification,
    isAuthenticated,
    loadAll,
  } = useAdminStore();

  // Mọi trang Admin cần đăng nhập; mở lại tab (còn token) thì tải lại dữ liệu thật
  useEffect(() => {
    if (isAuthenticated) {
      if (!user) loadAll();
    } else if (adminToken.get()) {
      useAdminStore.setState({ isAuthenticated: true });
    } else router.push("/login");
  }, [isAuthenticated, user, loadAll, router]);
  const [searchQuery, setSearchQuery] = useState("");

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    router.push(`/players?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const navGroups: NavGroup[] = ADMIN_NAV_GROUPS;

  // Chưa xác nhận đăng nhập: không vẽ trang (tránh lóe dashboard rồi mới chuyển sang /login)
  if (!isAuthenticated) return <Loading fullScreen />;

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        backgroundColor: "#F6F7F5",
      }}
    >
      {/* Sidebar Navigation */}
      <nav
        aria-label="Điều hướng chính"
        style={{
          width: "250px",
          minWidth: "250px",
          backgroundColor: "#14211A",
          color: "#C9D3CC",
          padding: "20px 14px",
          display: "flex",
          flexDirection: "column",
          gap: "22px",
          borderRight: "1px solid rgba(255, 255, 255, 0.05)",
        }}
      >
        {/* Brand header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "4px 8px",
          }}
        >
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "8px",
              backgroundColor: "#2F8F5F",
              color: "#FFFFFF",
              fontWeight: 700,
              fontSize: "17px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            A
          </div>
          <div>
            <div
              style={{
                color: "#FFFFFF",
                fontWeight: 600,
                fontSize: "15px",
                letterSpacing: "-0.01em",
              }}
            >
              Avoria Admin
            </div>
            <div style={{ fontSize: "12px", color: "#8A9A8F" }}>
              Vận hành game
            </div>
          </div>
        </div>

        {/* Navigation list */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            flex: 1,
          }}
        >
          {navGroups.map((group) => (
            <div
              key={group.title}
              style={{ display: "flex", flexDirection: "column", gap: "2px" }}
            >
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: "#8A9A8F",
                  padding: "0 12px 6px",
                }}
              >
                {group.title}
              </div>
              {group.items.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" &&
                    pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      color: isActive ? "#FFFFFF" : "#C9D3CC",
                      backgroundColor: isActive ? "#24382C" : "transparent",
                      fontWeight: isActive ? 600 : 500,
                      fontSize: "14px",
                      textDecoration: "none",
                    }}
                  >
                    <span>{item.label}</span>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      {item.dot && (
                        <span
                          style={{
                            width: "8px",
                            height: "8px",
                            borderRadius: "50%",
                            backgroundColor: item.dot,
                            display: "inline-block",
                          }}
                          aria-label={item.dotLabel}
                        />
                      )}
                      {item.badge && (
                        <span
                          style={{
                            fontSize: "11px",
                            backgroundColor: item.badgeBg,
                            color: "#FFFFFF",
                            borderRadius: "999px",
                            padding: "0 7px",
                            lineHeight: "18px",
                            fontWeight: 600,
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        {/* Footer actions */}
        <div
          style={{
            borderTop: "1px solid rgba(255,255,255,0.08)",
            paddingTop: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          {user ? (
            <button
              type="button"
              onClick={logout}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "9px 12px",
                borderRadius: "6px",
                color: "#C9D3CC",
                backgroundColor: "transparent",
                border: "none",
                fontSize: "14px",
                cursor: "pointer",
                textAlign: "left",
                width: "100%",
              }}
            >
              <span>Đăng xuất</span>
              <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                Hết hạn 2h
              </span>
            </button>
          ) : (
            <Link
              href="/login"
              style={{
                display: "flex",
                alignItems: "center",
                padding: "9px 12px",
                borderRadius: "6px",
                color: "#FFFFFF",
                backgroundColor: "#1E6B47",
                fontSize: "14px",
                fontWeight: 600,
                textDecoration: "none",
                justifyContent: "center",
              }}
            >
              Đăng nhập Admin
            </Link>
          )}
        </div>
      </nav>

      {/* Main Workspace Area */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Top Header */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "20px",
            padding: "14px 32px",
            backgroundColor: "#FFFFFF",
            borderBottom: "1px solid #E3E6E1",
          }}
        >
          {/* Global search */}
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            style={{
              flex: "1 1 280px",
              maxWidth: "460px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              backgroundColor: "#F6F7F5",
              border: "1px solid #E3E6E1",
              borderRadius: "8px",
              padding: "0 12px",
              height: "42px",
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#59615A"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm người chơi, Player ID, mã giao dịch…"
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                backgroundColor: "transparent",
                fontSize: "14px",
                color: "#161A17",
              }}
            />
          </form>

          {/* Environment switcher & Profile */}
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            {/* Environment Toggle Pill */}
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                onClick={() => setEnvironment("Production")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "5px 12px",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: 600,
                  backgroundColor:
                    environment === "Production" ? "#FDECEA" : "#F6F7F5",
                  color: environment === "Production" ? "#B42318" : "#59615A",
                }}
              >
                <span
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    backgroundColor:
                      environment === "Production" ? "#B42318" : "#8A9A8F",
                  }}
                />
                Production
              </button>
              <button
                type="button"
                onClick={() => setEnvironment("Staging")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "5px 12px",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: 600,
                  backgroundColor:
                    environment === "Staging" ? "#FDF1E2" : "#F6F7F5",
                  color: environment === "Staging" ? "#8A4200" : "#59615A",
                }}
              >
                <span
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    backgroundColor:
                      environment === "Staging" ? "#C97A2B" : "#8A9A8F",
                  }}
                />
                Staging
              </button>
            </div>

            {/* Notification bell */}
            <button
              type="button"
              aria-label="Thông báo"
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "8px",
                border: "1px solid #E3E6E1",
                backgroundColor: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#161A17"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
            </button>

            {/* Admin Profile */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                paddingLeft: "4px",
              }}
            >
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  backgroundColor: "#E5F1EA",
                  color: "#14502F",
                  fontWeight: 700,
                  fontSize: "13px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {user ? user.avatar : "?"}
              </div>
              <div style={{ fontSize: "13px", lineHeight: 1.3 }}>
                <div style={{ fontWeight: 600, color: "#161A17" }}>
                  {user ? user.name : "Chưa đăng nhập"}
                </div>
                <div style={{ color: "#59615A", fontSize: "12px" }}>
                  {user ? user.role : "Khách"}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Content Body */}
        <main
          style={{
            padding: "28px 32px 48px",
            maxWidth: "1440px",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          {children}
        </main>
      </div>

      {/* Floating Toast Notification */}
      {notification && (
        <div
          role="alert"
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            backgroundColor:
              notification.type === "success"
                ? "#14502F"
                : notification.type === "error"
                  ? "#B42318"
                  : "#1E293B",
            color: "#FFFFFF",
            padding: "12px 20px",
            borderRadius: "8px",
            boxShadow: "0 4px 14px rgba(0,0,0,0.18)",
            fontSize: "14px",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            zIndex: 99999,
          }}
        >
          <span>{notification.message}</span>
        </div>
      )}
    </div>
  );
}
