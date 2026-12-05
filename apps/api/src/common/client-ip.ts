import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

/**
 * IP người dùng thật sau Cloudflare → Traefik: Traefik ghi đè X-Forwarded-For bằng IP máy Cloudflare nên req.ip
 * không dùng được để đếm đăng nhập sai. Header này giả được nếu gọi thẳng origin, nên origin chỉ nên nhận từ Cloudflare.
 */
export function clientIp(req: Pick<Request, "ip" | "headers">): string {
  const cf = req.headers["cf-connecting-ip"];
  return (typeof cf === "string" && cf.trim()) || req.ip || "";
}

export const ClientIp = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  clientIp(ctx.switchToHttp().getRequest<Request>()),
);
