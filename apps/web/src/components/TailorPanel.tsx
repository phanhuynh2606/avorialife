"use client";

import { useCallback, useEffect, useState } from "react";
import { WARDROBE_CONFIG, type WardrobeConfig } from "@avoria/game-config";
import { api } from "../lib/api";
import type { WardrobeProfile } from "./wardrobe/profile";
import { SALON_TABS, TAILOR_TABS, Wardrobe } from "./wardrobe/Wardrobe";
import styles from "./wardrobe/wardrobe.module.css";

interface TailorPanelProps {
  /** "tailor": Tiệm May Chị Lan (quần áo, giày, phụ kiện — không bán tóc). "salon": Tiệm Gội Đầu Chị Ngân (kiểu tóc & màu tóc). */
  mode?: "tailor" | "salon" | "closet";
  onChanged(): Promise<void>;
  onToast(msg: string): void;
}

/** Gương thử đồ cho Tiệm May Chị Lan và khu làm tóc tại Tiệm Gội Đầu Chị Ngân. */
export function TailorPanel({ mode = "tailor", onChanged, onToast }: TailorPanelProps) {
  const [data, setData] = useState<{ me: WardrobeProfile; cfg: WardrobeConfig } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [snap, me] = await Promise.all([
      api<{ config: { wardrobe?: WardrobeConfig } }>("v1/config"),
      api<WardrobeProfile>("v1/characters/me"),
    ]);
    setData({ me, cfg: snap.config.wardrobe ?? WARDROBE_CONFIG });
  }, []);
  useEffect(() => {
    void load().catch(() => setFailed(true));
  }, [load]);

  const closet = mode === "closet";
  const salon = mode === "salon";
  const character = data?.me.character;
  if (!data || !character) {
    return (
      <p className="gpn-empty" role="status">
        {failed || data
          ? (salon ? "Chưa mở được bảng kiểu tóc" : closet ? "Chưa mở được tủ đồ" : "Chưa mở được tủ đồ Tiệm May")
          : (salon ? "Đang tải kiểu tóc…" : "Đang tải tủ đồ…")}
      </p>
    );
  }
  return (
    <div className="gpn-qlist">
      {closet && (
        <p className={styles.shopQuote}>Mặc miễn phí đồ đã có. Ghé Tiệm May để sắm đồ mới hoặc Tiệm Gội Đầu để mua kiểu tóc.</p>
      )}
      {mode === "tailor" && (
        <p className={styles.shopQuote}>
          Chị Lan: &quot;Thử trước gương đi em, ưng món nào thì may món đó! Muốn đổi kiểu tóc thì ghé Tiệm Gội Đầu Chị Ngân nhé.&quot;
        </p>
      )}
      <Wardrobe
        saved={character.outfit}
        owned={character.wardrobe}
        level={data.me.player.level}
        cfg={data.cfg}
        ownedOnly={closet}
        slots={closet ? undefined : salon ? SALON_TABS : TAILOR_TABS}
        stageHeight={salon ? 400 : 450}
        onSaved={async (outfit) => {
          setData({ ...data, me: { ...data.me, character: { ...character, outfit } } });
          await onChanged();
        }}
        onToast={onToast}
      />
    </div>
  );
}
