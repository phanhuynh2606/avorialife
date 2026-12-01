"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  GitBranch,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sprout,
  Sun,
} from "lucide-react";
import { useAdminStore } from "../../lib/admin-store";
import { useAdminTheme } from "../../hooks/use-theme";
import { Alert, AlertDescription, Button, Input, Label } from "../../components/ui";
import { cn } from "../../lib/utils";

const SECURITY_PILLARS = [
  {
    icon: ShieldCheck,
    title: "Phân quyền RBAC chặt chẽ",
    desc: "Kiểm soát truy cập theo từng module và hành động, ghi vết Audit Log bất biến.",
  },
  {
    icon: GitBranch,
    title: "Cấu hình theo phiên bản",
    desc: "Quy trình Draft → Validated → Published hỗ trợ đối chiếu diff và rollback tức thì.",
  },
  {
    icon: Layers,
    title: "Tách biệt tuyệt đối Staging & Production",
    desc: "Khóa môi trường theo phiên làm việc, xác nhận hai bước cho thao tác ảnh hưởng kinh tế và người chơi.",
    spanFull: true,
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const { login, environment } = useAdminStore();
  const { theme, toggleTheme } = useAdminTheme();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [selectedEnv, setSelectedEnv] = useState<"Production" | "Staging">(
    environment,
  );
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleOtpChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, "").slice(0, 6);
    setOtp(digitsOnly);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg("");

    if (!otp || otp.length !== 6) {
      setErrorMsg("Vui lòng nhập đủ 6 chữ số mã xác thực MFA.");
      return;
    }

    setSubmitting(true);
    try {
      const success = await login(email.trim(), password, otp, selectedEnv);
      if (success) {
        router.push("/dashboard");
      } else {
        setErrorMsg("Email, mật khẩu hoặc mã xác thực không đúng.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isProd = selectedEnv === "Production";

  return (
    <div className="min-h-dvh w-full bg-background text-foreground grid lg:grid-cols-12 overflow-x-hidden">
      {/* Cột trái: Không gian thương hiệu & kiến trúc bảo mật (luôn dùng surface tối sâu tạo chiều sâu) */}
      <aside className="relative hidden lg:flex lg:col-span-6 flex-col justify-between overflow-hidden bg-[#090F0D] text-[#E6EFEA] p-12 xl:p-16 border-r border-white/10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-dot-grid opacity-45"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-ops-glow"
        />

        {/* Brand header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 shadow-inner">
              <Sprout className="h-5 w-5" strokeWidth={2} />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-white">
                Avoria Admin
              </div>
              <div className="text-xs text-emerald-300/75 font-mono">
                LIVE-OPS CONSOLE
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-emerald-200/90">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Internal Access Only
          </span>
        </div>

        {/* Center copy + Gapless Bento 3 cards */}
        <div className="relative z-10 my-auto max-w-xl space-y-8 py-10">
          <div className="space-y-4">
            <h1 className="text-3xl xl:text-[42px] font-bold tracking-tight leading-[1.15] text-white">
              Điều phối &amp; vận hành thế giới Avoria Life
            </h1>
            <p className="text-[15px] leading-relaxed text-[#9BB0A5] max-w-[52ch]">
              Tra cứu người chơi, kiểm duyệt cộng đồng, đối soát sổ cái kinh tế
              và phát hành cấu hình game trên một bảng điều khiển thống nhất.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            {SECURITY_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className={cn(
                    "rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-sm transition-colors hover:border-emerald-500/30 hover:bg-white/[0.05]",
                    "spanFull" in item && item.spanFull && "col-span-2",
                  )}
                >
                  <div className="mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <Icon className="h-4 w-4" strokeWidth={1.8} />
                  </div>
                  <h2 className="text-sm font-semibold text-white">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#8EA398]">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer metadata */}
        <div className="relative z-10 flex items-center justify-between text-xs text-[#6F8479] border-t border-white/[0.07] pt-5">
          <span>Avoria Life Operations · ADR-026 / ADR-027</span>
          <span className="font-mono">TLS 1.3 · MFA Required</span>
        </div>
      </aside>

      {/* Cột phải: Form Đăng nhập */}
      <main className="relative lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-background">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-dot-grid opacity-30"
        />

        {/* Thanh trên: Brand (mobile) + Nút chuyển Sáng/Tối */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 border border-primary/30 text-primary">
              <Sprout className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight">
              Avoria Admin
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleTheme}
            aria-label={
              theme === "dark"
                ? "Chuyển sang giao diện sáng"
                : "Chuyển sang giao diện tối"
            }
            className="h-9 gap-2 rounded-lg border-border/80 bg-card/80 px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span>Chế độ sáng</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span>Chế độ tối</span>
              </>
            )}
          </Button>
        </div>

        {/* Card Form chính */}
        <div className="relative z-10 my-auto mx-auto w-full max-w-[440px] py-8">
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-border bg-card p-7 sm:p-8 shadow-elevated space-y-5"
          >
            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                Đăng nhập quản trị
              </h2>
              <p className="text-sm text-muted-foreground">
                Sử dụng tài khoản nội bộ được cấp kèm mã xác thực TOTP 6 chữ số.
              </p>
            </div>

            {errorMsg && (
              <Alert
                variant="destructive"
                className="border-destructive/40 bg-destructive/10 text-destructive py-3"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs font-medium leading-relaxed">
                  {errorMsg}
                </AlertDescription>
              </Alert>
            )}

            {/* Chọn môi trường trực quan dạng Segmented */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Môi trường làm việc
              </Label>
              <div
                role="radiogroup"
                aria-label="Chọn môi trường làm việc"
                className="grid grid-cols-2 gap-2.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={isProd}
                  onClick={() => setSelectedEnv("Production")}
                  className={cn(
                    "flex flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isProd
                      ? "border-rose-500/60 bg-rose-500/10 text-foreground shadow-sm"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        isProd
                          ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)]"
                          : "bg-muted-foreground/40",
                      )}
                    />
                    Production
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Trực tiếp người chơi
                  </span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={!isProd}
                  onClick={() => setSelectedEnv("Staging")}
                  className={cn(
                    "flex flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    !isProd
                      ? "border-amber-500/60 bg-amber-500/10 text-foreground shadow-sm"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        !isProd
                          ? "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.7)]"
                          : "bg-muted-foreground/40",
                      )}
                    />
                    Staging
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Môi trường kiểm thử
                  </span>
                </button>
              </div>
            </div>

            {/* Email quản trị */}
            <div className="space-y-1.5">
              <Label htmlFor="email-input" className="text-xs font-medium">
                Email quản trị
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email-input"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ten@avoria.vn"
                  required
                  className="h-11 rounded-lg pl-10 bg-background/60"
                />
              </div>
            </div>

            {/* Mật khẩu có nút ẩn/hiện */}
            <div className="space-y-1.5">
              <Label htmlFor="pw-input" className="text-xs font-medium">
                Mật khẩu
              </Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="pw-input"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  className="h-11 rounded-lg pl-10 pr-10 bg-background/60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Mã xác thực 2 lớp */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="otp-input" className="text-xs font-medium">
                  Mã xác thực 2 lớp (MFA / TOTP)
                </Label>
                <span
                  className={cn(
                    "font-mono text-[11px] tabular-nums transition-colors",
                    otp.length === 6
                      ? "text-emerald-500 font-semibold"
                      : "text-muted-foreground",
                  )}
                >
                  {otp.length}/6
                </span>
              </div>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="otp-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => handleOtpChange(e.target.value)}
                  placeholder="000 000"
                  required
                  className="h-11 rounded-lg pl-10 pr-4 font-mono text-base tracking-[0.35em] text-center bg-background/60 tabular-nums"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Lấy mã 6 chữ số từ Google Authenticator hoặc 1Password.
              </p>
            </div>

            {/* Submit button */}
            <Button
              type="submit"
              disabled={submitting}
              size="lg"
              className="h-11 w-full rounded-lg text-sm font-semibold shadow-sm"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang xác thực phiên…
                </>
              ) : (
                `Đăng nhập vào ${selectedEnv}`
              )}
            </Button>

            {/* Ghi chú bảo mật */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/40 px-3.5 py-3 text-xs text-muted-foreground leading-relaxed">
              <Lock className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
              <span>
                Phiên quản trị tự hết hạn sau <strong>2 giờ</strong> hoặc ngay
                khi đóng tab. Mọi thao tác đều gắn mã phiên kiểm toán.
              </span>
            </div>
          </form>
        </div>

        {/* Footer nhỏ dưới cùng mobile/desktop */}
        <div className="relative z-10 text-center text-xs text-muted-foreground/80">
          © {new Date().getFullYear()} Avoria Life Studio · Cổng quản trị nội bộ
        </div>
      </main>
    </div>
  );
}
