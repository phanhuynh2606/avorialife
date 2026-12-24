// Tạo tài khoản Admin (OWNER) đầu tiên: pnpm --filter @avoria/api exec tsx src/scripts/create-admin.ts <email> <mật khẩu>
// In ra secret TOTP + link otpauth để quét bằng Google Authenticator; secret chỉ hiện 1 lần.
import { getDatabaseClient } from "@avoria/database";
import {
  generateTotpSecret,
  hashPassword,
} from "../modules/admin/admin-crypto";

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password || password.length < 12)
    throw new Error("Cách dùng: create-admin.ts <email> <mật khẩu ≥ 12 ký tự>");
  const prisma = getDatabaseClient();
  const totpSecret = generateTotpSecret();
  await prisma.adminUser.create({
    data: {
      email: email.toLowerCase(),
      passwordHash: await hashPassword(password),
      totpSecret,
      role: "OWNER",
    },
  });
  console.log(`Đã tạo admin ${email}`);
  console.log(`TOTP secret: ${totpSecret}`);
  console.log(
    `otpauth://totp/XomVuon%20Admin:${encodeURIComponent(email)}?secret=${totpSecret}&issuer=XomVuon`,
  );
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
