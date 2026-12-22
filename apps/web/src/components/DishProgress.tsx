import type { DishMastery } from "@avoria/contracts";

const ranks = ["", "Đồng", "Bạc", "Vàng"];

export function DishProgress({ mastery }: { mastery: DishMastery }) {
  const { tier, target, count, reductionPct } = mastery;
  return (
    <span className="kc-mastery" data-tier={tier}>
      {tier > 0 && (
        <strong>
          {ranks[tier]} · −{reductionPct}% thời gian
        </strong>
      )}
      {tier === 3
        ? `${count} lượt nhận`
        : `${count}/${target} lượt lên ${ranks[tier + 1]}`}
    </span>
  );
}
