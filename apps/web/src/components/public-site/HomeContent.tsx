import {
  DAILY_QUESTS_PER_DAY,
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_DRILLS,
  DRIVING_LICENSE,
  DRIVING_STAGE_NAMES,
  FISHING_SPECIES,
  HANOI_DISCOVERIES,
  PET_SPECIES,
  STORY_QUESTS,
  SIDE_QUESTS,
  VEHICLES,
  WEEKLY_QUESTS,
} from "@avoria/game-config";
import { Paytone_One } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { ItemIcon } from "../ItemIcon";
import { EmbeddedBrowserBanner } from "./EmbeddedBrowserBanner";
import { PlayLink } from "./PlayLink";
import { PublicFooter } from "./PublicFooter";
import { PublicHeader } from "./PublicHeader";
import home from "./home.module.css";
import styles from "./public-site.module.css";
import { LiveShot } from "./LiveShot";
import { CarTry } from "./tryout/CarTry";
import { ClothesTry } from "./tryout/ClothesTry";
import { DayDock, type DayStop } from "./tryout/DayDock";
import { GardenTry } from "./tryout/GardenTry";
import { PhoneTry } from "./tryout/PhoneTry";
import { SignQuiz } from "./tryout/SignQuiz";
import { YardTry } from "./tryout/YardTry";

const display = Paytone_One({ subsets: ["vietnamese", "latin"], weight: "400" });

const CONFIG = DEFAULT_GAMEPLAY_CONFIG;
// Số lượng đếm từ dữ liệu game để trang không lệch khi thêm nội dung.
const count = (group: object) => Object.keys(group).length;

const JOBS = [
  ["shipper", "Shipper", "Nhận đơn, chằng hàng, chạy xe qua phố. Trời mưa thì che hàng, khách đổi chỗ thì tìm đường khác."],
  ["nha-hang", "Nhà hàng", "Ghi món, nấu theo phiếu rồi bưng khay ra đúng bàn."],
  ["nghe-quay", "Pha chế", "Pha đúng món, lắc ly rồi đưa tận tay khách."],
  ["ban-hang", "Bán hàng", "Quét món, bỏ túi và trả tiền thừa bằng từng tờ."],
  ["tra-da", "Quán trà đá", "Giữ tay rót cho đúng vạch, đừng để tràn."],
  ["goi-dau", "Gội đầu, cắt tóc", "Canh kéo đúng lúc, khách ưng hay không thấy ngay trên mặt."],
  ["sua-xe", "Sửa xe đạp", "Nhìn xe hỏng chỗ nào rồi chọn đúng đồ nghề."],
  ["ho-so", "Hồ sơ phường", "Soi đơn, căn cước, khuôn mặt rồi tự tay đóng dấu."],
] as const;

const EXAMS = [
  [DRIVING_LICENSE.A1, "thi-xe-may", "Hạng A1, xe máy", "Xe máy đang thi vòng số 8 ở sân sát hạch"],
  [DRIVING_LICENSE.B, "thi-o-to", "Hạng B, ô tô", "Ô tô đang làm bài thi sa hình"],
] as const;

const TOWN = [
  ["cho-troi", "Chợ Trời", "Mở quầy, bày hàng nhà mình, tự đặt giá rồi chờ người chơi khác mua. Hoặc đi săn hàng rẻ."],
  ["thu-y", "Phòng khám Thú y", "Nhận nuôi một bé, sắm nơ, vòng cổ, áo. Thân rồi thì dạy nó ngồi, bắt tay, lăn một vòng."],
  ["ngoc-son", "Đền Ngọc Sơn", "Qua cầu Thê Húc, tới trước đền xin một lời chúc cho ngày hôm nay."],
  ["mua-pho", "Mưa và cầu vồng", "Phố có nắng, có mưa, có bốn mùa. Thấy cầu vồng thì ra bờ hồ nhận bưu thiếp."],
  ["ket-hon", "Kết hôn", "Thân nhau đủ lâu thì trao nhẫn, có rương chung và chăm vườn cùng nhau."],
  ["hop-tac-xa", "Hợp tác xã", "Góp công góp vốn với bạn bè, trồng Lúa Thần Kim Cương và Sen Ngọc Hoàng."],
] as const;

const DAY: readonly DayStop[] = [
  { id: "gio-6", hour: "6h", name: "Ra vườn" },
  { id: "gio-7", hour: "7h", name: "Điện thoại" },
  { id: "gio-9", hour: "9h", name: "Đi làm" },
  { id: "gio-14", hour: "14h", name: "Thi lái xe" },
  { id: "gio-15", hour: "15h", name: "Thử đồ" },
  { id: "gio-17", hour: "17h", name: "Dạo phố" },
  { id: "gio-20", hour: "20h", name: "Bạn bè" },
];

