import { expect, it } from "vitest";
import {
  auditGroup,
  auditLabel,
  auditTarget,
} from "../src/constants/audit-labels";

it("matches server audit actions and older codes without mixing discipline and wallet changes", () => {
  expect(auditGroup("config.publish")).toBe("CONFIG");
  expect(auditGroup("CONFIG_PUBLISH")).toBe("CONFIG");
  expect(auditGroup("auth.login")).toBe("SESSION");
  expect(auditGroup("players.adjust")).toBe("ADMIN_ADJUST");
  expect(auditGroup("reports.mute")).toBe("PLAYER");
  expect(auditGroup("players.reset_password")).toBeNull();
  expect(auditLabel("ops.event.schedule")).toBe("Lên lịch sự kiện");
  expect(auditTarget("event_schedule 123")).toBe("Đợt sự kiện");
  expect(auditLabel("constructor")).toBe("Thao tác khác");
});
