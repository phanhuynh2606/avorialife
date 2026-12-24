import { HelpPage } from "../../components/public-site/HelpPage";
import { Questions } from "../../components/public-site/Questions";
export const metadata = {
  title: "Câu hỏi thường gặp",
  description:
    "Giải đáp về Xóm Vườn: có mất phí không, chơi trên điện thoại được không, Xu và Kim cương dùng làm gì, mất tài khoản thì làm sao.",
};
export default function FaqPage() {
  return (
    <HelpPage>
      <Questions />
    </HelpPage>
  );
}