const READ_MORE = [
  ["/huong-dan", "cot-truyen", "Cẩm nang người chơi", "Từ luống lúa đầu tiên tới chiếc xe đầu tiên."],
  ["/huong-dan#so-lieu", "chuong-trai", "Bảng số liệu", "Giá, thời gian chín, cấp mở của cây, vật nuôi và xe."],
  ["/luat-board-game", "ban-co", "Luật các trò trên bàn", "Ô ăn quan, cá ngựa, tiến lên, cờ tỷ phú."],
  ["/faq", "hang-xom", "Hỏi đáp", "Tài khoản, thiết bị, chơi cùng bạn."],
  ["/huong-dan/do-hoa", "pho-dem", "Máy chạy giật?", "Chỉnh vài nút là mượt hơn."],
] as const;

const MORE = [
  "Đơn hàng của hàng xóm", "Chuyện riêng với từng NPC", "Vòng quay may mắn", "Ảnh selfie ngoài phố", "Radio trên xe",
  "Đổ xăng, sạc pin", "Độ máy, sơn xe", "Chở bạn phía sau", "Nói chuyện bằng mic", "Tặng quà, gửi thư",
  "Bảng xếp hạng tuần", "Thành tựu và danh hiệu", "Sự kiện xóm", "Đổi phiếu lấy quà", "Cây ăn quả", "Trang trí sân vườn",
  "Mở rộng đất", "Mời bạn nhận thưởng",
] as const;

const MILESTONES: [level: number, text: string][] = [
  [1, "Gieo luống lúa đầu tiên cùng Bà Tư"],
  [CONFIG.cooking.unlockLevel, "Nhóm bếp, nấu món đầu tiên"],
  [CONFIG.shipper.unlockLevel, "Nhận xe đạp và chạy chuyến Shipper đầu"],
  [CONFIG.market.unlockLevel, "Mở sạp ở Chợ Trời"],
  [VEHICLES.motorbike!.unlockLevel, "Mua xe cub cổ"],
  [VEHICLES.car!.unlockLevel, "Bước vào showroom ô tô"],
  [CONFIG.marriage.unlockLevel, "Kết hôn"],
  [CONFIG.guild.unlockLevel, "Lập hợp tác xã với bạn bè"],
  [VEHICLES.classic!.unlockLevel, "Cầm lái chiếc xe cổ 1936"],
];

const QUESTIONS = [
  ["Có mất tiền không?", "Không. Game miễn phí."],
  ["Có phải cài gì không?", "Không. Mở trang này, bấm Chơi ngay, tạo tài khoản là vào vườn."],
  ["Chơi trên điện thoại được không?", "Được. Nên xoay ngang máy để nhìn rộng và dễ chạm hơn."],
  ["Không có bạn chơi cùng thì sao?", "Vẫn chơi được. Vườn, nghề, cốt truyện và chuyện của hàng xóm đều làm một mình được."],
  ["Bỏ đó vài hôm có mất vườn không?", "Tài khoản, nhà cửa và đồ đạc vẫn được lưu. Cây chín để quá lâu có thể héo, nên rảnh thì ghé tưới."],
] as const;

interface ShotProps {
  name: string;
  alt: string;
  sizes?: string;
}

/** Ảnh chụp trong game: có bản nhỏ cho điện thoại và chỉ tải khi cuộn tới. */
function Shot({ name, alt, sizes = "100vw" }: ShotProps) {
  const src = `/images/landing/shot-${name}`;
  return (
    <img
      src={`${src}.webp?v=2`}
      srcSet={`${src}-sm.webp?v=2 960w, ${src}.webp?v=2 1920w`}
      sizes={sizes}
      width={1920}
      height={1080}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  );
}

/** Ảnh kèm biển tên phố xanh trắng ghi nơi chụp. */
function Place({ place, className, ...shot }: ShotProps & { place: string; className?: string }) {
  return (
    <figure className={`${home.place} ${className ?? ""}`}>
      <Shot {...shot} />
      <figcaption className={home.plate}>{place}</figcaption>
    </figure>
  );
}

function Intro({ id, hour, title, children }: { id: string; hour: string; title: string; children: ReactNode }) {
  return (
    <div className={home.intro}>
      <h2 id={id} className={display.className}>
        <span>{hour}</span> {title}
      </h2>
      <p>{children}</p>
    </div>
  );
}

