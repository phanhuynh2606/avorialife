import { HelpPage } from "../../components/public-site/HelpPage";
import { Questions } from "../../components/public-site/Questions";
export const metadata = { title: "Câu hỏi thường gặp — Avoria Life" };
export default function FaqPage() {
  return (
    <HelpPage>
      <Questions />
    </HelpPage>
  );
}
