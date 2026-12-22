"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  GUILD_ACTION,
  GUILD_PERIOD,
  GUILD_ROLE,
  GuildRoutes,
  type GuildAction,
  type GuildDirectoryEntry,
  type GuildLeaderboard,
  type GuildStatus,
} from "@avoria/contracts";
import { GUILD_BADGE, GUILD_BADGE_NAMES } from "@avoria/game-config";
import { api } from "../lib/api";
import { usePanelAction } from "../hooks/use-panel-action";
import { useProgressiveList } from "../hooks/use-progressive-list";
import { AlertDialog, GamePanel } from "./ui";
import { Icon } from "./icons";
import styles from "./GuildPanel.module.css";
import { GameSelect } from "./GameSelect";
import { KioskPanel } from "./KioskPanel";

interface GuildPanelProps {
  playerId?: string;
  level: number;
  embedded?: boolean;
  onClose: () => void;
  onChanged: () => void;
}

const BASE = GuildRoutes.BASE;
const TABS = [
  { id: "overview", label: "Tổng quan & Quỹ" },
  { id: "members", label: "Thành viên & Duyệt đơn" },
  { id: "farm", label: "Nông trại HTX" },
  { id: "kiosk", label: "Ki-ốt" },
  { id: "leaderboard", label: "BXH Top Phú Nông" },
];
const DIRECTORY_TABS = [
  { id: "overview", label: "Tìm hoặc tạo HTX" },
  { id: "leaderboard", label: "BXH Top Phú Nông" },
];
const ROLES = {
  [GUILD_ROLE.LEADER]: "Chủ nhiệm",
  [GUILD_ROLE.OFFICER]: "Phó chủ nhiệm",
  [GUILD_ROLE.MEMBER]: "Xã viên",
};
const integer = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "short",
});
const fmt = (value: string | number) =>
  typeof value === "string"
    ? integer.format(BigInt(value))
    : integer.format(value);

function Badge({ badge }: { badge: string | null }) {
  const key = Object.values(GUILD_BADGE).find((value) => value === badge);
  if (!key) return null;
  return (
    <Image
      src={`/icons/guild/${key}.webp`}
      width={32}
      height={32}
      unoptimized
      alt={GUILD_BADGE_NAMES[key]}
      title={GUILD_BADGE_NAMES[key]}
    />
  );
}

