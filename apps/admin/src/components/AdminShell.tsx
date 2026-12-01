"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronRight,
  Info,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sprout,
  Sun,
  X,
} from "lucide-react";
import { useAdminStore } from "../lib/admin-store";
import { adminToken } from "../lib/admin-api";
import { useAdminTheme } from "../hooks/use-theme";
import {
  ADMIN_NAV_GROUPS,
  findActiveNav,
  type NavGroup,
} from "../constants/navigation";
import {
  Button,
  Input,
  Loading,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  SheetTitle,
} from "./ui";
import { cn } from "../lib/utils";

interface SidebarBodyProps {
  navGroups: NavGroup[];
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
  user: { name: string; role: string; avatar: string } | null;
  logout: () => void;
}

function SidebarBody({
  navGroups,
  pathname,
  collapsed,
  onNavigate,
  onToggleCollapse,
  user,
  logout,
}: SidebarBodyProps) {
  return (
    <div className="flex h-full flex-col bg-sidebar-bg text-sidebar-fg select-none">
      {/* Brand header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-sidebar-border px-4",
          collapsed ? "justify-center px-2" : "justify-between gap-2",
        )}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2.5 min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 border border-primary/30 text-primary transition-transform group-hover:scale-[1.03]">
            <Sprout className="h-4.5 w-4.5" strokeWidth={2} />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-[14px] font-bold tracking-tight text-sidebar-strong">
                Avoria Admin
              </div>
              <div className="truncate text-[11px] text-sidebar-muted font-mono">
                LIVE-OPS CONSOLE
              </div>
            </div>
          )}
        </Link>

        {!collapsed && onToggleCollapse && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label="Thu gọn thanh điều hướng"
            className="h-8 w-8 shrink-0 text-sidebar-muted hover:text-sidebar-strong hover:bg-muted/70"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation groups */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted">
                {group.title}
              </div>
            ) : (
              <div className="mx-auto my-1 h-px w-6 bg-sidebar-border" />
            )}

            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(item.href));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group relative flex items-center rounded-lg text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    collapsed
                      ? "justify-center p-2.5"
                      : "justify-between gap-2 px-2.5 py-2",
                    isActive
                      ? "bg-sidebar-activeBg text-sidebar-activeFg font-semibold"
                      : "text-sidebar-fg font-medium hover:bg-muted/60 hover:text-sidebar-strong",
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-primary"
                    />
                  )}

                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isActive
                          ? "text-sidebar-activeFg"
                          : "text-sidebar-muted group-hover:text-sidebar-strong",
                      )}
                      strokeWidth={isActive ? 2.1 : 1.75}
                    />
                    {!collapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </span>

                  {!collapsed && (item.dot || item.badge) && (
                    <span className="flex items-center gap-1.5 shrink-0">
                      {item.dot && (
                        <span
                          className="h-2 w-2 rounded-full ring-2 ring-background/40"
                          style={{ backgroundColor: item.dot }}
                          aria-label={item.dotLabel}
                          title={item.dotLabel}
                        />
                      )}
                      {item.badge && (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold leading-none tabular-nums",
                            item.badgeTone === "danger"
                              ? "bg-rose-500/15 text-rose-500 border border-rose-500/30"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </span>
                  )}

                  {collapsed && (item.dot || item.badge) && (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute right-1.5 top-1.5 h-2 w-2 rounded-full",
                        item.badgeTone === "danger"
                          ? "bg-rose-500"
                          : "bg-amber-500",
                      )}
                    />
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </div>

      {/* Sidebar Footer */}
      <div className="shrink-0 border-t border-sidebar-border p-3 space-y-1.5">
        {collapsed && onToggleCollapse && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label="Mở rộng thanh điều hướng"
            className="w-full h-9 text-sidebar-muted hover:text-sidebar-strong hover:bg-muted/70"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        )}

        {user ? (
          <Button
            type="button"
            variant="ghost"
            onClick={logout}
            title={collapsed ? "Đăng xuất" : undefined}
            className={cn(
              "w-full h-9 text-sidebar-fg hover:text-rose-500 hover:bg-rose-500/10 font-medium",
              collapsed ? "justify-center px-0" : "justify-between px-2.5",
            )}
          >
            <span className="flex items-center gap-2">
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="text-[13px]">Đăng xuất</span>}
            </span>
            {!collapsed && (
              <span className="text-[11px] font-mono text-sidebar-muted">
                2h TTL
              </span>
            )}
          </Button>
        ) : (
          <Button asChild size="sm" className="w-full">
            <Link href="/login">Đăng nhập</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useAdminTheme();
  const {
    user,
    logout,
    environment,
    setEnvironment,
    notification,
    isAuthenticated,
    loadAll,
    auditLogs,
  } = useAdminStore();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Mọi trang Admin cần đăng nhập; mở lại tab (còn token) thì tải lại dữ liệu thật
  useEffect(() => {
    if (isAuthenticated) {
      if (!user) loadAll();
    } else if (adminToken.get()) {
      useAdminStore.setState({ isAuthenticated: true });
    } else {
      router.push("/login");
    }
  }, [isAuthenticated, user, loadAll, router]);

  // Phím tắt "/" tập trung vào thanh tìm kiếm toàn cục
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    router.push(`/players?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const activeNav = findActiveNav(pathname);

  // Chưa xác nhận đăng nhập: không vẽ trang (tránh lóe dashboard rồi mới chuyển sang /login)
  if (!isAuthenticated) return <Loading fullScreen />;

  const isProd = environment === "Production";

  return (
    <div className="flex min-h-dvh w-full bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Điều hướng chính"
        className={cn(
          "hidden lg:block shrink-0 border-r border-sidebar-border sticky top-0 h-dvh transition-[width] duration-200 ease-out",
          collapsed ? "w-[72px]" : "w-[252px]",
        )}
      >
        <SidebarBody
          navGroups={ADMIN_NAV_GROUPS}
          pathname={pathname}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
          user={user}
          logout={logout}
        />
      </aside>

      {/* Mobile Sidebar Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[272px] p-0 border-r border-sidebar-border">
          <SheetTitle className="sr-only">Điều hướng quản trị</SheetTitle>
          <SidebarBody
            navGroups={ADMIN_NAV_GROUPS}
            pathname={pathname}
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
            user={user}
            logout={() => {
              setMobileOpen(false);
              logout();
            }}
          />
        </SheetContent>
      </Sheet>

      {/* Main Workspace Area */}
      <div className="flex flex-1 min-w-0 flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/85 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          {/* Left: Mobile menu + Breadcrumb + Global search */}
          <div className="flex flex-1 items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden h-9 w-9 shrink-0 rounded-lg"
            >
              <Menu className="h-4 w-4" />
            </Button>

            {activeNav && (
              <div className="hidden xl:flex items-center gap-1.5 text-xs text-muted-foreground shrink-0 pr-2 border-r border-border">
                <span>{activeNav.groupTitle}</span>
                <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                <span className="font-semibold text-foreground">
                  {activeNav.item.label}
                </span>
              </div>
            )}

            <form
              onSubmit={handleSearchSubmit}
              role="search"
              className="relative flex-1 max-w-md min-w-0"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm người chơi, Player ID, mã giao dịch…"
                className="h-9 w-full rounded-lg bg-muted/50 border-border/80 pl-9 pr-14 text-[13px] placeholder:text-muted-foreground/80 focus-visible:bg-background"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa từ khóa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd
                  aria-hidden
                  className="pointer-events-none hidden sm:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 items-center rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground"
                >
                  /
                </kbd>
              )}
            </form>
          </div>

          {/* Right: Environment Switcher + Theme Toggle + Audit Bell + User */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Segmented Environment Toggle */}
            <div
              role="group"
              aria-label="Môi trường vận hành"
              className="hidden sm:inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5"
            >
              <button
                type="button"
                onClick={() => setEnvironment("Production")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                  isProd
                    ? "bg-rose-500/15 text-rose-500 border border-rose-500/30 shadow-sm"
                    : "text-muted-foreground hover:text-foreground border border-transparent",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isProd ? "bg-rose-500" : "bg-muted-foreground/40",
                  )}
                />
                Production
              </button>
              <button
                type="button"
                onClick={() => setEnvironment("Staging")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                  !isProd
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shadow-sm"
                    : "text-muted-foreground hover:text-foreground border border-transparent",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    !isProd ? "bg-amber-500" : "bg-muted-foreground/40",
                  )}
                />
                Staging
              </button>
            </div>

            {/* Theme Toggle */}
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Chuyển sang chế độ sáng"
                  : "Chuyển sang chế độ tối"
              }
              title={theme === "dark" ? "Chế độ sáng" : "Chế độ tối"}
              className="h-9 w-9 rounded-lg border-border/80 bg-background/60 text-muted-foreground hover:text-foreground"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>

            {/* Recent Audit / Notifications Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Hoạt động kiểm toán gần đây"
                  className="relative h-9 w-9 rounded-lg border-border/80 bg-background/60 text-muted-foreground hover:text-foreground"
                >
                  <Bell className="h-4 w-4" />
                  {auditLogs.length > 0 && (
                    <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0 overflow-hidden">
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <span className="text-xs font-semibold text-foreground">
                    Nhật ký vận hành gần nhất
                  </span>
                  <Link
                    href="/access"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Xem tất cả
                  </Link>
                </div>
                <div className="divide-y divide-border/70 max-h-72 overflow-y-auto">
                  {auditLogs.length === 0 ? (
                    <p className="p-4 text-xs text-muted-foreground text-center">
                      Chưa có hoạt động gần đây.
                    </p>
                  ) : (
                    auditLogs.slice(0, 5).map((log) => (
                      <div key={log.id} className="px-4 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-primary">
                            {log.action}
                          </span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {log.time}
                          </span>
                        </div>
                        <p className="mt-0.5 font-medium text-foreground truncate">
                          {log.target}
                        </p>
                        {log.reason && (
                          <p className="mt-0.5 text-muted-foreground line-clamp-1">
                            {log.reason}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* Admin Profile */}
            <div className="flex items-center gap-2.5 pl-1 border-l border-border">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 border border-primary/30 text-xs font-bold text-primary">
                {user ? user.avatar : "?"}
              </div>
              <div className="hidden md:block leading-tight">
                <div className="text-[13px] font-semibold text-foreground">
                  {user ? user.name : "Chưa đăng nhập"}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {user ? user.role : "Khách"}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Content Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-7">
          {children}
        </main>
      </div>

      {/* Floating Toast Notification */}
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "fixed bottom-5 right-5 z-[9999] flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-elevated backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-200",
            notification.type === "success" &&
              "border-emerald-500/35 bg-card text-foreground",
            notification.type === "error" &&
              "border-rose-500/40 bg-card text-foreground",
            notification.type === "info" &&
              "border-border bg-card text-foreground",
          )}
        >
          {notification.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          ) : notification.type === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-sky-500" />
          )}
          <span className="leading-snug">{notification.message}</span>
        </div>
      )}
    </div>
  );
}
