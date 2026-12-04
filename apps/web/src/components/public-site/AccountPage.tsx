"use client";

import {
  ApiRoutes,
  GUILD_ROLE,
  SUPPORT_ROUTES,
  type AccountOverview,
  type SupportTicketView,
} from "@avoria/contracts";
import {
  MAX_LEVEL_CAP,
  PET_SPECIES,
  VEHICLES,
  isPetSpecies,
} from "@avoria/game-config";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiError,
  api,
  hasSession,
  logout,
  refreshSession,
} from "../../lib/api";
import { ChangePasswordForm } from "../ChangePasswordForm";
import { SUPPORT_STATUS_LABELS } from "../support/constants";
import { PublicFooter } from "./PublicFooter";
import { PublicHeader } from "./PublicHeader";
import { characterPortrait } from "./character-portrait";
import publicStyles from "./public-site.module.css";
import styles from "./account-page.module.css";

const ACCOUNT_PATH = `${ApiRoutes.ACCOUNT.BASE}/${ApiRoutes.ACCOUNT.OVERVIEW}`;
const LOGIN_PATH = "/login?next=%2Ftai-khoan";
const NUMBER = new Intl.NumberFormat("vi-VN");
const DATE = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});
const BARN_NAMES = {
  CHICKEN: "Chuồng gà",
  COW: "Chuồng bò",
  PIG: "Chuồng lợn",
  FISH: "Ao cá",
} as const;
const ROLE_NAMES = {
  [GUILD_ROLE.LEADER]: "Chủ nhiệm",
  [GUILD_ROLE.OFFICER]: "Phó chủ nhiệm",
  [GUILD_ROLE.MEMBER]: "Xã viên",
} as const;

