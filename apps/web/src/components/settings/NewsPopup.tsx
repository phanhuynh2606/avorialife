import { GamePanel } from "../ui";
import { useJobState } from "../../lib/job-state";
import { LATEST_NEWS, WHATS_NEW } from "../../lib/whats-new";
import type { PlayerSettings } from "../../lib/settings";

export function NewsPopup({
  seenNews,
  setPref,
}: {
  seenNews: string;
  setPref: (patch: Partial<PlayerSettings>) => void;
}) {
  const job = useJobState();
  if (seenNews === LATEST_NEWS || job?.session || job?.finished?.reason === "done") return null;
  const dismissNews = () => setPref({ seenNews: LATEST_NEWS });
  return (
    <GamePanel
      size="sm"
      title="Có gì mới"
      icon={<img src="/icons/news-gift.webp" width={36} height={36} alt="" />}
      onClose={dismissNews}
      footer={
        <button type="button" className="gpn-btn" onClick={dismissNews}>
          Chơi tiếp
        </button>
      }
    >
      <ul className="gpn-list-clean">
        {WHATS_NEW[0]!.items.map((item) => (
          <li className="gpn-notif-card" key={item}>
            {item}
          </li>
        ))}
      </ul>
      <p className="gpn-hint">Xem lại các bản trước ở Cài đặt → Có gì mới</p>
    </GamePanel>
  );
}
