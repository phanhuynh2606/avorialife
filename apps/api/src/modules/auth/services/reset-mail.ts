import { createTransport } from "nodemailer";
import { z } from "zod";

export function resetMailer() {
  if (!process.env.SMTP_HOST) return null;
  const env = z
    .object({
      SMTP_HOST: z.string().trim().min(1),
      SMTP_PORT: z.coerce.number().int().min(1).max(65535),
      SMTP_USER: z.string().optional(),
      SMTP_PASS: z.string().optional(),
      SMTP_FROM: z.string().email(),
      PASSWORD_RESET_WEB_ORIGIN: z.string().url(),
    })
    .parse(process.env);
  const origin = new URL(env.PASSWORD_RESET_WEB_ORIGIN);
  const local = ["localhost", "127.0.0.1"].includes(origin.hostname);
  if (origin.protocol !== "https:" && !(local && origin.protocol === "http:"))
    throw new Error("PASSWORD_RESET_WEB_ORIGIN cần HTTPS");
  if (!!env.SMTP_USER !== !!env.SMTP_PASS)
    throw new Error("Thiếu cấu hình xác thực SMTP");
  const smtp = createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    requireTLS: !["localhost", "127.0.0.1"].includes(env.SMTP_HOST),
    auth: env.SMTP_USER
      ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
      : undefined,
  });
  return (to: string, token: string) =>
    smtp.sendMail({
      from: { name: "Xóm Vườn", address: env.SMTP_FROM },
      to,
      subject: "Đặt lại mật khẩu Xóm Vườn",
      text: `Mở liên kết sau trong 30 phút để đặt mật khẩu mới. Chỉ liên kết mới nhất dùng được một lần.\n\n${origin.origin}/reset-password#${token}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này và đừng chia sẻ liên kết.`,
    });
}
