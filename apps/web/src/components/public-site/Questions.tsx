"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { foldVi } from "../city-map-view";
import ui from "./help.module.css";
const groups = [
  {
    title: "Trước khi chơi",
    questions: [
      {
        id: "mien-phi",
        question: "Có mất tiền không?",
        answer: <p>Miễn phí.</p>,
      },
      {
        id: "cai-game",
        question: "Có cần cài game không?",
        answer: (
          <p>
            Không. Bạn chỉ cần kết nối mạng và mở trang chơi bằng trình duyệt.
          </p>
        ),
      },
      {
        id: "dien-thoai",
        question: "Chơi trên điện thoại được không?",
        answer: (
          <p>
            Được. Bạn nên xoay ngang để nhìn rõ đường đi và dễ chạm vào đồ trên
            quầy.
          </p>
        ),
      },
      {
        id: "trinh-duyet",
        question: "Cần máy và trình duyệt nào?",
        answer: (
          <>
            <p>
              Dùng phiên bản mới của Chrome, Edge, Cốc Cốc hoặc Safari, có hỗ
              trợ WebGPU hoặc WebGL2 để hiển thị cảnh 3D.
            </p>
            <p>
              Nếu game giật hoặc không tải được cảnh 3D, xem trang{" "}
              <Link href="/huong-dan/do-hoa">Game giật / đồ họa</Link>.
            </p>
          </>
        ),
      },
    ],
  },
  {
    title: "Lúc mới vào",
    questions: [
      {
        id: "bat-dau",
        question: "Bắt đầu chơi thế nào?",
        answer: (
          <p>
            <Link href="/register">Tạo tài khoản</Link>, đặt tên nhân vật rồi
            làm nhiệm vụ đầu tiên ở vườn. Bạn có thể tra thao tác trong{" "}
            <Link href="/huong-dan">cẩm nang</Link>.
          </p>
        ),
      },
      {
        id: "vao-vuon",
        question: "Lần đầu vào vườn mất bao lâu?",
        answer: (
          <p>
            Khi chơi thử trên máy tính, từ lúc bấm Bắt đầu đến khi thấy vườn mất
            khoảng 12 giây. Máy chậm hoặc mạng yếu có thể mất lâu hơn.
          </p>
        ),
      },
      {
        id: "muoi-phut",
        question: "Làm gì trong 10 phút đầu?",
        answer: (
          <p>
            Nghe Bà Tư hướng dẫn, chọn ô đất trống rồi gieo lúa mì. Khi lúa
            chín, gặt và bấm dấu + cạnh Xu để bán cho Anh Tín.
          </p>
        ),
      },
      {
        id: "tien-te",
        question: "Xu và Kim cương dùng ở đâu?",
        answer: (
          <p>
            Đây là tiền tệ trong Xóm Vườn, không quy đổi thành tiền thật.
          </p>
        ),
      },
      {
        id: "bao-loi",
        question: "Gửi báo lỗi ở đâu?",
        answer: (
          <p>
            Mở trang <Link href="/gop-y">Góp ý</Link> và chọn loại Lỗi. Mô tả
            thao tác dẫn đến lỗi và đính kèm ảnh nếu có.
          </p>
        ),
      },
    ],
  },
  {
    title: "Tài khoản",
    questions: [
      {
        id: "doi-may",
        question: "Đổi máy có mất tiến độ không?",
        answer: (
          <p>
            Tiến độ được lưu theo tài khoản. Đăng nhập bằng email cũ trên máy
            mới để chơi tiếp. Máy cũ sẽ đăng xuất.
          </p>
        ),
      },
      {
        id: "quen-mat-khau",
        question: "Quên mật khẩu thì làm sao?",
        answer: (
          <p>
            Mở trang <Link href="/login">đăng nhập</Link>, bấm Quên mật khẩu rồi
            nhập email đã đăng ký. Liên kết trong thư dùng được 30 phút. Không
            thấy thư thì xem cả mục thư rác. Nếu email không còn dùng được mà
            máy khác vẫn đăng nhập, mở Cài đặt → Hỗ trợ để gửi phiếu, hoặc xem{" "}
            <Link href="/lien-he">cách liên hệ</Link>.
          </p>
        ),
      },
    ],
  },
  {
    title: "Chơi cùng bạn",
    questions: [
      {
        id: "ban-be",
        question: "Làm sao chơi cùng bạn?",
        answer: (
          <p>
            Mở Bạn bè → Tìm, nhập ID của bạn rồi gửi lời mời. Khi bạn ấy đồng ý,
            chọn Thăm vườn hoặc Nhắn tin để hẹn nhau ra phố.
          </p>
        ),
      },
      {
        id: "mot-minh",
        question: "Chơi một mình được không?",
        answer: (
          <p>Bạn có thể tự chăm vườn, làm nhiệm vụ và đi câu khi đủ cấp.</p>
        ),
      },
    ],
  },
];
export function Questions() {
  const [query, setQuery] = useState("");
  useEffect(() => {
    function open() {
      const target = document.getElementById(location.hash.slice(1));
      if (target instanceof HTMLDetailsElement) {
        target.open = true;
        target.scrollIntoView();
      }
    }
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  const needle = foldVi(query.trim());
  const filtered = groups.map((group) => ({
    ...group,
    questions: group.questions.filter(({ question }) =>
      foldVi(question).includes(needle),
    ),
  }));
  return (
    <main className={ui.faq}>
      <div className={ui.heading}>
        <h1>Câu hỏi thường gặp</h1>
        <input
          type="search"
          aria-label="Tìm câu hỏi"
          placeholder="Tìm câu hỏi"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className={ui.columns}>
        <div>
          {filtered.every((g) => !g.questions.length) && (
            <p role="status">
              Chưa tìm thấy câu hỏi. Hãy thử từ khác hoặc gửi Góp ý.
            </p>
          )}
          {filtered.map(
            ({ title, questions }) =>
              questions.length > 0 && (
                <section key={title}>
                  <h2>{title}</h2>
                  {questions.map(({ id, question, answer }) => (
                    <details key={id} id={id}>
                      <summary>{question}</summary>
                      {answer}
                      <a href={"#" + id}>Liên kết đến câu hỏi này</a>
                    </details>
                  ))}
                </section>
              ),
          )}
        </div>
        <aside>
          <div className={ui.photo} />
          <h2>Bạn vẫn cần giúp?</h2>
          <Link href="/gop-y">Góp ý</Link>
          <Link href="/lien-he">Liên hệ</Link>
        </aside>
      </div>
    </main>
  );
}
