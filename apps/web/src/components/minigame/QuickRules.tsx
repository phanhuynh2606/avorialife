"use client";

import { useState } from "react";
import type { MinigameCode } from "@avoria/contracts";
import { QUICK_RULES } from "../../lib/minigame-rules";
import { Icon } from "../icons";
import { Sheet } from "../ui";

/** Nút "📖 Luật nhanh" + bảng tóm tắt theo tab; game chưa có bản tóm tắt thì không hiện nút. */
export function QuickRules({ game }: { game: MinigameCode }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const rules = QUICK_RULES[game];
  if (!rules) return null;
  const section = rules.sections[tab]!;
  return (
    <>
      <button type="button" className="gpn-btn sm alt" onClick={() => setOpen(true)}>
        📖 Luật nhanh
      </button>
      {open && (
        <Sheet title={`Luật nhanh · ${rules.name}`} icon={<Icon.quests />} onClose={() => setOpen(false)}>
          <div className="mg-actions mg-rules-tabs" role="tablist">
            {rules.sections.map((s, i) => (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={i === tab}
                className={`gpn-btn sm${i === tab ? "" : " alt"}`}
                onClick={() => setTab(i)}
              >
                {s.title}
              </button>
            ))}
          </div>
          <ul className="mg-rules">
            {section.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}
