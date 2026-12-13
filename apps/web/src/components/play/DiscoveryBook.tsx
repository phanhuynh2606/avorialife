import {
  ApiRoutes,
  DiscoveryBookSchema,
  RealtimeEvents,
} from "@avoria/contracts";
import {
  HANOI_DISCOVERIES,
  HANOI_DISCOVERY_GROUPS,
  HANOI_EXPLORER_STOPS,
  HANOI_EXPLORER_TITLE,
} from "@avoria/game-config";
import { useEffect, useState } from "react";
import styles from "../PhonePanel.module.css";
import { api } from "../../lib/api";

interface DiscoveryBookProps {
  onNavigate: (code: string) => void;
}

export function DiscoveryBook({ onNavigate }: DiscoveryBookProps) {
  const [stamps, setStamps] = useState<Set<string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    let active = true;
    setFailed(false);
    api(ApiRoutes.RETENTION.COLLECTION)
      .then((data) => {
        const { discoveries } = DiscoveryBookSchema.parse(data);
        if (active) setStamps(new Set(discoveries));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    window.addEventListener(RealtimeEvents.LANDMARK_DISCOVERED, refresh);
    return () => {
      active = false;
      window.removeEventListener(RealtimeEvents.LANDMARK_DISCOVERED, refresh);
    };
  }, [revision]);

  if (failed)
    return (
      <article role="alert">
        Không tải được Sổ khám phá.
        <button type="button" className="gpn-btn sm" onClick={refresh}>
          Thử lại
        </button>
      </article>
    );
  if (!stamps) return <p role="status">Đang mở Sổ khám phá…</p>;

  const count = HANOI_DISCOVERIES.filter((point) =>
    stamps.has(point.code),
  ).length;
  const total = HANOI_DISCOVERIES.length;
  const lakeCount = HANOI_EXPLORER_STOPS.filter((code) =>
    stamps.has(code),
  ).length;
  return (
    <>
      <article aria-live="polite">
        <strong>
          Hà Nội · {count}/{total} dấu
        </strong>
        <p>
          {lakeCount === HANOI_EXPLORER_STOPS.length
            ? `Đã mở danh hiệu ${HANOI_EXPLORER_TITLE.name}. Chọn trong Cài đặt → Tài khoản.`
            : `Ghé đủ ${HANOI_EXPLORER_STOPS.length} điểm trong nhóm Hồ Gươm để nhận danh hiệu ${HANOI_EXPLORER_TITLE.name}.`}
        </p>
      </article>
      {HANOI_DISCOVERY_GROUPS.map((group) => (
        <details
          className={styles.discoveryGroup}
          key={group.name}
          name="hanoi-book"
        >
          <summary>
            <span>{group.name}</span>
            <b>
              {group.stops.filter(({ code }) => stamps.has(code)).length}/
              {group.stops.length}
            </b>
          </summary>
          {group.stops.map(({ code, name, description }) => (
            <article key={code}>
              <strong>{name}</strong>
              <p>{description}</p>
              {stamps.has(code) ? (
                <p>
                  <b>Đã ghé</b>
                </p>
              ) : (
                <button
                  type="button"
                  className="gpn-btn sm"
                  aria-label={`Chỉ đường đến ${name}`}
                  onClick={() => onNavigate(code)}
                >
                  Chỉ đường
                </button>
              )}
            </article>
          ))}
        </details>
      ))}
    </>
  );
}
