import type { Metadata } from "next";
import { AccountPage } from "../../components/public-site/AccountPage";

export const metadata: Metadata = {
  title: "Tài khoản | Avoria Life",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AccountPage />;
}
