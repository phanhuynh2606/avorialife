"use client";

import {
  FEEDBACK_MAX_IMAGE_BYTES,
  FEEDBACK_MAX_IMAGES,
} from "@avoria/contracts";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { GameSelect } from "./GameSelect";

const MAX_IMAGE_EDGE = 1280;

interface TicketFormProps<T extends string> {
  categories: readonly T[];
  categoryLabels: Record<T, string>;
  categoryLabel: string;
  heading?: string;
  notice: string;
  submitLabel: string;
  classNames: {
    form?: string;
    images?: string;
    error?: string;
    actions?: string;
    submit?: string;
    removeImage?: string;
  };
  onCancel?: () => void;
  onSubmit: (fields: {
    category: FormDataEntryValue | null;
    title: FormDataEntryValue | null;
    body: FormDataEntryValue | null;
    images: string[];
  }) => Promise<void>;
}

export function TicketForm<T extends string>({
  categories,
  categoryLabels,
  categoryLabel,
  heading,
  notice,
  submitLabel,
  classNames,
  onCancel,
  onSubmit,
}: TicketFormProps<T>) {
  const submittingRef = useRef(false);
  const [category, setCategory] = useState<T | "">(categories[0] ?? "");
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
    if (processing || submittingRef.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      await onSubmit({
        category: data.get("category"),
        title: data.get("title"),
        body: data.get("body"),
        images,
      });
      form.reset();
      setCategory(categories[0] ?? "");
      setImages([]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Chưa gửi được. Hãy thử lại.",
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form className={classNames.form} onSubmit={submit}>
      {heading && <h2>{heading}</h2>}
      <label>
        {categoryLabel}
        <GameSelect
          label={categoryLabel}
          name="category"
          value={category}
          onValueChange={setCategory}
          disabled={submitting}
          options={categories.map((code) => ({ value: code, label: categoryLabels[code] }))}
        />
      </label>
      <label>
        Tiêu đề
        <input
          name="title"
          required
          minLength={5}
          maxLength={120}
          disabled={submitting}
        />
      </label>
      <label>
        Nội dung
        <textarea
          name="body"
          rows={4}
          required
          minLength={10}
          maxLength={2000}
          disabled={submitting}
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
        <div className={classNames.images}>
          {images.map((src, index) => (
            <div key={index}>
              <img src={src} alt={`Ảnh đã chọn ${index + 1}`} />
              <button
                type="button"
                className={classNames.removeImage}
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
      <small>{notice}</small>
      {error && (
        <p className={classNames.error} role="alert">
          {error}
        </p>
      )}
      {processing && <p role="status">Đang thu nhỏ ảnh…</p>}
      <div className={classNames.actions}>
        <button
          type="submit"
          className={classNames.submit}
          disabled={processing || submitting}
        >
          {submitting ? "Đang gửi…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" disabled={submitting} onClick={onCancel}>
            Hủy
          </button>
        )}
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
