import { z } from "zod";

export const ADMIN_PRESENCE_HISTORY = "world/history";

const PlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  indoors: z.boolean(),
  online: z.number().int().nonnegative(),
});
export type AdminPlace = z.infer<typeof PlaceSchema>;

export const AdminPresenceSampleSchema = z.object({
  at: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  places: z.array(PlaceSchema),
});
export type AdminPresenceSample = z.infer<typeof AdminPresenceSampleSchema>;

export interface AdminLive {
  at: string;
  db: { ok: boolean; ms: number | null };
  redis: { ok: boolean; ms: number | null };
  online: { total: number; indoors: number } | null;
  api: {
    uptimeSec: number;
    rssMb: number;
    heapMb: number;
    load1: number;
    cpus: number;
    memTotalMb: number;
    memFreeMb: number;
  };
  places: AdminPlace[];
  world: {
    walkSpeed: number;
    runSpeed: number;
    aoiCellSize: number;
    zoneSwitchMargin: number;
  };
}
