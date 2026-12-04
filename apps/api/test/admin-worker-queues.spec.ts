import type { PrismaClient } from "@avoria/database";
import { NotFoundException } from "@nestjs/common";
import { expect, it, vi } from "vitest";
import { AdminWorkerQueuesService } from "../src/modules/admin/admin-worker-queues.service";

const { Queue } = vi.hoisted(() => ({ Queue: vi.fn() }));
vi.mock("bullmq", () => ({ Queue }));

it("rejects an unknown queue before creating a BullMQ Queue", async () => {
  const service = new AdminWorkerQueuesService({} as PrismaClient);

  await expect(
    service.retry({ sub: "admin" }, "unknown-queue", "1", "Kiểm tra lỗi"),
  ).rejects.toBeInstanceOf(NotFoundException);
  expect(Queue).not.toHaveBeenCalled();
});
