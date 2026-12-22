import { Fireflies } from "../surroundings";
import { memo, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import type { FarmPlotView, FarmTreeView, GameBridge } from "../bridge";
import { FarmCrops } from "../crops";
import { DecorLayer } from "../decor";
import { FARM, Yard } from "../farm";
import { Tree } from "../trees";
import type { Quality } from "../world";
import { FarmCountdown } from "./FarmLabels";

/** Tiến độ lứa quả 0–1 (1 = chín) từ readyAt + cycleSeconds; chưa sở hữu thì không có quả. */
function treeProgress(
  t: FarmTreeView | undefined,
  now: number,
) {
  if (!t) return undefined;
  if (!t.owned || !t.readyAt) return -1;
  if (t.wilted) return 0;
  return Math.min(
    1,
    Math.max(0, 1 - (Date.parse(t.readyAt) - now) / (t.cycleSeconds * 1000)),
  );
}

/**
 * Phần vườn đổi theo server (ruộng, số ô mở, quả khế): giữ trạng thái riêng ở đây để mỗi lần setFarm chỉ vẽ lại
 * nhánh này, không kéo cả cảnh (nhà, ngõ, NPC, đèn, ao) dựng lại → hết giật hình sau mỗi thao tác.
 */
export const FarmLayer = memo(function FarmLayer({
  bridge,
  houseLevel,
  quality,
  night,
  castShadow,
  visiting,
  cropLabels,
  onGeometryReady,
}: {
  bridge: GameBridge;
  houseLevel: 1 | 2 | 3;
  quality: Quality;
  night: number;
  castShadow: boolean;
  visiting: boolean;
  cropLabels: boolean;
  onGeometryReady?: () => void;
}) {
  const [farm, setFarm] = useState<{
    plots: FarmPlotView[];
    unlocked: number;
    trees: FarmTreeView[];
    skew: number;
  } | null>(null);
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd.type === "setFarm")
          setFarm({ ...cmd, skew: Date.parse(cmd.serverNow) - Date.now() });
      }),
    [bridge],
  );
  const skew = farm?.skew ?? 0;
  const unlocked = farm?.unlocked;
  // Yard (cỏ, rào, ao, cây cảnh…) chỉ đổi khi khai hoang thêm ô hoặc đổi mức đồ họa
  const yard = useMemo(
    () => <Yard houseLevel={houseLevel} unlocked={unlocked} quality={quality} onReady={onGeometryReady} />,
    [houseLevel, unlocked, quality, onGeometryReady],
  );
  const clock = useCallback(() => Date.now() + skew, [skew]);
  const openTree = useCallback(
    (e: ThreeEvent<MouseEvent>, code = "tree_starfruit") => {
      e.stopPropagation();
      bridge.emit({ type: "openTree", code });
    },
    [bridge],
  );
  const starfruit = farm?.trees.find((tree) => tree.code === "tree_starfruit");
  const fruitCountdown = (tree: FarmTreeView | undefined, [x, y, z]: [number, number, number], height: number) => {
    if (!tree?.owned || !tree.readyAt) return null;
    if (tree.wilted || tree.ancient) {
      const entries = [{ label: "", finishAt: 0, done: tree.wilted ? "Cần cứu" : "Cổ thụ" }];
      if (tree.ancient && cropLabels && !visiting)
        entries.push({ label: "Quả chín sau", finishAt: Date.parse(tree.readyAt) - skew, done: "" });
      return <FarmCountdown position={[x, y + height * (tree.ancient ? 1.15 : 1), z]} entries={entries} rescue={tree.wilted} />;
    }
    if (!cropLabels || visiting) return null;
    const finishAt = Date.parse(tree.readyAt) - skew;
    return finishAt > Date.now() && (
      <FarmCountdown position={[x, y + height, z]} entries={[{ label: "Quả chín sau", finishAt }]} />
    );
  };
  return (
    <>
      {yard}
      {quality !== "Thấp" && night > 0.15 && (
        <Suspense fallback={null}>
          <Fireflies night={night} crowns={[
            ...(starfruit?.ancient ? [FARM.tree] : []),
            ...Object.entries(FARM.orchard).filter(([code]) => farm?.trees.some(t => t.code === code && t.ancient)).map(([, pos]) => pos),
          ]} />
        </Suspense>
      )}
      {farm && (
        <FarmCrops
          bridge={bridge}
          plots={farm.plots}
          unlocked={farm.unlocked}
          clock={clock}
          showLabels={cropLabels && !visiting}
        />
      )}
      <DecorLayer bridge={bridge} animate={quality !== "Thấp"} castShadow={castShadow} night={night} />
      {/* bấm cây khế → bảng hái quả; quả lớn dần theo lứa từ server (chưa có dữ liệu thì vẽ quả chín) */}
      <group onClick={openTree}>
        <Tree
          kind="starfruit"
          position={FARM.tree}
          scale={1.15 * (starfruit?.ancient ? 1.15 : 1)}
          wilted={starfruit?.wilted}
          fruit={starfruit?.wilted ? -1 : treeProgress(starfruit, clock())}
        />
        {fruitCountdown(starfruit, FARM.tree, 5.2)}
      </group>
      {/* táo/cam chỉ mọc khi đã mua cây giống; quả hiện khi tới lứa chín */}
      {Object.entries(FARM.orchard).map(([code, pos]) => {
        const tree = farm?.trees.find((tree) => tree.code === code);
        const p = treeProgress(tree, clock());
        return p === undefined || p < 0 ? null : (
          <group key={code} onClick={(e) => openTree(e, code)}>
            <Tree kind={code === "tree_apple" ? "apple" : "orange"} position={pos} fruit={p} wilted={tree?.wilted} scale={tree?.ancient ? 1.15 : 1} />
            {fruitCountdown(tree, pos, 4)}
          </group>
        );
      })}
    </>
  );
});
