import {
  MINIGAME_CODES,
  MINIGAME_CONFIG,
  type MinigameCode,
} from "@avoria/game-config";
import Image from "next/image";
import Link from "next/link";
import { QUICK_RULES } from "../../lib/minigame-rules";
import { PlayLink } from "./PlayLink";
import { PublicHeader } from "./PublicHeader";
import { PublicFooter } from "./PublicFooter";
import styles from "./public-site.module.css";

const GAME_BASICS: Record<MinigameCode, string> = {
  caro: "Hai bên lần lượt đặt X hoặc O vào ô trống. Nối năm quân theo hàng ngang, dọc hoặc chéo để thắng. Ở bộ luật Chặn 2 đầu, hàng thắng cần ít nhất một đầu trống.",
  oanquan:
    "Chọn một ô dân phía mình và một hướng rải. Nếu sau lần rải gặp một ô trống rồi đến ô có quân, bạn có thể ăn quân ở ô đó. Khi hai ô quan cạn, gom dân còn lại phía mình và so điểm.",
  cotuong:
    "Chọn quân rồi chọn ô đến hợp lệ. Dùng Xe, Pháo, Mã và các quân khác để ép đối thủ hết nước đi hợp lệ. Tướng ở trong cung và hai Tướng không được nhìn thẳng nhau qua cột trống.",
  covua:
    "Trắng đi trước, hai bên thay phiên đi một quân. Chiếu hết Vua đối thủ để thắng. Nếu bên tới lượt hết nước hợp lệ mà Vua không bị chiếu thì hòa.",
  cothu:
    "Đưa quân vào hang đối phương hoặc bắt hết quân của họ. Thú lớn thường ăn thú nhỏ, nhưng Chuột có thể bắt Voi. Bẫy và sông ảnh hưởng đến nước đi và bắt quân.",
  bantau:
    "Xếp và chốt hạm đội trên lưới, sau đó chọn ô chưa bắn trên bàn đối thủ. Nếu bàn bật bắn tiếp khi trúng, bạn giữ lượt sau cú bắn trúng. Ai đánh chìm toàn bộ hạm đội đối phương trước sẽ thắng.",
  cangua:
    "Đổ xúc xắc để xuất quân hoặc di chuyển ngựa. Đưa đủ ngựa về chuồng theo điều kiện của bộ luật bàn.",
  tienlen:
    "Đánh một lá hoặc một bộ bài hợp lệ. Người tiếp theo đánh bộ cùng loại mạnh hơn, chặt theo luật bàn hoặc bỏ lượt. Mục tiêu là hết bài trước với nước về hợp lệ.",
  baucua:
    "Chọn các hình con vật bằng chip trong ván rồi chốt lượt. Kết quả phụ thuộc vào các mặt xúc xắc trùng với hình đã chọn. Hết các vòng, ai còn nhiều chip nhất đứng đầu.",
  typhu:
    "Đổ xúc xắc để di chuyển, mua đất và thu tiền thuê khi người khác ghé ô của bạn. Cách xây nhà và điều kiện thắng phụ thuộc vào bộ luật bàn.",
  tala: "Ăn hoặc bốc bài để ghép phỏm, rồi đánh một lá rác. Ù sẽ thắng ngay. Nếu không ai ù, so điểm các lá lẻ sau khi hạ phỏm.",
  sam: "Đánh bài để về hết tay trước. Theo bộ luật có Báo Sâm, bạn có thể báo đầu ván để đánh trước và thử về hết bài mà không bị chặn.",
};

export function BoardGameGuide() {
  return (
    <div className={styles.site}>
      <PublicHeader />
      <main>
        <div className={styles.guideHero}>
          <div className={styles.guideHeroInner}>
            <h1>Luật board game</h1>
            <p className={styles.guideLead}>
              Tìm bàn chơi cùng bạn bè và xem mục tiêu, cách đi cùng các luật
              riêng của từng trò trong Avoria Life.
            </p>
          </div>
        </div>

        <div className={`${styles.container} ${styles.rulesContent}`}>
          <section
            className={styles.guideSection}
            aria-labelledby="join-table-title"
          >
            <h2 id="join-table-title">Cách vào bàn</h2>
            <ol className={styles.bulletList}>
              <li>
                Từ ngoài phố, mở bản đồ và tìm <strong>Bàn đá Công Viên</strong>{" "}
                hoặc <strong>Khu Trò Chơi Anh Phúc</strong>.
              </li>
              <li>
                Chọn bàn còn ghế trong sảnh, nhập mã bàn bạn gửi hoặc đến gần
                bàn và bấm <kbd>E</kbd>.
              </li>
              <li>
                Kiểm tra tên bộ luật trước khi ngồi. Bàn Chơi vui có thể có tùy
                chọn do chủ bàn đặt.
              </li>
            </ol>
          </section>

          <section
            className={styles.guideSection}
            aria-labelledby="game-rules-title"
          >
            <h2 id="game-rules-title">Luật theo từng trò</h2>
            <div className={styles.rulesList}>
              {MINIGAME_CODES.map((code) => (
                <details key={code}>
                  <summary>
                    <Image
                      src={`/minigames/icons/${code}.webp`}
                      width={40}
                      height={40}
                      alt=""
                    />
                    <span>{MINIGAME_CONFIG.games[code].name}</span>
                  </summary>
                  <div className={styles.ruleBody}>
                    <p>{GAME_BASICS[code]}</p>
                    {QUICK_RULES[code]?.sections.map(({ title, items }) => (
                      <div key={title}>
                        <h3>{title}</h3>
                        <ul className={styles.bulletList}>
                          {items.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </section>

          <div className={styles.guideEndBox}>
            <Link
              className={styles.backLink}
              href="/huong-dan#giai-tri"
              prefetch={false}
            >
              ← Làm thêm và giải trí
            </Link>
            <PlayLink />
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