export function GuildPanel({
  playerId,
  level,
  embedded = false,
  onClose,
  onChanged,
}: GuildPanelProps) {
  const [status, setStatus] = useState<GuildStatus>();
  const [directory, setDirectory] = useState<GuildDirectoryEntry[]>([]);
  const [board, setBoard] = useState<GuildLeaderboard>();
  const [tab, setTab] = useState("overview");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<"weekly" | "monthly">(
    GUILD_PERIOD.WEEKLY,
  );
  const [periodKey, setPeriodKey] = useState("");
  const [periodDraft, setPeriodDraft] = useState("");
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [donation, setDonation] = useState("");
  const [seed, setSeed] = useState("");
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    actionLabel: string;
    destructive?: boolean;
    action: GuildAction;
  } | null>(null);
  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    try {
      const next = await api<GuildStatus>(BASE);
      const [entries, standings] = await Promise.all([
        !next.guild && tab === "overview"
          ? api<GuildDirectoryEntry[]>(
              `${BASE}/directory?search=${encodeURIComponent(query)}`,
            )
          : undefined,
        tab === "leaderboard"
          ? api<GuildLeaderboard>(
              `${BASE}/${GuildRoutes.LEADERBOARD}?period=${period}&periodKey=${encodeURIComponent(periodKey)}`.replace(
                /&periodKey=$/,
                "",
              ),
            )
          : undefined,
      ]);
      if (sequence !== loadSequence.current) return;
      setStatus(next);
      setDirectory(entries ?? []);
      setBoard(standings);
      setLoadError("");
    } catch (error) {
      if (sequence === loadSequence.current)
        setLoadError(
          error instanceof Error ? error.message : "Không tải được Hợp tác xã.",
        );
      throw error;
    }
  }, [period, periodKey, query, tab]);
  const { busy, error, act } = usePanelAction(load, onChanged);
  const mutate = (action: GuildAction) =>
    void act(`${BASE}/${GuildRoutes.ACTIONS}`, action);

  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const guild = status?.guild;
  const standings = board?.standings ?? [];
  const podiumSize = standings.length >= 2 ? 3 : 0;
  const directoryLimit = useProgressiveList(directory.length, query);
  const membersLimit = useProgressiveList(tab === "members" ? guild?.members.length ?? 0 : 0, tab);
  const applicationsLimit = useProgressiveList(tab === "members" ? guild?.applications.length ?? 0 : 0, tab);
  const standingsLimit = useProgressiveList(Math.max(0, standings.length - podiumSize), `${period}:${periodKey}`);
  const manager =
    guild?.role === GUILD_ROLE.LEADER || guild?.role === GUILD_ROLE.OFFICER;
  const leader = guild?.role === GUILD_ROLE.LEADER;
  const leaveAvailableAt = status?.leaveAvailableAt;
  const waiting = !!leaveAvailableAt && Date.parse(leaveAvailableAt) > now;
  const unavailable = !status || level < status.unlockLevel || waiting;
  const currentSeed =
    guild?.crops.find((crop) => crop.code === seed) ?? guild?.crops[0];
  const slots = guild
    ? Math.max(guild.plotCount, ...guild.plots.map((plot) => plot.slot + 1))
    : 0;
  const confirmation = confirmState && (
    <AlertDialog
      title={confirmState.title}
      message={confirmState.message}
      cancel="Hủy"
      action={confirmState.actionLabel}
      destructive={confirmState.destructive}
      embedded={embedded}
      onCancel={() => setConfirmState(null)}
      onAction={() => {
        setConfirmState(null);
        mutate(confirmState.action);
      }}
    />
  );
  if (embedded && confirmation) return confirmation;

  return (
    <GamePanel
      title="Hợp tác xã"
      icon={<Icon.guild />}
      onClose={onClose}
      embedded={embedded}
      tab={tab}
      onTab={(id) => {
        if (id === tab) return;
        setBoard(undefined);
        setTab(id);
      }}
      tabs={guild ? TABS : DIRECTORY_TABS}
    >
      <div className={styles.content}>
        {loadError && (
          <div className="gpn-err" role="alert">
            {loadError}{" "}
            <button
              className="gpn-btn sm"
              onClick={() => void load().catch(() => undefined)}
            >
              Thử lại
            </button>
          </div>
        )}
        {error && (
          <div className="gpn-err" role="alert">
            {error}
          </div>
        )}
        {!status && !loadError && (
          <p className="gpn-empty">Đang tải Hợp tác xã…</p>
        )}

        {status && !guild && tab === "overview" && (
          <div className="gpn-qlist">
            {level < status.unlockLevel && (
              <p className="gpn-hint">
                Mở Hợp tác xã ở cấp {status.unlockLevel}.
              </p>
            )}
            {waiting && (
              <p className="gpn-hint">
                Có thể vào hoặc lập HTX mới từ{" "}
                {date.format(new Date(leaveAvailableAt))}.
              </p>
            )}
            <form
              className="gpn-gc-form"
              onSubmit={(event) => {
                event.preventDefault();
                const nextQuery = search.trim();
                if (nextQuery === query) void load().catch(() => undefined);
                else setQuery(nextQuery);
              }}
            >
              <input
                aria-label="Tìm theo tên hoặc tag HTX"
                placeholder="Tên hoặc tag HTX"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                maxLength={24}
              />
              <button className="gpn-btn sm">Tìm HTX</button>
            </form>
            {directory.length === 0 && (
              <p className="gpn-empty">Không tìm thấy HTX.</p>
            )}
            {directory.slice(0, directoryLimit).map((row) => (
              <div className="gpn-fcard" key={row.id}>
                <Badge badge={row.badge} />
                <div className="gpn-finfo">
                  <strong>
                    [{row.tag}] {row.name}
                  </strong>
                  <small>
                    Cấp {row.level} · {row.memberCount}/{row.memberLimit} xã
                    viên
                  </small>
                </div>
                <button
                  className="gpn-btn sm"
                  disabled={
                    busy ||
                    unavailable ||
                    row.applied ||
                    row.memberCount >= row.memberLimit
                  }
                  onClick={() =>
                    mutate({ kind: GUILD_ACTION.APPLY, guildId: row.id })
                  }
                >
                  {row.applied ? "Đã gửi đơn" : "Xin gia nhập"}
                </button>
              </div>
            ))}
            <form
              className="gpn-gc-form"
              onSubmit={(event) => {
                event.preventDefault();
                mutate({ kind: GUILD_ACTION.CREATE, name: name.trim(), tag });
              }}
            >
              <input
                aria-label="Tên HTX mới"
                placeholder="Tên HTX"
                minLength={3}
                maxLength={24}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <input
                aria-label="Tag HTX mới"
                placeholder="Tag viết hoa"
                minLength={2}
                maxLength={5}
                pattern="[A-Z0-9]{2,5}"
                required
                value={tag}
                onChange={(e) => setTag(e.target.value.toUpperCase())}
              />
              <button className="gpn-btn sm" disabled={busy || unavailable}>
                Lập HTX · {fmt(status.createCostXu)} Xu
              </button>
            </form>
            <GuildHonors honors={status.honors} />
          </div>
        )}

        {guild && tab === "kiosk" && (
          <KioskPanel manager={manager} fund={guild.fundXu} embedded={embedded} onChanged={() => { onChanged(); void load().catch(() => undefined); }} />
        )}
        {guild && tab === "overview" && (
          <div className="gpn-qlist">
            <div className="gpn-fcard">
              <Badge badge={guild.badge} />
              <div className="gpn-finfo">
                <strong>
                  [{guild.tag}] {guild.name}
                </strong>
                <small>
                  {guild.titleName ?? ROLES[guild.role]} · Cấp {guild.level} ·{" "}
                  {guild.members.length}/{guild.memberLimit} xã viên
                </small>
              </div>
            </div>
            <div className="gpn-fcard">
              <div className="gpn-finfo">
                <strong>Quỹ HTX · {fmt(guild.fundXu)} Xu</strong>
                <small>
                  {guild.plotCount} ô đất · Giảm{" "}
                  {percent.format(guild.marketDiscountBps / 10_000)} phí Chợ
                  Trời · +{percent.format(guild.farmXpBonusBps / 10_000)} XP thu
                  hoạch
                </small>
              </div>
            </div>
            <p className="gpn-hint">
              Đã góp hôm nay {fmt(guild.donatedTodayXu)}/
              {fmt(guild.donationLimitXu)} Xu.
            </p>
            <form
              className="gpn-gc-form"
              onSubmit={(e) => {
                e.preventDefault();
                mutate({ kind: GUILD_ACTION.DONATE, xu: Number(donation) });
              }}
            >
              <input
                aria-label="Số Xu góp quỹ"
                placeholder="Số Xu góp quỹ"
                type="number"
                required
                min={1}
                max={guild.donationLimitXu - guild.donatedTodayXu}
                value={donation}
                onChange={(e) => setDonation(e.target.value)}
              />
              <button
                className="gpn-btn sm"
                disabled={busy || guild.donatedTodayXu >= guild.donationLimitXu}
              >
                Góp quỹ
              </button>
            </form>
            {leader && guild.upgradeCostXu !== null && (
              <button
                className="gpn-btn sm"
                disabled={
                  busy || BigInt(guild.fundXu) < BigInt(guild.upgradeCostXu)
                }
                onClick={() => mutate({ kind: GUILD_ACTION.UPGRADE })}
              >
                Lên cấp {guild.level + 1} · {fmt(guild.upgradeCostXu)} Xu quỹ
              </button>
            )}
            {(!leader || guild.members.length === 1) && (
              <button
                className="gpn-btn sm alt"
                disabled={busy}
                onClick={() =>
                  setConfirmState({
                    title: "Rời Hợp tác xã?",
                    message: "Rời Hợp tác xã hiện tại?",
                    actionLabel: "Rời HTX",
                    destructive: true,
                    action: { kind: GUILD_ACTION.LEAVE },
                  })
                }
              >
                Rời HTX
              </button>
            )}
            <GuildHonors honors={status?.honors ?? []} />
          </div>
        )}

        {guild && tab === "members" && (
          <div className="gpn-qlist">
            <p className="gpn-hint">
              Thành viên · {guild.members.length}/{guild.memberLimit}
            </p>
            {guild.members.slice(0, membersLimit).map((row) => (
              <div className="gpn-fcard" key={row.playerId}>
                <div className="gpn-finfo">
                  <strong>{row.name}</strong>
                  <small>
                    {ROLES[row.role]} · {fmt(row.points)} điểm đóng góp
                  </small>
                </div>
                {leader &&
                  row.playerId !== playerId &&
                  row.role !== GUILD_ROLE.LEADER && (
                    <>
                      <button
                        className="gpn-btn sm alt"
                        disabled={busy}
                        onClick={() =>
                          mutate({
                            kind: GUILD_ACTION.ROLE,
                            playerId: row.playerId,
                            role:
                              row.role === GUILD_ROLE.OFFICER
                                ? GUILD_ROLE.MEMBER
                                : GUILD_ROLE.OFFICER,
                          })
                        }
                      >
                        {row.role === GUILD_ROLE.OFFICER
                          ? "Về xã viên"
                          : "Lên phó"}
                      </button>
                      <button
                        className="gpn-btn sm alt"
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({
                            title: "Chuyển quyền Chủ nhiệm?",
                            message: `Chuyển quyền Chủ nhiệm cho ${row.name}?`,
                            actionLabel: "Chuyển quyền",
                            action: {
                              kind: GUILD_ACTION.ROLE,
                              playerId: row.playerId,
                              role: GUILD_ROLE.LEADER,
                            },
                          })
                        }
                      >
                        Chuyển quyền
                      </button>
                      <button
                        className="gpn-btn sm alt"
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({
                            title: "Mời rời HTX?",
                            message: `Mời ${row.name} rời HTX?`,
                            actionLabel: "Mời ra",
                            destructive: true,
                            action: {
                              kind: GUILD_ACTION.KICK,
                              playerId: row.playerId,
                            },
                          })
                        }
                      >
                        Mời ra
                      </button>
                    </>
                  )}
              </div>
            ))}
            {manager && (
              <>
                <p className="gpn-hint">
                  Đơn gia nhập · {guild.applications.length}
                </p>
                {guild.applications.slice(0, applicationsLimit).map((row) => (
                  <div className="gpn-fcard" key={row.playerId}>
                    <div className="gpn-finfo">
                      <strong>{row.name}</strong>
                    </div>
                    <button
                      className="gpn-btn sm"
                      disabled={
                        busy || guild.members.length >= guild.memberLimit
                      }
                      onClick={() =>
                        mutate({
                          kind: GUILD_ACTION.REVIEW,
                          playerId: row.playerId,
                          approve: true,
                        })
                      }
                    >
                      Duyệt
                    </button>
                    <button
                      className="gpn-btn sm alt"
                      disabled={busy}
                      onClick={() =>
                        mutate({
                          kind: GUILD_ACTION.REVIEW,
                          playerId: row.playerId,
                          approve: false,
                        })
                      }
                    >
                      Từ chối
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {guild && tab === "farm" && (
          <div className="gpn-qlist">
            <p className="gpn-hint">
              Chăm sóc hôm nay · {guild.careToday}/{guild.careLimit} lượt
            </p>
            {manager && currentSeed && (
              <div className="gpn-fcard">
                <Image
                  src={`/icons/guild/${currentSeed.code}.webp`}
                  width={40}
                  height={40}
                  unoptimized
                  alt=""
                />
                <div className="gpn-finfo">
                  <label>
                    Giống gieo{" "}
                    <GameSelect
                      label="Chọn giống thần thoại"
                      value={currentSeed.code}
                      onValueChange={setSeed}
                      options={guild.crops.map((crop) => ({ value: crop.code, label: crop.name }))}
                    />
                  </label>
                  <small>
                    {fmt(currentSeed.costXu)} Xu quỹ ·{" "}
                    {fmt(currentSeed.growthSeconds / 3_600)} giờ · Thu{" "}
                    {fmt(currentSeed.harvestXu)} Xu và {fmt(currentSeed.score)}{" "}
                    điểm Phú Nông
                  </small>
                </div>
              </div>
            )}
            {Array.from({ length: slots }, (_, slot) => {
              const plot = guild.plots.find((row) => row.slot === slot);
              const ready = plot && Date.parse(plot.readyAt) <= now;
              return (
                <div className="gpn-fcard" key={slot}>
                  {plot && (
                    <Image
                      src={`/icons/guild/${plot.cropCode}.webp`}
                      width={40}
                      height={40}
                      unoptimized
                      alt=""
                    />
                  )}
                  <div className="gpn-finfo">
                    <strong>
                      Ô {slot + 1} · {plot?.cropName ?? "Đất trống"}
                    </strong>
                    {plot && (
                      <small>
                        {ready
                          ? "Sẵn sàng thu hoạch"
                          : `Chín lúc ${date.format(new Date(plot.readyAt))}`}
                      </small>
                    )}
                  </div>
                  {plot && ready && (
                    <button
                      className="gpn-btn sm"
                      disabled={busy}
                      onClick={() =>
                        mutate({
                          kind: GUILD_ACTION.HARVEST,
                          plotId: plot.id,
                          harvestSeq: plot.harvestSeq,
                        })
                      }
                    >
                      Thu hoạch
                    </button>
                  )}
                  {plot && !ready && (
                    <button
                      className="gpn-btn sm"
                      disabled={busy || guild.careToday >= guild.careLimit}
                      onClick={() =>
                        mutate({
                          kind: GUILD_ACTION.CARE,
                          plotId: plot.id,
                          harvestSeq: plot.harvestSeq,
                        })
                      }
                    >
                      Chăm sóc
                    </button>
                  )}
                  {!plot &&
                    slot < guild.plotCount &&
                    manager &&
                    currentSeed && (
                      <button
                        className="gpn-btn sm"
                        disabled={
                          busy ||
                          BigInt(guild.fundXu) < BigInt(currentSeed.costXu)
                        }
                        onClick={() =>
                          mutate({
                            kind: GUILD_ACTION.PLANT,
                            slot,
                            cropCode: currentSeed.code,
                          })
                        }
                      >
                        Gieo
                      </button>
                    )}
                </div>
              );
            })}
          </div>
        )}

        {tab === "leaderboard" && (
          <div className="gpn-qlist">
            <div className="gpn-gc-form">
              <button
                className="gpn-btn sm"
                aria-pressed={period === GUILD_PERIOD.WEEKLY}
                onClick={() => {
                  if (period !== GUILD_PERIOD.WEEKLY) {
                    setBoard(undefined);
                    setPeriodKey("");
                    setPeriodDraft("");
                    setPeriod(GUILD_PERIOD.WEEKLY);
                  }
                }}
              >
                Tuần
              </button>
              <button
                className="gpn-btn sm"
                aria-pressed={period === GUILD_PERIOD.MONTHLY}
                onClick={() => {
                  if (period !== GUILD_PERIOD.MONTHLY) {
                    setBoard(undefined);
                    setPeriodKey("");
                    setPeriodDraft("");
                    setPeriod(GUILD_PERIOD.MONTHLY);
                  }
                }}
              >
                Tháng
              </button>
              {board && (
                <button
                  className="gpn-btn sm alt"
                  onClick={() =>
                    setPeriodKey(periodKey ? "" : board.previousKey)
                  }
                >
                  {periodKey ? "Kỳ hiện tại" : "Kỳ trước"}
                </button>
              )}
            </div>
            <form
              className="gpn-gc-form"
              onSubmit={(e) => {
                e.preventDefault();
                setPeriodKey(periodDraft);
              }}
            >
              <input
                aria-label="Mã kỳ xếp hạng"
                placeholder={
                  period === GUILD_PERIOD.WEEKLY ? "YYYY-Www" : "YYYY-MM"
                }
                maxLength={8}
                value={periodDraft}
                onChange={(e) =>
                  setPeriodDraft(e.target.value.trim().toUpperCase())
                }
              />
              <button className="gpn-btn sm alt">Xem kỳ</button>
            </form>
            {board && (
              <p className="gpn-hint">
                Kỳ {board.periodKey} ·{" "}
                {board.periodKey === board.currentKey
                  ? "Đang diễn ra"
                  : "Đã kết thúc"}
              </p>
            )}
            {board?.standings.length === 0 && (
              <p className="gpn-empty">Chưa có điểm Phú Nông.</p>
            )}
            {board && board.standings.length >= 2 && (
              <div className="gpn-podium" aria-label="Top 3 Hợp tác xã">
                {[1, 0, 2].map((idx) => {
                  const row = board.standings[idx];
                  if (!row) return <div key={idx} className="gpn-podium-empty" aria-hidden />;
                  const canClaim =
                    manager &&
                    row.guild.id === guild?.id &&
                    row.rank <= 3 &&
                    !row.claimed &&
                    board.periodKey < board.currentKey;
                  return (
                    <article key={row.guild.id} className={`gpn-podium-card r${row.rank}`}>
                      <span className="gpn-podium-rank num">#{row.rank}</span>
                      <Badge badge={row.guild.badge} />
                      <strong className="gpn-podium-name">
                        [{row.guild.tag}] {row.guild.name}
                      </strong>
                      <small className="num">{fmt(row.points)} điểm</small>
                      {row.claimed && <span className="gpn-qbadge claimed">Đã nhận</span>}
                      {canClaim && (
                        <button
                          className="gpn-btn sm"
                          disabled={busy}
                          onClick={() =>
                            mutate({
                              kind: GUILD_ACTION.CLAIM,
                              period,
                              periodKey: board.periodKey,
                            })
                          }
                        >
                          Nhận thưởng
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
            {standings.slice(podiumSize, podiumSize + standingsLimit).map((row) => (
              <div className="gpn-fcard" key={row.guild.id}>
                <Badge badge={row.guild.badge} />
                <div className="gpn-finfo">
                  <strong>
                    #{row.rank} · [{row.guild.tag}] {row.guild.name}
                  </strong>
                  <small>{fmt(row.points)} điểm Phú Nông</small>
                </div>
                {row.claimed && <span>Đã nhận</span>}
                {manager &&
                  row.guild.id === guild?.id &&
                  row.rank <= 3 &&
                  !row.claimed &&
                  board &&
                  board.periodKey < board.currentKey && (
                    <button
                      className="gpn-btn sm"
                      disabled={busy}
                      onClick={() =>
                        mutate({
                          kind: GUILD_ACTION.CLAIM,
                          period,
                          periodKey: board.periodKey,
                        })
                      }
                    >
                      Nhận thưởng
                    </button>
                  )}
              </div>
            ))}
          </div>
        )}
      </div>
      {!embedded && confirmation}
    </GamePanel>
  );
}

function GuildHonors({ honors }: { honors: GuildStatus["honors"] }) {
  if (!honors.length) return null;
  return (
    <>
      <p className="gpn-hint">Vinh danh đã nhận</p>
      {honors.map((honor) => (
        <div className="gpn-fcard" key={honor.id}>
          <Badge badge={honor.badge} />
          <div className="gpn-finfo">
            <strong>{honor.titleName ?? honor.guildName}</strong>
            <small>
              {honor.periodKey}
              {honor.titleName ? ` · ${honor.guildName}` : ""}
            </small>
          </div>
        </div>
      ))}
    </>
  );
}
