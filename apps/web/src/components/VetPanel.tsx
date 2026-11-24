"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ApiRoutes } from "@avoria/contracts";
import { api } from "../lib/api";
import { usePanelAction } from "../hooks/use-panel-action";
import { GamePanel } from "./ui";

export interface DogView {
  owned: boolean;
  tier: number;
  guarding: boolean;
  fedUntil: string | null;
  catchChance: number;
}

/** Thẻ quản lý Chó canh vườn dùng chung cho Phòng khám Thú Y và bảng Bạn bè/Vườn. */
export function GuardDogCard({
  dog,
  busy,
  atClinic = false,
  onAction,
}: {
  dog: DogView;
  busy: boolean;
  atClinic?: boolean;
  onAction: (action: "buy" | "feed" | "upgrade") => void;
}) {
  const actions: ("buy" | "feed" | "upgrade")[] = dog.owned
    ? atClinic
      ? ["feed", "upgrade"]
      : ["feed"]
    : atClinic
      ? ["buy"]
      : [];

  return (
    <div className="gpn-fcard">
      <div className="gpn-finfo">
        <strong>
          🐕 Chó canh: {dog.owned ? `bậc ${dog.tier}` : "chưa có"}
        </strong>
        <small>
          {dog.guarding
            ? `Canh đến ${dog.fedUntil ? new Date(dog.fedUntil).toLocaleString("vi-VN") : ""}`
            : "Không canh"}{" "}
          · Bắt trộm {Math.round(dog.catchChance * 100)}%
        </small>
        {!atClinic && (!dog.owned || dog.tier < 2) && (
          <small style={{ opacity: 0.75 }}>
            Nhận nuôi / nâng bậc tại Phòng khám Thú Y ngoài phố
          </small>
        )}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {actions.map((a) => (
          <button
            className="gpn-btn sm"
            key={a}
            disabled={busy}
            onClick={() => onAction(a)}
          >
            {a === "buy"
              ? "Nhận nuôi (300 Xu · Lv 9)"
              : a === "feed"
                ? "Cho ăn (20 Xu / 24h)"
                : "Nâng bậc (3.000 Xu · Lv 19)"}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Phòng khám Thú Y ngoài phố (chia theo mục; đợt này có mục Chó canh vườn qua v1/dog). */
export function VetPanel({
  onClose,
  onChanged,
  atClinic = true,
  onDogLoaded,
}: {
  onClose: () => void;
  onChanged: () => void;
  atClinic?: boolean;
  onDogLoaded?: (dog: DogView) => void;
}) {
  const [dog, setDog] = useState<DogView | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await api<DogView>(ApiRoutes.SOCIAL.DOG);
      setDog(next);
      onDogLoaded?.(next);
      setLoadError(false);
    } catch (e) {
      setLoadError(true);
      throw e;
    }
  }, [onDogLoaded]);

  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  const { busy, error, act } = usePanelAction(load, onChanged);

  return (
    <GamePanel title={atClinic ? "Phòng khám Thú Y — Bác sĩ Tâm" : "Cũi chó giữ nhà"} icon={<span>{atClinic ? "🩺" : "🐕"}</span>} onClose={onClose}>
      <div className="gpn-qlist">
        {loadError && (
          <div className="gpn-err">
            Không tải được dữ liệu chó giữ nhà.{" "}
            <button
              className="gpn-btn sm"
              onClick={() => void load().catch(() => undefined)}
            >
              Thử lại
            </button>
          </div>
        )}
        {error && <div className="gpn-err">{error}</div>}
        <strong>Chó canh vườn</strong>
        {dog ? (
          <GuardDogCard
            dog={dog}
            busy={busy}
            atClinic={atClinic}
            onAction={(a) => void act(`${ApiRoutes.SOCIAL.DOG}/${a}`)}
          />
        ) : (
          !loadError && <div className="gpn-empty">Đang tải…</div>
        )}
      </div>
    </GamePanel>
  );
}
