import type { ReactNode } from "react";
import { PublicFooter } from "./PublicFooter";
import { PublicHeader } from "./PublicHeader";
import styles from "./public-site.module.css";

interface PublicArticleProps {
  title: string;
  children: ReactNode;
}

export function PublicArticle({ title, children }: PublicArticleProps) {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main className={styles.guideSingle}>
        <article className={styles.guideSection}>
          <h1>{title}</h1>
          {children}
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
