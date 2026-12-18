"use client";

import {
  SUPPORT_CATEGORIES,
  SUPPORT_ROUTES,
  SupportCreateSchema,
  type SupportTicketDetail,
  type SupportTicketView,
} from "@avoria/contracts";
import type { GameBridge } from "@avoria/game-client/bridge";
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../lib/api";
import { GiTiedScroll } from "../icons";
import { TicketForm } from "../TicketForm";
import { GamePanel } from "../ui";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_LABELS } from "./constants";
import styles from "./support.module.css";

const SUPPORT_TAB = { SEND: "send", MINE: "mine" } as const;
const TABS = [
  { id: SUPPORT_TAB.SEND, label: "Gửi phiếu" },
  { id: SUPPORT_TAB.MINE, label: "Phiếu của tôi" },
];

interface SupportPanelProps {
  bridge?: GameBridge;
  reportBug?: boolean;
  onClose: () => void;
}

export function SupportPanel({ onClose, bridge, reportBug }: SupportPanelProps) {
  const [tab, setTab] = useState<string>(SUPPORT_TAB.SEND);
  const [sent, setSent] = useState(false);
  // Giữ 1 key cho bản nháp: gửi lại sau lỗi mạng không tạo phiếu thứ hai; gửi xong mới đổi key
  const idemKey = useRef(crypto.randomUUID());

  return (
    <GamePanel
      title="Hỗ trợ"
      icon={<GiTiedScroll />}
      onClose={onClose}
      tabs={TABS}
      tab={tab}
      onTab={setTab}
      size="sm"
    >
      <div
        hidden={tab !== SUPPORT_TAB.SEND}
        role="tabpanel"
        aria-label="Gửi phiếu"
      >
        <TicketForm
          bridge={bridge}
          initialCategory={reportBug ? "bug" : undefined}
          categories={SUPPORT_CATEGORIES}
          categoryLabels={SUPPORT_CATEGORY_LABELS}
          categoryLabel="Loại phiếu"
          notice="Phiếu chỉ Ban quản trị đọc được."
          submitLabel="Gửi phiếu"
          classNames={{
            form: `gpn-section ${styles.form}`,
            images: styles.previews,
            error: "gpn-err",
            actions: "gpn-row-wrap",
            submit: "gpn-btn",
            removeImage: "gpn-btn sm alt",
          }}
          onSubmit={async (fields) => {
            const parsed = SupportCreateSchema.safeParse(fields);
            if (!parsed.success) {
              throw new Error(
                "Kiểm tra loại phiếu, tiêu đề từ 5–120 ký tự và nội dung từ 10–2.000 ký tự.",
              );
            }
            await api<SupportTicketView>(SUPPORT_ROUTES.BASE, {
              method: "POST",
              headers: { "Idempotency-Key": idemKey.current },
              body: JSON.stringify(parsed.data),
            });
            idemKey.current = crypto.randomUUID();
            setSent(true);
            setTab(SUPPORT_TAB.MINE);
          }}
        />
      </div>
      {tab === SUPPORT_TAB.MINE && (
        <div className="gpn-qlist" role="tabpanel" aria-label="Phiếu của tôi">
          {sent && (
            <p className="gpn-hint" role="status">
              Đã gửi phiếu hỗ trợ.
            </p>
          )}
          <SupportTickets />
        </div>
      )}
    </GamePanel>
  );
}

function SupportTickets() {
  const [tickets, setTickets] = useState<SupportTicketView[]>();
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api<SupportTicketView[]>(SUPPORT_ROUTES.BASE, { cache: "no-store" })
      .then((list) => {
        if (active) setTickets(list);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof ApiError
              ? err.message
              : "Không tải được danh sách phiếu.",
          );
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  if (error) {
    return (
      <div className="gpn-qlist">
        <p className="gpn-err" role="alert">
          {error}
        </p>
        <button
          type="button"
          className="gpn-btn sm alt"
          onClick={() => {
            setError("");
            setAttempt((previous) => previous + 1);
          }}
        >
          Thử lại
        </button>
      </div>
    );
  }
  if (!tickets)
    return (
      <p className="gpn-empty" role="status">
        Đang tải danh sách phiếu…
      </p>
    );
  if (!tickets.length)
    return <p className="gpn-empty">Bạn chưa gửi phiếu hỗ trợ nào.</p>;
  if (selected)
    return <SupportDetails id={selected} onBack={() => setSelected(null)} />;

  return (
    <ul className="gpn-list-clean gpn-qlist">
      {tickets.map((ticket) => (
        <li key={ticket.id}>
          <button
            type="button"
            className={`gpn-section ${styles.ticket}`}
            onClick={() => setSelected(ticket.id)}
          >
            <strong>{ticket.title}</strong>
            <span className="gpn-hint">
              {SUPPORT_CATEGORY_LABELS[ticket.category]} ·{" "}
              {SUPPORT_STATUS_LABELS[ticket.status]}
            </span>
            <time dateTime={ticket.createdAt}>
              {new Date(ticket.createdAt).toLocaleString("vi-VN", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </time>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface SupportDetailsProps {
  id: string;
  onBack: () => void;
}

function SupportDetails({ id, onBack }: SupportDetailsProps) {
  const [ticket, setTicket] = useState<SupportTicketDetail>();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<SupportTicketDetail>(
      `${SUPPORT_ROUTES.BASE}/${encodeURIComponent(id)}`,
      { cache: "no-store" },
    )
      .then((detail) => {
        if (active) setTicket(detail);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof ApiError
              ? err.message
              : "Không tải được chi tiết phiếu.",
          );
      });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <div className="gpn-qlist">
      <div className="gpn-row-wrap">
        <button type="button" className="gpn-btn sm alt" onClick={onBack}>
          Về danh sách
        </button>
      </div>
      {error && (
        <p className="gpn-err" role="alert">
          {error}
        </p>
      )}
      {!ticket && !error && (
        <p className="gpn-empty" role="status">
          Đang tải chi tiết phiếu…
        </p>
      )}
      {ticket && (
        <>
          <section className={`gpn-section ${styles.details}`}>
            <h3>{ticket.title}</h3>
            <p>
              {SUPPORT_CATEGORY_LABELS[ticket.category]} ·{" "}
              {SUPPORT_STATUS_LABELS[ticket.status]}
            </p>
            <p className={styles.message}>{ticket.body}</p>
            {ticket.images.map((src, index) => (
              <img key={index} src={src} alt={`Ảnh đính kèm ${index + 1}`} />
            ))}
          </section>
          <section className={`gpn-section ${styles.details}`}>
            <h3>Phản hồi của Ban quản trị</h3>
            <p className={styles.message}>
              {ticket.adminReply || "Chưa có phản hồi."}
            </p>
          </section>
          {ticket.compensation && (
            <section className={`gpn-section ${styles.details}`}>
              <h3>Đền bù</h3>
              <ul className="gpn-list-clean">
                {ticket.compensation.xu > 0 && (
                  <li>{ticket.compensation.xu.toLocaleString("vi-VN")} Xu</li>
                )}
                {ticket.compensation.items.map((item, index) => (
                  <li key={index}>
                    {item.name} × {item.quantity.toLocaleString("vi-VN")}
                  </li>
                ))}
              </ul>
              <p>Mở Hộp thư trong game để nhận đền bù.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