export function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountOverview | null>(null);
  const [tickets, setTickets] = useState<SupportTicketView[] | string | null>(
    null,
  );
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        if (!hasSession() && !(await refreshSession())) {
          if (active) router.replace(LOGIN_PATH);
          return;
        }
        if (!active) return;
        void api<SupportTicketView[]>(SUPPORT_ROUTES.BASE).then(
          (items) => {
            if (active) setTickets(items);
          },
          (error: unknown) => {
            if (active)
              setTickets(
                error instanceof ApiError
                  ? error.message
                  : "Không tải được phiếu hỗ trợ.",
              );
          },
        );
        const player = await api<AccountOverview>(ACCOUNT_PATH);
        if (active) setAccount(player);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          router.replace(LOGIN_PATH);
        } else {
          setError(
            error instanceof ApiError
              ? error.message
              : "Không tải được thông tin tài khoản.",
          );
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [loadAttempt, router]);

  function reload() {
    setError("");
    setTickets(null);
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function signOut() {
    setLoggingOut(true);
    setLogoutError("");
    if (await logout()) {
      setAccount(null);
      router.replace("/");
    } else {
      setLogoutError("Chưa đăng xuất được. Hãy thử lại.");
      setLoggingOut(false);
    }
  }

  return (
    <div className={publicStyles.site}>
      <PublicHeader account={account} />
      <main className={styles.main}>
        <div className={styles.heading}>
          <h1>Tài khoản</h1>
          {account && (
            <Link className={publicStyles.button} href="/play" prefetch={false}>
              Vào game <span aria-hidden="true">↗</span>
            </Link>
          )}
        </div>
        {error ? (
          <section className={styles.card} aria-label="Lỗi tải tài khoản">
            <p role="alert" className={styles.error}>
              {error}
            </p>
            <button type="button" className={styles.secondary} onClick={reload}>
              Thử lại
            </button>
          </section>
        ) : !account ? (
          <p role="status" className={styles.card}>
            {loggingOut ? "Đang đăng xuất…" : "Đang tải tài khoản…"}
          </p>
        ) : (
          <>
            <CharacterCard account={account} />
            <div className={styles.grid}>
              <AssetsCard account={account} />
              <div className={styles.stack}>
                <section className={styles.card}>
                  <h2>Xã hội</h2>
                  <dl className={styles.facts}>
                    <div>
                      <dt>Hội</dt>
                      <dd>
                        {account.guild ? (
                          <>
                            {account.guild.name}
                            <small>{ROLE_NAMES[account.guild.role]}</small>
                          </>
                        ) : (
                          "Chưa tham gia"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Bạn đời</dt>
                      <dd>{account.spouse ?? "Chưa có"}</dd>
                    </div>
                    <div>
                      <dt>Bạn bè</dt>
                      <dd>{NUMBER.format(account.friends)}</dd>
                    </div>
                  </dl>
                </section>
                <section className={styles.card}>
                  <h2>Bảo mật tài khoản</h2>
                  <dl className={styles.facts}>
                    <div>
                      <dt>Email</dt>
                      <dd>{account.maskedEmail}</dd>
                    </div>
                  </dl>
                  <ChangePasswordForm
                    className={styles.passwordForm}
                    buttonClassName={styles.primary}
                    errorClassName={styles.error}
                    onPasswordChanged={() => setPasswordChanged(true)}
                  />
                  {passwordChanged && (
                    <p role="status" className={styles.success}>
                      Đã đổi mật khẩu, các thiết bị khác đã được đăng xuất.
                    </p>
                  )}
                  {logoutError && (
                    <p role="alert" className={styles.error}>
                      {logoutError}
                    </p>
                  )}
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={loggingOut}
                    onClick={signOut}
                  >
                    {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
                  </button>
                </section>
              </div>
            </div>
            <section className={styles.card}>
              <h2>Phiếu hỗ trợ của bạn</h2>
              {tickets === null ? (
                <p role="status">Đang tải phiếu hỗ trợ…</p>
              ) : typeof tickets === "string" ? (
                <>
                  <p role="alert" className={styles.error}>
                    {tickets}
                  </p>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={reload}
                  >
                    Thử lại
                  </button>
                </>
              ) : tickets.length === 0 ? (
                <p>Chưa có phiếu hỗ trợ.</p>
              ) : (
                <ul className={styles.tickets}>
                  {tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <details>
                        <summary>
                          <strong>{ticket.title}</strong>
                          <span className={styles.badge}>
                            {SUPPORT_STATUS_LABELS[ticket.status]}
                          </span>
                          <time dateTime={ticket.createdAt}>
                            {DATE.format(new Date(ticket.createdAt))}
                          </time>
                        </summary>
                        <p>{ticket.body}</p>
                        {ticket.adminReply && (
                          <p>
                            <strong>Phản hồi từ hỗ trợ</strong>
                            <br />
                            {ticket.adminReply}
                          </p>
                        )}
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}

interface AccountCardProps {
  account: AccountOverview;
}

function CharacterCard({ account }: AccountCardProps) {
  const { currentXp, xpToNextLevel, level } = account;
  const xp = NUMBER.format(BigInt(currentXp));
  const maxed = level >= MAX_LEVEL_CAP;
  return (
    <section
      className={`${styles.card} ${styles.character}`}
      aria-label="Hồ sơ nhân vật"
    >
      <img
        className={styles.portrait}
        src={characterPortrait(account.preset)}
        alt=""
        width={185}
        height={185}
      />
      <div>
        <h2>{account.displayName}</h2>
        <p className={styles.characterId}>
          ID <span>{account.username}</span>
        </p>
        {account.activeTitleName && (
          <p className={styles.title}>{account.activeTitleName}</p>
        )}
        <div className={styles.xp}>
          <strong>Cấp {NUMBER.format(level)}</strong>
          {maxed ? (
            <span>Cấp tối đa · {xp} EXP</span>
          ) : (
            <>
              <span>
                {xp} / {NUMBER.format(xpToNextLevel)} EXP
              </span>
              <progress
                aria-label="Kinh nghiệm lên cấp"
                aria-valuetext={`${xp} trên ${NUMBER.format(xpToNextLevel)} EXP`}
                value={Math.min(Number(currentXp), xpToNextLevel)}
                max={xpToNextLevel}
              />
            </>
          )}
        </div>
      </div>
      <dl className={`${styles.facts} ${styles.stats}`}>
        <div>
          <dt>Năng lượng</dt>
          <dd>
            {NUMBER.format(account.energy)} / {NUMBER.format(account.maxEnergy)}
          </dd>
        </div>
        <div>
          <dt>Xu</dt>
          <dd>
            {account.gold === null ? "—" : NUMBER.format(BigInt(account.gold))}
          </dd>
        </div>
        <div>
          <dt>KC</dt>
          <dd>{account.gems === null ? "—" : NUMBER.format(account.gems)}</dd>
        </div>
        <div>
          <dt>Cấp nhà</dt>
          <dd>{account.houseLevel ?? "—"}</dd>
        </div>
        <div>
          <dt>Ô ruộng</dt>
          <dd>{NUMBER.format(account.plots)}</dd>
        </div>
      </dl>
    </section>
  );
}

function AssetsCard({ account }: AccountCardProps) {
  return (
    <section className={styles.card}>
      <h2>Tài sản</h2>
      <h3>Phương tiện</h3>
      {account.vehicles.length ? (
        <ul className={styles.assets}>
          {account.vehicles.map(({ kind, name, fuelType, fuelPercent }) => (
            <li key={kind}>
              {Object.hasOwn(VEHICLES, kind) && (
                <img
                  src={`/images/vehicles/${kind}.webp`}
                  alt=""
                  width={80}
                  height={56}
                  loading="lazy"
                />
              )}
              <div>
                <strong>{name}</strong>
                {fuelPercent !== null && (
                  <small>
                    {fuelType === "electric" ? "Pin" : "Xăng"} · {fuelPercent}%
                  </small>
                )}
              </div>
              {kind === account.activeVehicle && (
                <span className={styles.badge}>Đang chọn</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Chưa sở hữu phương tiện.</p>
      )}
      <h3>Thú cưng</h3>
      {account.pets.length ? (
        <ul className={styles.assets}>
          {account.pets.map((pet) => (
            <li key={pet.id}>
              {isPetSpecies(pet.species) && (
                <img
                  src={`/icons/pets/${pet.species}.webp`}
                  alt=""
                  width={48}
                  height={48}
                  loading="lazy"
                />
              )}
              <div>
                <strong>{pet.name}</strong>
                {isPetSpecies(pet.species) && (
                  <small>{PET_SPECIES[pet.species].name}</small>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>Chưa có thú cưng.</p>
      )}
      <h3>Vật nuôi</h3>
      {account.barns.length ? (
        <dl className={styles.facts}>
          {account.barns.map(({ type, count }) => (
            <div key={type}>
              <dt>{BARN_NAMES[type]}</dt>
              <dd>{NUMBER.format(count)} con</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>Chưa có chuồng hoặc ao nuôi.</p>
      )}
    </section>
  );
}
