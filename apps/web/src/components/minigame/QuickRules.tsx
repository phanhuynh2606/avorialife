"use client";

import { useState } from "react";
import type { MinigameCode } from "@avoria/contracts";
import { Sheet } from "../ui";

type Section = { title: string; items: string[] };

// Tóm tắt đọc trong ~15 giây; luật đầy đủ và số chỉnh được nằm ở config/Notion GameBoard
const RULES: Partial<Record<MinigameCode, { name: string; sections: Section[] }>> = {
  typhu: {
    name: "Cờ Tỷ Phú",
    sections: [
      {
        title: "Xây nhà",
        items: [
          "🎲 Cổ điển: đủ bộ màu mới xây, xây đều tay, 4 nhà → khách sạn.",
          "⚡ Nhanh kiểu Việt: xây 1–4 nhà ngay ô vừa dừng, không cần đủ bộ.",
          "🏛️ Landmark: đủ 4 nhà, lần dừng sau mới xây; Landmark không bị mua lại.",
        ],
      },
      {
        title: "Tiền & đất",
        items: [
          "Thế chấp: đất vẫn của chủ cũ, chỉ không thu tiền thuê; chuộc lại trả thêm 10%.",
          "Mua lại ×2: dừng ô phố của người khác, trả thuê xong được mua lại giá gấp đôi (không áp dụng bến xe, công ty).",
          "Hết tiền: tự bán nhà rồi thế chấp theo danh sách xem trước; vẫn thiếu thì phá sản.",
        ],
      },
      {
        title: "Du lịch & thắng",
        items: [
          "✈️ Dừng Bãi Đỗ: trả 100 bay tới ô bất kỳ (trừ Vào Tù, Bãi Đỗ). Thẻ đẩy tới Bãi Đỗ thì chỉ nghỉ.",
          "Thắng độc quyền: 3 nhóm màu, đủ 4 bến xe, hoặc cả 1 cạnh bàn.",
          "Hết số vòng: ai giàu nhất thắng.",
        ],
      },
    ],
  },
  cangua: {
    name: "Cờ Cá Ngựa",
    sections: [
      {
        title: "Đi & đá",
        items: [
          "1 xúc xắc: ra 6 mới xuất quân (tuỳ bàn: 1 hoặc 6). 2 xúc xắc: đổ đôi hoặc 1+6.",
          "Đứng trúng ngựa địch thì đá nó về chuồng. Không nhảy qua đầu ngựa khác.",
          "Đổ thưởng (6 / đôi) được đổ tiếp; 3 lần liền thì mất lượt.",
        ],
      },
      {
        title: "Bàn Vui nhộn",
        items: [
          "🛡️ Ô an toàn: đứng chung được, không bị đá, không chắn đường.",
          "🌀 Cổng: đáp đúng cổng được chọn vụt +14 ô (cổng ra có ngựa địch thì đá luôn).",
        ],
      },
      {
        title: "Vào chuồng (tuỳ bàn)",
        items: [
          "Truyền thống: dừng đúng cửa; từ cửa ra n lên bậc n; ở bậc k phải ra đúng k+1.",
          "Đếm thẳng: bước dư đi thẳng vào chuồng; trong chuồng mỗi lần đổ thưởng lên 1 bậc.",
          "Đếm cả trong chuồng: cộng đúng số bước, không vượt bậc 6.",
          "Đổ đôi (2 xúc xắc): ngựa ở cửa/trong chuồng được lên thêm 1 bậc.",
        ],
      },
      { title: "Thắng", items: ["4 ngựa đứng bậc 3–6 (tuỳ bàn: cả 4 vào chuồng)."] },
    ],
  },
  tienlen: {
    name: "Tiến Lên",
    sections: [
      {
        title: "Tới trắng (thắng ngay, mỗi người trả 4 phần)",
        items: [
          "Sảnh rồng 3→A › Tứ quý heo › 5 đôi thông › 6 đôi › Tứ quý 3.",
          "Bàn Chơi vui có thể bật thêm: Đồng màu 13 lá, Không có J/Q/K.",
        ],
      },
      {
        title: "Phạt cuối ván (phần)",
        items: [
          "Thối heo: đen 1 · đỏ 2 mỗi lá.",
          "Thối hàng: 3 đôi thông 3 · tứ quý 4 · 4 đôi thông 5 · mỗi đôi thêm +1.",
          "Cóng (chưa đánh lá nào): +2, cộng dồn với thối.",
        ],
      },
      {
        title: "Về nhất",
        items: ["Mặc định cấm về bằng heo hoặc hàng: hết bài kiểu đó bị xếp chót (bàn Chơi vui chỉnh được)."],
      },
    ],
  },
};

/** Nút "📖 Luật nhanh" + bảng tóm tắt theo tab; game chưa có bản tóm tắt thì không hiện nút. */
export function QuickRules({ game }: { game: MinigameCode }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const rules = RULES[game];
  if (!rules) return null;
  const section = rules.sections[tab]!;
  return (
    <>
      <button type="button" className="gpn-btn sm alt" onClick={() => setOpen(true)}>
        📖 Luật nhanh
      </button>
      {open && (
        <Sheet title={`Luật nhanh · ${rules.name}`} onClose={() => setOpen(false)}>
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
