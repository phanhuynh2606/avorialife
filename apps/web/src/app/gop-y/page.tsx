import { FeedbackBoard } from "../../components/feedback/FeedbackBoard";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = {
  title: "Góp ý",
  description:
    "Gửi góp ý, báo lỗi và bình chọn tính năng bạn muốn có trong game Xóm Vườn.",
};

export default function FeedbackPage() {
  return (
    <PublicArticle title="Góp ý">
      <FeedbackBoard />
    </PublicArticle>
  );
}
