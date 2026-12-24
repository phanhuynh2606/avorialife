import { FeedbackBoard } from "../../components/feedback/FeedbackBoard";
import { HelpPage } from "../../components/public-site/HelpPage";
import ui from "../../components/public-site/help.module.css";

export const metadata = {
  title: "Góp ý",
  description:
    "Gửi góp ý, báo lỗi và bình chọn tính năng bạn muốn có trong game Xóm Vườn.",
};

export default function FeedbackPage() {
  return (
    <HelpPage title="Góp ý">
      <div className={ui.feedback}>
        <FeedbackBoard />
      </div>
    </HelpPage>
  );
}
