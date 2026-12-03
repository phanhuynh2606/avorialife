"use client";

import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_IMAGE_BYTES,
  FEEDBACK_MAX_IMAGES,
  FEEDBACK_ROUTES,
  FeedbackCreateSchema,
} from "@avoria/contracts";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError, api } from "../../lib/api";
import { FEEDBACK_CATEGORY_LABELS, FEEDBACK_LOGIN } from "./constants";
import styles from "./feedback.module.css";

const MAX_IMAGE_EDGE = 1280;

interface FeedbackFormProps {
  onCancel: () => void;
  onCreated: () => void;
}

export function FeedbackForm({ onCancel, onCreated }: FeedbackFormProps) {
  const router = useRouter();
  const [images, setImages] = useState<string[]>([]);
  const [processing, setProcessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function selectImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    if (files.length + images.length > FEEDBACK_MAX_IMAGES) {
      setError(`Chỉ có thể đính kèm tối đa ${FEEDBACK_MAX_IMAGES} ảnh.`);
      return;
    }
    setProcessing(true);
    setError("");
    try {
      const resized: string[] = [];
      // Giải mã từng ảnh để giới hạn bộ nhớ với ảnh chụp độ phân giải cao.
      for (const file of files) resized.push(await resizeImage(file));
      setImages((previous) => [...previous, ...resized]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không đọc được ảnh đã chọn.",
      );
    } finally {
      setProcessing(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (processing || submitting) return;
    const data = new FormData(event.currentTarget);
    const parsed = FeedbackCreateSchema.safeParse({
      category: data.get("category"),
      title: data.get("title"),
      body: data.get("body"),
      images,
    });
    if (!parsed.success) {
      setError(
        "Kiểm tra loại góp ý, tiêu đề từ 5–120 ký tự và nội dung từ 10–2.000 ký tự.",
      );
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await api(FEEDBACK_ROUTES.BASE, {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401)
        router.push(FEEDBACK_LOGIN);
      else
        setError(err instanceof Error ? err.message : "Chưa gửi được góp ý.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <h2>Gửi góp ý</h2>
      <label>
        Loại góp ý
        <select name="category">
          {FEEDBACK_CATEGORIES.map((code) => (
            <option key={code} value={code}>
              {FEEDBACK_CATEGORY_LABELS[code]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tiêu đề
        <input name="title" required minLength={5} maxLength={120} />
      </label>
      <label>
        Nội dung
        <textarea
          name="body"
          rows={4}
          required
          minLength={10}
          maxLength={2000}
        />
      </label>
      <label>
        Ảnh đính kèm ({images.length}/{FEEDBACK_MAX_IMAGES})
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={
            processing || submitting || images.length >= FEEDBACK_MAX_IMAGES
          }
          onChange={selectImages}
        />
      </label>
      {images.length > 0 && (
        <div className={styles.images}>
          {images.map((src, index) => (
            <div key={index}>
              <img src={src} alt={`Ảnh đã chọn ${index + 1}`} />
              <button
                type="button"
                disabled={processing || submitting}
                onClick={() =>
                  setImages((previous) =>
                    previous.filter((_, i) => i !== index),
                  )
                }
              >
                Bỏ ảnh {index + 1}
              </button>
            </div>
          ))}
        </div>
      )}
      <small>
        Góp ý được đăng công khai. Không đính kèm thông tin riêng tư.
      </small>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {processing && <p role="status">Đang thu nhỏ ảnh…</p>}
      <div className={styles.filters}>
        <button type="submit" disabled={processing || submitting}>
          {submitting ? "Đang gửi…" : "Đăng góp ý"}
        </button>
        <button type="button" disabled={submitting} onClick={onCancel}>
          Hủy
        </button>
      </div>
    </form>
  );
}

async function resizeImage(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error(`Không đọc được ảnh ${file.name}.`);
    });
    const scale = Math.min(
      1,
      MAX_IMAGE_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Trình duyệt không hỗ trợ thu nhỏ ảnh.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Một số Safari trả PNG khi không mã hóa được WebP; JPEG cũng được API chấp nhận.
    for (const quality of [0.8, 0.65, 0.5, 0.35]) {
      const webp = canvas.toDataURL("image/webp", quality);
      const data = webp.startsWith("data:image/webp;")
        ? webp
        : canvas.toDataURL("image/jpeg", quality);
      if (
        (data.length - data.indexOf(",") - 1) * 0.75 <=
        FEEDBACK_MAX_IMAGE_BYTES
      )
        return data;
    }
    throw new Error(
      `Ảnh ${file.name} vẫn quá lớn sau khi thu nhỏ. Hãy chọn ảnh khác.`,
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
