"use client";

import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_ROUTES,
  FeedbackCreateSchema,
} from "@avoria/contracts";
import { useRouter } from "next/navigation";
import { ApiError, api } from "../../lib/api";
import { TicketForm } from "../TicketForm";
import { FEEDBACK_CATEGORY_LABELS, FEEDBACK_LOGIN } from "./constants";
import styles from "./feedback.module.css";

interface FeedbackFormProps {
  titleHint: (title: string) => React.ReactNode;
  onCancel: () => void;
  onCreated: () => void;
}

export function FeedbackForm({
  onCancel,
  onCreated,
  titleHint,
}: FeedbackFormProps) {
  const router = useRouter();

  return (
    <TicketForm
      titleHint={titleHint}
      categories={FEEDBACK_CATEGORIES}
      categoryLabels={FEEDBACK_CATEGORY_LABELS}
      categoryLabel="Loại góp ý"
      heading="Gửi góp ý"
      notice="Góp ý được đăng công khai. Không đính kèm thông tin riêng tư."
      submitLabel="Đăng góp ý"
      classNames={{
        form: styles.form,
        images: styles.images,
        picker: styles.picker,
        error: styles.error,
        actions: styles.filters,
      }}
      onCancel={onCancel}
      onSubmit={async (fields) => {
        const parsed = FeedbackCreateSchema.safeParse(fields);
        if (!parsed.success) {
          throw new Error(
            "Kiểm tra loại góp ý, tiêu đề từ 5–120 ký tự và nội dung từ 10–2.000 ký tự.",
          );
        }
        try {
          await api(FEEDBACK_ROUTES.BASE, {
            method: "POST",
            body: JSON.stringify(parsed.data),
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 401)
            router.push(FEEDBACK_LOGIN);
          throw err;
        }
        onCreated();
      }}
    />
  );
}
