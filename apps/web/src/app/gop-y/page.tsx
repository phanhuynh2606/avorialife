import { FeedbackBoard } from "../../components/feedback/FeedbackBoard";
import { PublicArticle } from "../../components/public-site/PublicArticle";

export const metadata = { title: "Góp ý — Avoria Life" };

export default function FeedbackPage() {
  return (
    <PublicArticle title="Góp ý">
      <FeedbackBoard />
    </PublicArticle>
  );
}
