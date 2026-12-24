"use client";
import { useState, useEffect, useRef } from "react";
import { foldVi } from "../city-map-view";
import ui from "./help.module.css";

const actions = [
  [
    "WASD",
    "Di chuyển",
    "Đi bộ bằng phím mũi tên, WASD hoặc bấm thẳng vào điểm muốn đến.",
  ],
  [
    "E",
    "Tương tác",
    "Đứng gần ô đất, chuồng nuôi, bếp hoặc NPC rồi bấm E để mở thao tác.",
  ],
  [
    "H",
    "Bấm còi / chuông",
    "Khi đang lái xe, bấm H để phát còi hoặc chuông xe đạp.",
  ],
  ["M", "Mở bản đồ", "Bấm phím M ngoài phố để mở hoặc đóng bản đồ dẫn đường."],
  [
    "B",
    "Lên xe và đi cùng nhau",
    "Bấm B ngoài phố để lên hoặc xuống xe. Khi xe còn chỗ, chọn bạn bè hoặc vợ chồng ở gần rồi bấm Mời đi cùng xe. Người đi cùng có thể chạm Xuống xe bất cứ lúc nào.",
  ],
  [
    "O",
    "Radio trên xe",
    "Khi ngồi trên xe ngoài phố, bấm O hoặc nút Radio cạnh đồng hồ xe để chuyển Tắt → Sáng Hà Nội → Phố Đêm → Tắt. Âm lượng theo thanh Nhạc. Xuống xe hoặc vào nhà sẽ tắt; lần lên xe sau cần tự bật lại.",
  ],
] as const;

const topics = [
  [
    "bat-dau",
    "Bắt đầu chơi",
    "vuon-sang",
    "điều khiển bàn phím di chuyển điện thoại bản đồ radio",
  ],
  ["cau-ca", "Câu cá", "cau-ca", "mồi hồ"],
  ["nhan-vat", "Tủ đồ", "tiem-may", "trang phục túi đồ nhân vật"],
  ["nhiem-vu", "Nhiệm vụ", "cot-truyen", "lên cấp xp"],
  [
    "vuon-nha",
    "Chăm vườn",
    "chuong-trai",
    "vật nuôi trồng cây bếp nhà nội thất",
  ],
  ["thoi-tiet", "Thời tiết", "mua-pho", "mùa vụ"],
  ["the-luc", "Thể lực", "tra-da", "sinh hoạt no bụng sạch sẽ tâm trạng"],
  ["ngoai-pho", "Đi lại", "ho-guom", "phố bản đồ phương tiện xe bằng lái"],
  ["mua-ban", "Mua bán", "cho-troi", "đơn hàng chợ"],
  ["shipper", "Shipper Crab", "shipper", "giao hàng"],
  ["giai-tri", "Làm thêm & giải trí", "nghe-quay", "nghề trò chơi board game"],
  ["doi-song", "Kết bạn", "hang-xom", "đời sống cộng đồng kết hôn hợp tác xã"],
  ["thu-cung", "Thú cưng", "thu-y", ""],
  ["su-kien", "Sự kiện", "pho-dem", "hộp thư mã quà giftcode"],
  ["so-lieu", "Bảng số liệu", "hop-tac-xa", "giá cấp mở khóa"],
] as const;

export function GuideIndex() {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");
  const nav = useRef<HTMLElement>(null);
  const needle = foldVi(query.trim());
  const matches = topics.filter(([, label, , tags]) =>
    foldVi(label + " " + tags).includes(needle),
  );
  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("main [id]"),
    ).filter((el) => topics.some(([id]) => id === el.id));
    function update() {
      const edge =
        (document.querySelector("header")?.offsetHeight ?? 0) +
        (nav.current?.offsetHeight ?? 0) +
        32;
      let current = "";
      for (const section of sections) {
        if (section.getBoundingClientRect().top > edge) break;
        current = section.id;
      }
      setActive(current);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  useEffect(() => {
    const item = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (item && nav.current)
      nav.current.scrollLeft =
        item.offsetLeft - (nav.current.clientWidth - item.offsetWidth) / 2;
  }, [active]);
  return (
    <>
      <div className={ui.directory} id="chu-de">
        <div className={ui.heading}>
          <h1>Cẩm nang người chơi</h1>
          <input
            type="search"
            placeholder="Bạn đang muốn làm gì?"
            aria-label="Bạn đang muốn làm gì?"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className={ui.tiles}>
          {matches.map(([id, label, image]) => (
            <a
              key={id}
              href={"#" + id}
              style={{
                backgroundImage:
                  "url(/images/landing/shot-" + image + "-sm.webp?v=2)",
              }}
            >
              <span>{label}</span>
            </a>
          ))}
        </div>
        {!matches.length && (
          <p role="status">
            Chưa tìm thấy chủ đề. Thử “câu cá” hoặc “lên cấp”.
          </p>
        )}
      </div>
      <nav className={ui.nav} ref={nav} aria-label="Mục lục cẩm nang">
        <a href="#chu-de">Chủ đề</a>
        {topics.map(([id, label]) => (
          <a
            key={id}
            aria-current={active === id ? "location" : undefined}
            href={"#" + id}
          >
            {label}
          </a>
        ))}
        <a href="/huong-dan/do-hoa">Đồ họa</a>
        <a href="/gop-y">Góp ý</a>
      </nav>
    </>
  );
}

const arrows: Record<string, string> = {
  ArrowUp: "W",
  ArrowDown: "S",
  ArrowLeft: "A",
  ArrowRight: "D",
};
export function Controls() {
  const [phone, setPhone] = useState(false);
  const [key, setKey] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        phone ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        !panel.current
      )
        return;
      const { top, bottom } = panel.current.getBoundingClientRect();
      if (bottom < 150 || top > window.innerHeight) return;
      const k = arrows[e.key] ?? e.key.toUpperCase();
      if (k.length === 1 && actions.some(([keys]) => keys.includes(k)))
        setKey(k);
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [phone]);
  return (
    <div className={ui.controls} ref={panel}>
      <button aria-pressed={!phone} onClick={() => setPhone(false)}>
        Máy tính
      </button>
      <button aria-pressed={phone} onClick={() => setPhone(true)}>
        Điện thoại
      </button>
      <div hidden={phone}>
        <p>Bấm hoặc gõ phím để xem cách dùng.</p>
        <div className={ui.keyboard}>
          {["WE", "ASD", "HBMO"].map((row) => (
            <div key={row}>
              {[...row].map((k) => (
                <button
                  key={k}
                  aria-pressed={key === k}
                  onClick={() => setKey(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div aria-live="polite">
          {actions.map(([keys, title, body]) => (
            <p key={keys} hidden={!!key && !keys.includes(key)}>
              <strong>{title}</strong> · {body}
            </p>
          ))}
        </div>
        {key && <button onClick={() => setKey("")}>Xem tất cả</button>}
      </div>
      <div className={ui.touch} hidden={!phone}>
        <p>
          Xoay ngang điện thoại. Chạm vào nơi muốn đến, rồi chạm ô đất hoặc vật
          nuôi để chăm sóc.
        </p>
        <p>
          Khi đi cùng xe, chạm Xuống xe để rời xe. Chạm Radio cạnh đồng hồ xe để
          đổi kênh.
        </p>
      </div>
    </div>
  );
}
