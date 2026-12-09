"use client";

import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_ROUTES,
  type FeedbackListResponse,
  type FeedbackView,
} from "@avoria/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api, hasSession, refreshSession } from "../../lib/api";
import { FeedbackForm } from "./FeedbackForm";
import {
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_LOGIN,
  FEEDBACK_STATUS_LABELS,
  feedbackImage,
} from "./constants";
import styles from "./feedback.module.css";

export function FeedbackBoard() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [mine, setMine] = useState(false);
  const [sort, setSort] = useState<"top" | "new">("top");
  const [category, setCategory] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    // GET công khai tải ngay; sau khi khôi phục phiên mới yêu cầu dữ liệu cá nhân.
    (hasSession() ? Promise.resolve(true) : refreshSession())
      .then((ok) => {
        if (active) setSignedIn(ok);
      })
      .catch(() => {
        if (active) setSignedIn(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function openForm() {
    if (!signedIn) router.push(FEEDBACK_LOGIN);
    else {
      setNotice("");
      setFormOpen(true);
    }
  }

  function showMine() {
    if (!signedIn) router.push(FEEDBACK_LOGIN);
    else setMine(true);
  }

  function onCreated() {
    setNotice("Đã gửi góp ý. Bạn có thể theo dõi phản hồi ở mục Của tôi.");
    setFormOpen(false);
    setCategory("");
    setMine(true);
    setSort("new");
    setRevision((previous) => previous + 1);
  }

  const query = new URLSearchParams({ sort });
  if (category) query.set("category", category);
  if (mine) query.set("mine", "1");
  const listUrl = `${FEEDBACK_ROUTES.BASE}?${query}`;

  return (
    <div className={styles.board}>
      <div className={styles.toolbar}>
        <p>Báo lỗi, đề xuất ý tưởng và bình chọn cho góp ý của hàng xóm.</p>
        <button type="button" disabled={signedIn === null} onClick={openForm}>
          Gửi góp ý
        </button>
      </div>
      {formOpen && (
        <FeedbackForm
          onCancel={() => setFormOpen(false)}
          onCreated={onCreated}
        />
      )}
      {notice && <p role="status">{notice}</p>}
      <div className={styles.toolbar}>
        <div
          className={styles.filters}
          role="group"
          aria-label="Danh sách góp ý"
        >
          <button
            type="button"
            aria-pressed={!mine}
            onClick={() => setMine(false)}
          >
            Cộng đồng
          </button>
          <button
            type="button"
            aria-pressed={mine}
            disabled={signedIn === null}
            onClick={showMine}
          >
            Của tôi
          </button>
        </div>
        <div className={styles.filters}>
          <label>
            Loại
            <select
              className="game-select"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">Tất cả</option>
              {FEEDBACK_CATEGORIES.map((code) => (
                <option key={code} value={code}>
                  {FEEDBACK_CATEGORY_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sắp xếp
            <select
              className="game-select"
              value={sort}
              onChange={(event) =>
                setSort(event.target.value === "new" ? "new" : "top")
              }
            >
              <option value="top">Nổi bật</option>
              <option value="new">Mới</option>
            </select>
          </label>
        </div>
      </div>
      <FeedbackList
        key={`${listUrl}|${signedIn === true}|${revision}`}
        url={listUrl}
        mine={mine}
        signedIn={signedIn}
        onReload={() => setRevision((previous) => previous + 1)}
      />
    </div>
  );
}

interface FeedbackListProps {
  url: string;
  mine: boolean;
  signedIn: boolean | null;
  onReload: () => void;
}

function FeedbackList({ url, mine, signedIn, onReload }: FeedbackListProps) {
  const router = useRouter();
  const [page, setPage] = useState<FeedbackListResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const cursor = page?.nextCursor;

  useEffect(() => {
    const controller = new AbortController();
    listFeedback(url, mine, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPage(result);
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401)
          router.push(FEEDBACK_LOGIN);
        else setError(err.message);
      });
    return () => controller.abort();
  }, [url, mine, router]);

  async function loadMore(cursor: string) {
    setBusy("more");
    setError("");
    try {
      const result = await listFeedback(
        `${url}&cursor=${encodeURIComponent(cursor)}`,
        mine,
      );
      setPage((previous) => {
        if (!previous) return result;
        const seen = new Set(previous.items.map(({ id }) => id));
        return {
          ...result,
          items: [
            ...previous.items,
            ...result.items.filter(({ id }) => !seen.has(id)),
          ],
        };
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401)
        router.push(FEEDBACK_LOGIN);
      else
        setError(err instanceof Error ? err.message : "Chưa tải được góp ý.");
    } finally {
      setBusy(null);
    }
  }

  async function vote(id: string) {
    if (!signedIn) {
      router.push(FEEDBACK_LOGIN);
      return;
    }
    setBusy(id);
    setError("");
    try {
      const result = await api<Pick<FeedbackView, "votes" | "votedByMe">>(
        `${FEEDBACK_ROUTES.BASE}/${FEEDBACK_ROUTES.VOTE.replace(":id", encodeURIComponent(id))}`,
        { method: "POST" },
      );
      setPage(
        (previous) =>
          previous && {
            ...previous,
            items: previous.items.map((item) =>
              item.id === id ? { ...item, ...result } : item,
            ),
          },
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401)
        router.push(FEEDBACK_LOGIN);
      else
        setError(
          err instanceof Error ? err.message : "Chưa lưu được bình chọn.",
        );
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {!page && !error && <p role="status">Đang tải góp ý…</p>}
      {!page && error && (
        <button type="button" onClick={onReload}>
          Thử lại
        </button>
      )}
      {page?.items.length === 0 && <p>Chưa có góp ý nào trong mục này.</p>}
      {page?.items.map((item) => (
        <article key={item.id} className={styles.note}>
          <button
            type="button"
            disabled={busy !== null || signedIn === null}
            aria-pressed={item.votedByMe}
            aria-label={`${item.votedByMe ? "Bỏ bình chọn" : "Bình chọn"} cho ${item.title}, ${item.votes} lượt`}
            onClick={() => void vote(item.id)}
          >
            ↑ {item.votes}
          </button>
          <div>
            <div className={styles.labels}>
              <span>{FEEDBACK_CATEGORY_LABELS[item.category]}</span>
              <span>{FEEDBACK_STATUS_LABELS[item.status]}</span>
            </div>
            <h2>{item.title}</h2>
            <small>
              {item.author} ·{" "}
              <time dateTime={item.createdAt}>
                {new Date(item.createdAt).toLocaleDateString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })}
              </time>
            </small>
            <p className={styles.message}>{item.body}</p>
            {item.imageCount > 0 && (
              <div className={styles.images}>
                {Array.from({ length: item.imageCount }, (_, index) => {
                  const src = feedbackImage(item.id, index);
                  return (
                    <a key={src} href={src} target="_blank" rel="noreferrer">
                      <img
                        src={src}
                        alt={`Ảnh đính kèm ${index + 1}`}
                        loading="lazy"
                      />
                    </a>
                  );
                })}
              </div>
            )}
            {item.adminReply && (
              <aside className={styles.reply}>
                <strong>Phản hồi của Admin</strong>
                <p className={styles.message}>{item.adminReply}</p>
              </aside>
            )}
            {item.rewardXu > 0 && (
              <p>
                Đã thưởng {item.rewardXu.toLocaleString("vi-VN")} Xu qua Hộp
                thư.
              </p>
            )}
          </div>
        </article>
      ))}
      {cursor && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void loadMore(cursor)}
        >
          {busy === "more" ? "Đang tải…" : "Xem thêm"}
        </button>
      )}
    </>
  );
}

async function listFeedback(url: string, _mine: boolean, signal?: AbortSignal) {
  // Lọc "Của tôi" khi token hết hạn: server trả 401, api() tự refresh rồi gửi lại
  return api<FeedbackListResponse>(url, { signal });
}