export function HomeContent() {
  return (
    <div className={`${styles.site} ${home.home}`}>
      <PublicHeader />
      <DayDock stops={DAY} />
      <EmbeddedBrowserBanner />
      <main>
        <section className={home.hero} aria-labelledby="home-title">
          <img
            src="/images/landing/shot-vuon-sang.webp"
            srcSet="/images/landing/shot-vuon-sang-sm.webp 960w, /images/landing/shot-vuon-sang.webp 1920w"
            sizes="100vw"
            width={1920}
            height={1080}
            alt="Vườn nhà buổi sáng trong game Xóm Vườn"
            fetchPriority="high"
          />
          <div className={home.heroCopy}>
            <h1 id="home-title" className={display.className}>
              Về vườn, ra phố
            </h1>
            <p>
              Ở Xóm Vườn, ông để lại cho bạn một mảnh vườn, ngoài cổng là phố Hồ Gươm. Trồng rau, nuôi gà, đi làm, mua xe
              và kết bạn với cả phố trong một Hà Nội 3D.
            </p>
            <PlayLink />
            <small>Miễn phí. Chơi trên trình duyệt máy tính hoặc điện thoại, không cần cài.</small>
          </div>
        </section>

        <section id="kham-pha" className={home.story} aria-labelledby="story-title">
          <div>
            <h2 id="story-title" className={display.className}>
              Ông Hai giấu gì dưới gốc khế?
            </h2>
            <p>
              Ông Hai có một cuốn sổ tay. Mấy trang cuối ông xé ra, gửi mỗi người bạn già giữ một trang. Ai cũng
              quý ông, nhưng họ chỉ đưa khi thấy bạn thật lòng với cái phố này.
            </p>
            <p>
              Đi tìm các trang sổ qua {STORY_QUESTS.length} chương truyện và {SIDE_QUESTS.length} câu chuyện của
              hàng xóm.
            </p>
          </div>
          <Shot name="cot-truyen" alt="Trò chuyện với hàng xóm trong cốt truyện" sizes="(max-width: 800px) 100vw, 45vw" />
          <blockquote>
            <p>“Gom đủ thì cháu sẽ hiểu vì sao ông để lại mảnh vườn này cho cháu.”</p>
            <footer>Thư ông Hai</footer>
          </blockquote>
        </section>

        <section id="gio-6" className={`${home.part} ${home.morning}`} aria-labelledby="garden-title">
          <Intro id="garden-title" hour="6 giờ sáng." title="Ra vườn">
            Cuốc đất, gieo hạt, tưới cây rồi chờ chín. Trứng, sữa và rau trong vườn đem vào bếp nấu, bán cho
            thương lái hoặc giao theo đơn của hàng xóm.
          </Intro>
          <GardenTry />
          <div className={home.duo}>
            <Place place="Xóm Vườn" name="vuon-tren-cao" alt="Khu vườn với luống cây, chuồng trại và nhà nhìn từ trên cao" sizes="(max-width: 800px) 100vw, 62vw" />
            <Place place="Chuồng trại" name="chuong-trai" alt="Vật nuôi trong chuồng ở vườn" sizes="(max-width: 800px) 100vw, 36vw" />
          </div>
          <h3>{count(CONFIG.cooking.recipes)} món để nấu trong bếp nhà mình</h3>
          <ul className={home.goods}>
            {Object.entries(CONFIG.cooking.recipes).map(([code, dish]) => (
              <li key={code}>
                <ItemIcon code={code} size={52} />
                {dish.name}
              </li>
            ))}
          </ul>
          <div className={home.nest}>
            <h2 className={display.className}>Dựng nhà, bày sân theo ý bạn</h2>
            <p>
              Đổi nhà tranh thành nhà hai tầng, thả tượng trâu, đài phun, xích đu xuống sân rồi bật trời tối xem đèn
              lên. Đây là cảnh thật trong game.
            </p>
          </div>
          <YardTry />
          <div className={home.duo}>
            <Place className={home.statues} place="Sân nhà" name="bay-san" alt="Sân bày tượng gốm, đài phun nước và cây cảnh bên ao" sizes="(max-width: 800px) 100vw, 62vw" />
            <Place place="Trong nhà" name="trong-nha" alt="Phòng trong nhà đã bày nội thất" sizes="(max-width: 800px) 100vw, 36vw" />
          </div>
        </section>

        <section id="gio-7" className={`${home.part} ${home.pocket}`} aria-labelledby="phone-title">
          <Intro id="phone-title" hour="7 giờ." title="Mở điện thoại xem hôm nay làm gì">
            Nhân vật của bạn có một chiếc điện thoại thật sự dùng được: xem bản đồ, nhận đơn, gọi xe, nhắn tin, đọc
            thư và ngó vườn khi đang ở ngoài phố.
          </Intro>
          <PhoneTry />
          <div className={home.quests}>
            <img src="/images/landing/ui-nhiem-vu.webp" alt="Bảng nhiệm vụ hằng ngày trong game" loading="lazy" decoding="async" />
            <dl>
              <div>
                <dt>{DAILY_QUESTS_PER_DAY} việc mỗi ngày</dt>
                <dd>Gieo hạt, giúp vườn bạn, ghé phố, câu cá. Làm đủ thì có thêm một phần thưởng.</dd>
              </div>
              <div>
                <dt>{WEEKLY_QUESTS.length} việc lớn mỗi tuần</dt>
                <dd>Thu hoạch, nấu ăn, bán chợ. Làm dần cả tuần cũng kịp.</dd>
              </div>
              <div>
                <dt>Chuyện ngoài phố</dt>
                <dd>Mỗi việc ghi rõ ở đâu, bấm một cái là có đường chỉ tới.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section id="gio-9" className={`${home.part} ${home.noon}`} aria-labelledby="jobs-title">
          <Intro id="jobs-title" hour="9 giờ." title="Đi làm kiếm Xu">
            Mỗi nghề có quầy riêng và cách làm riêng. Làm khéo thì được nhiều sao, khách vui, lên hạng nghề.
          </Intro>
          <ul className={home.jobs}>
            {JOBS.map(([shot, name, text]) => (
              <li key={shot}>
                {shot === "shipper" ? (
                  <Shot name={shot} alt={`Đang làm nghề ${name}`} sizes="(max-width: 560px) 100vw, (max-width: 1100px) 50vw, 24vw" />
                ) : (
                  <LiveShot name={shot} alt={`Đang làm nghề ${name}`} />
                )}
                <h3>{name}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="gio-14" className={`${home.part} ${home.exam}`} aria-labelledby="exam-title">
          <Intro id="exam-title" hour="2 giờ chiều." title="Thi bằng lái">
            Muốn chạy xe máy, ô tô thì phải có bằng. Học biển báo, thi lý thuyết, rồi ra sân sát hạch đi từng bài sa
            hình. Chưa tự tin thì cứ tập trước, trượt thì thi lại.
          </Intro>
          <SignQuiz />
          <div className={home.exams}>
            {EXAMS.map(([license, shot, title, alt]) => (
              <article key={license}>
                <Shot name={shot} alt={alt} sizes="(max-width: 800px) 100vw, 46vw" />
                <h3>{title}</h3>
                <ol>
                  {DRIVING_DRILLS[license].stages?.map(({ kind, at }) => <li key={at}>{DRIVING_STAGE_NAMES[kind]}</li>)}
                </ol>
              </article>
            ))}
          </div>
        </section>

        <section id="gio-15" className={`${home.part} ${home.tailor}`} aria-labelledby="tailor-title">
          <Intro id="tailor-title" hour="3 giờ chiều." title="Vào Tiệm May thử đồ">
            Áo dài, vest, đầm dạ hội, nón lá, cánh bướm: phối từng món theo ý mình. Bạn thử luôn ở đây cũng được.
          </Intro>
          <ClothesTry />
        </section>

        <section id="gio-17" className={`${home.part} ${home.dusk}`} aria-labelledby="street-title">
          <Place className={home.wide} place="Hồ Gươm" name="ho-guom" alt="Hồ Gươm buổi chiều trong game" />
          <Intro id="street-title" hour="5 giờ chiều." title="Dạo phố Hồ Gươm">
            Tháp Rùa, cầu Thê Húc, Nhà thờ Lớn, kem Tràng Tiền: {HANOI_DISCOVERIES.length} địa danh thật của Hà Nội
            chờ bạn ghé và ghi vào sổ khám phá. Đi bộ, đạp xe hay chở bạn phía sau đều được.
          </Intro>
          <div className={home.duo}>
            <Place place="Đông Kinh Nghĩa Thục" name="pho-co" alt="Lái xe cổ mui trần qua quảng trường Đông Kinh Nghĩa Thục" sizes="(max-width: 800px) 100vw, 62vw" />
            <Place place="Showroom Anh Khoa" name="showroom" alt="Dàn xe trong showroom" sizes="(max-width: 800px) 100vw, 36vw" />
          </div>
          <div className={home.garage}>
            <h3>Từ xe đạp tới siêu xe: {count(VEHICLES)} chiếc để sắm</h3>
            <p>Đổ xăng, sạc pin, thay màu sơn, nâng máy và chở bạn đi cùng.</p>
          </div>
          <CarTry />
        </section>

        <section className={`${home.part} ${home.town}`} aria-labelledby="town-title">
          <h2 id="town-title" className={display.className}>
            Ngoài phố còn gì?
          </h2>
          <ul className={home.places}>
            {TOWN.map(([shot, name, text]) => (
              <li key={shot}>
                {shot === "thu-y" ? <LiveShot name={shot} alt={name} /> : <Shot name={shot} alt={name} sizes="(max-width: 800px) 100vw, 50vw" />}
                <div>
                  <h3>{name}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="gio-20" className={`${home.part} ${home.night}`} aria-labelledby="friends-title">
          <Place className={home.wide} place="Phố đêm" name="pho-dem" alt="Phố ban đêm lên đèn" />
          <Intro id="friends-title" hour="8 giờ tối." title="Phố lên đèn, bạn bè tụ tập">
            Rủ bạn làm một ván ở bàn đá Công Viên hoặc trong Cung Giải Trí. Bật mic nói chuyện, thả biểu cảm, chở
            nhau đi một vòng hồ.
          </Intro>
          <ul className={home.games}>
            {Object.entries(CONFIG.minigame.games).map(([code, game]) => (
              <li key={code}>
                <img src={`/minigames/icons/${code}.webp`} alt="" width={72} height={72} loading="lazy" decoding="async" />
                {game.name}
              </li>
            ))}
          </ul>
          <div className={home.trio}>
            <article>
              <Shot name="ban-co" alt="Một ván đang chơi trong game" sizes="(max-width: 800px) 100vw, 32vw" />
              <h3>Chơi với người thật</h3>
              <p>Lập phòng, mời bạn hoặc ghép với người đang có mặt trong phố.</p>
            </article>
            <article>
              <Shot name="cau-ca" alt="Nhân vật câu cá ở Bến Sen" sizes="(max-width: 800px) 100vw, 32vw" />
              <h3>Câu cá Bến Sen</h3>
              <p>
                {FISHING_SPECIES.length} loài, từ rô đồng tới tra khổng lồ. Con koi gấm thì cả đời ông Hai chưa bắt
                được.
              </p>
            </article>
            <article>
              <Shot name="hang-xom" alt="Nhân vật bên hàng xóm" sizes="(max-width: 800px) 100vw, 32vw" />
              <h3>Hàng xóm và thú cưng</h3>
              <p>
                Tưới hộ vườn nhau, hoặc hái trộm quả khế rồi chạy. Nuôi một trong {count(PET_SPECIES)} loại thú
                cưng cho vui cửa vui nhà.
              </p>
            </article>
          </div>
        </section>

        <section className={`${home.part} ${home.path}`} aria-labelledby="path-title">
          <h2 id="path-title" className={display.className}>
            Từ luống lúa đầu tiên
          </h2>
          <ol className={home.steps}>
            {MILESTONES.map(([level, text]) => (
              <li key={text}>
                <strong>Cấp {level}</strong>
                {text}
              </li>
            ))}
          </ol>
          <h3>Và còn nhiều thứ để vọc</h3>
          <ul className={home.more}>
            {MORE.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>

        <section className={`${home.part} ${home.ask}`} aria-labelledby="ask-title">
          <div>
            <h2 id="ask-title" className={display.className}>
              Trước khi vào vườn
            </h2>
            <dl>
              {QUESTIONS.map(([question, answer]) => (
                <div key={question}>
                  <dt>{question}</dt>
                  <dd>{answer}</dd>
                </div>
              ))}
            </dl>
          </div>
          <nav aria-label="Đọc thêm">
            {READ_MORE.map(([href, shot, name, text]) => (
              <Link key={href} href={href} prefetch={false}>
                <Shot name={shot} alt="" sizes="(max-width: 800px) 100vw, 40vw" />
                <strong>{name}</strong>
                <span>{text}</span>
              </Link>
            ))}
          </nav>
        </section>

        <section className={home.last} aria-labelledby="last-title">
          <h2 id="last-title" className={display.className}>
            Vườn đang chờ người gieo
          </h2>
          <PlayLink />
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
