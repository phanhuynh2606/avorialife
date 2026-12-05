import { expect, it } from "vitest";
import { clientIp } from "../src/common/client-ip";

it("ưu tiên CF-Connecting-IP vì Traefik ghi đè X-Forwarded-For bằng IP Cloudflare", () => {
  expect(clientIp({ ip: "172.70.1.1", headers: { "cf-connecting-ip": "1.2.3.4" } })).toBe("1.2.3.4");
  expect(clientIp({ ip: "10.0.0.5", headers: {} })).toBe("10.0.0.5");
});
