import React, { useEffect, useState } from "react";
import {
  ApiRoutes,
  AchievementListSchema,
  type AchievementList,
} from "@avoria/contracts";
import { api, ApiError } from "../lib/api";
import styles from "./Achievements.module.css";

export function Achievements({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<AchievementList>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function load(code?: string) {
    setBusy(code ?? "");
    setError("");
    try {
      const data = await api<AchievementList>(
        ApiRoutes.RETENTION.ACHIEVEMENTS,
        code ? { method: "POST", body: JSON.stringify({ code }) } : undefined,
      );
      setRows(AchievementListSchema.parse(data));
      if (code) onChanged();
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Không thể cập nhật thành tựu.",
      );
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className={styles.list}>
      {error && (
        <div className="gpn-alert" role="alert">
          {error}{" "}
          <button
            type="button"
            className="gpn-btn alt"
            onClick={() => void load()}
          >
            Thử lại
          </button>
        </div>
      )}
      {!rows && !error && <div className="gpn-empty">Đang tải thành tựu…</div>}
      {rows?.map(
        ({ code, name, title, progress, target, rewardXu, claimed }) => (
          <div key={code} className={styles.row}>
            <div>
              <strong>
                {name} · {progress}/{target}
              </strong>
              <progress aria-label={name} max={target} value={progress} />
              <span>
                {rewardXu} Xu{title && ` · ${title}`}
              </span>
            </div>
            {claimed ? (
              <b>Đã nhận</b>
            ) : (
              <button
                type="button"
                className="gpn-btn"
                aria-label={`Nhận ${rewardXu} Xu · ${name} ${target}`}
                disabled={!!busy || progress < target}
                onClick={() => void load(code)}
              >
                {busy === code ? "Đang nhận…" : "Nhận"}
              </button>
            )}
          </div>
        ),
      )}
    </div>
  );
}
