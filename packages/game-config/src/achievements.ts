import { z } from "zod";

export const ACHIEVEMENTS = [
  {
    code: "harvest1",
    group: "harvest",
    name: "Thu hoạch cây trồng",
    target: 100,
    rewardXu: 100,
    title: null,
  },
  {
    code: "harvest2",
    group: "harvest",
    name: "Thu hoạch cây trồng",
    target: 1000,
    rewardXu: 300,
    title: null,
  },
  {
    code: "harvest3",
    group: "harvest",
    name: "Thu hoạch cây trồng",
    target: 5000,
    rewardXu: 500,
    title: { code: "achv_harvest", name: "Đại điền chủ" },
  },
  {
    code: "livestock1",
    group: "livestock",
    name: "Thu sản phẩm vật nuôi",
    target: 100,
    rewardXu: 100,
    title: null,
  },
  {
    code: "livestock2",
    group: "livestock",
    name: "Thu sản phẩm vật nuôi",
    target: 1000,
    rewardXu: 300,
    title: { code: "achv_livestock", name: "Chủ trại tài ba" },
  },
  {
    code: "dishes1",
    group: "dishes",
    name: "Nấu món ăn",
    target: 50,
    rewardXu: 100,
    title: null,
  },
  {
    code: "dishes2",
    group: "dishes",
    name: "Nấu món ăn",
    target: 500,
    rewardXu: 300,
    title: { code: "achv_dishes", name: "Bếp trưởng" },
  },
  {
    code: "jobs1",
    group: "jobs",
    name: "Hoàn thành ca làm",
    target: 10,
    rewardXu: 100,
    title: null,
  },
  {
    code: "jobs2",
    group: "jobs",
    name: "Hoàn thành ca làm",
    target: 100,
    rewardXu: 300,
    title: { code: "achv_jobs", name: "Thợ lành nghề" },
  },
  {
    code: "wins1",
    group: "wins",
    name: "Thắng ván có lãi ở Cung Giải Trí",
    target: 10,
    rewardXu: 100,
    title: null,
  },
  {
    code: "wins2",
    group: "wins",
    name: "Thắng ván có lãi",
    target: 100,
    rewardXu: 300,
    title: { code: "achv_wins", name: "Cao thủ giải trí" },
  },
  {
    code: "friends1",
    group: "friends",
    name: "Bạn bè hiện tại",
    target: 5,
    rewardXu: 50,
    title: null,
  },
  {
    code: "friends2",
    group: "friends",
    name: "Bạn bè hiện tại",
    target: 20,
    rewardXu: 150,
    title: { code: "achv_friends", name: "Bạn của mọi nhà" },
  },
  {
    code: "shipper1",
    group: "shipper",
    name: "Giao đơn Shipper",
    target: 100,
    rewardXu: 200,
    title: null,
  },
  {
    code: "shipper2",
    group: "shipper",
    name: "Giao đơn Shipper",
    target: 1000,
    rewardXu: 500,
    title: { code: "achv_shipper", name: "Tay lái nghìn đơn" },
  },
] as const;

type Code = (typeof ACHIEVEMENTS)[number]["code"];
const milestone = z.object({
  target: z.number().int().positive().max(2147483647),
  rewardXu: z.number().int().positive().max(500),
});
export const ACHIEVEMENT_DEFAULTS = Object.fromEntries(
  ACHIEVEMENTS.map(({ code, target, rewardXu }) => [
    code,
    { target, rewardXu },
  ]),
) as Record<Code, z.infer<typeof milestone>>;
export const AchievementSchema = z
  .object(
    Object.fromEntries(
      ACHIEVEMENTS.map(({ code }) => [code, milestone]),
    ) as Record<Code, typeof milestone>,
  )
  .strict()
  .refine(
    (values) =>
      ACHIEVEMENTS.every(({ group, code }, i) => {
        const prev = ACHIEVEMENTS[i - 1];
        return (
          !prev ||
          prev.group !== group ||
          values[prev.code].target < values[code].target
        );
      }),
    "Mốc trong cùng nhóm phải tăng dần",
  );
