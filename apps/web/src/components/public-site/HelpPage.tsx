import { Paytone_One } from "next/font/google";
import type { ReactNode } from "react";
import { PublicFooter } from "./PublicFooter";
import { PublicHeader } from "./PublicHeader";
import styles from "./public-site.module.css";
import ui from "./help.module.css";

const display = Paytone_One({
  subsets: ["vietnamese", "latin"],
  weight: "400",
  variable: "--display",
});

export function HelpPage({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  return (
    <div className={`${styles.site} ${ui.help} ${display.variable}`}>
      <PublicHeader />
      {title ? (
        <main className={styles.guideSingle}>
          <article className={styles.guideSection}>
            <h1>{title}</h1>
            {children}
          </article>
        </main>
      ) : (
        children
      )}
      <PublicFooter />
    </div>
  );
}
