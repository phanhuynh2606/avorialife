import type { BatchFarmRequest } from "@avoria/contracts";

export interface FarmBatchResult {
  results: {
    plotIndex: number;
    ok: boolean;
    action: string;
    guildXpBonus?: number;
  }[];
  stopped?: string;
}

const VERBS = { HARVEST: "Đã thu", CARE: "Đã chăm", PLANT: "Đã gieo" };

export function summarizeFarmBatch(
  action: BatchFarmRequest["action"],
  targetPlotIndices: number[],
  { results, stopped }: FarmBatchResult,
) {
  const succeeded = new Set(
    results.filter((row) => row.ok).map((row) => row.plotIndex),
  );
  // Một ô chăm có thể đã được tưới nhưng vẫn còn bước làm cỏ hoặc bắt sâu bị lỗi.
  const failed = new Set(
    results.filter((row) => !row.ok).map((row) => row.plotIndex),
  );
  const done = targetPlotIndices.filter(
    (index) => succeeded.has(index) && !failed.has(index),
  ).length;
  const left = targetPlotIndices.length - done;
  const bonus = results.reduce((sum, row) => sum + (row.guildXpBonus ?? 0), 0);
  const completed = `${VERBS[action]} ${done} ô${bonus > 0 ? ` · +${bonus} XP phúc lợi HTX` : ""}`;

  if (left === 0) {
    return {
      done,
      message: stopped ? `${completed} · ${stopped}` : `✓ ${completed}`,
    };
  }

  const unfinished = action === "PLANT" ? "chưa gieo" : "chưa làm";
  // shortcut: lô trả lý do dạng chữ, thay bằng mã lỗi khi API có trường dành cho lý do dừng.
  const seedName =
    action === "PLANT"
      ? stopped?.match(/^Không tìm thấy hạt giống (.+) trong túi đồ$/)?.[1]
      : undefined;
  const reason = seedName
    ? ` vì hết hạt ${seedName}`
    : stopped
      ? `: ${stopped}`
      : "";
  return {
    done,
    message: `${completed} · còn ${left} ô ${unfinished}${reason}`,
  };
}
