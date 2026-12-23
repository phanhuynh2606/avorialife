"use client";

import { useCallback, useRef, useState } from "react";
import { NOTIFICATION_KIND, NotificationRoutes, type NotificationFeed } from "@avoria/contracts";
import { api } from "../lib/api";
import { loadPlayBag } from "../lib/play-inventory";
import { newlyAvailableSideQuests } from "../lib/city-discovery";
import { NPC_NAME } from "../components/StoryDialog";
import type { FarmItem } from "../components/PlotPanel";
import type { RetentionData } from "../components/GiftPanel";
import { countDailyClaimable, countWeeklyClaimable, type DailyQuestResponse, type WeeklyQuestResponse } from "../components/QuestPanel";
import { countFriendInvites, countUnreadMessages, type FriendsData } from "../components/FriendsPanel";
import { countDeliverableOrders, type OrdersBoardData } from "../components/OrdersPanel";
import { countUnclaimedMail, type MailView } from "../components/MailPanel";

const NO_BADGES = { gift: 0, quest: 0, friend: 0, order: 0, mail: 0 };

/**
 * Số chấm đỏ trên HUD + nhiệm vụ ngày (tân thủ/cốt truyện/việc phụ). API nào lỗi thì giữ số cũ của mục đó.
 * `fallbackItems`: túi đồ đã có khi API túi đồ lỗi, để vẫn đếm được đơn hàng giao được.
 */
export function useBadges(fallbackItems: () => FarmItem[] | undefined, onToast: (message: string) => void) {
  const [badges, setBadges] = useState(NO_BADGES);
  const [ordersLeft, setOrdersLeft] = useState<number>();
  const [daily, setDaily] = useState<DailyQuestResponse | null>(null);
  const [notifications, setNotifications] = useState<(NotificationFeed & { stale?: true }) | null>();
  const knownNotifications = useRef<Set<string> | null>(null);
  const knownMail = useRef<Set<string> | null>(null);
  const previousSide = useRef<DailyQuestResponse["side"]>([]);
  const refreshSequence = useRef(0);
  const appliedSequence = useRef(0);
  const mailClaimSequence = useRef(0);

  const patchMailBadge = useCallback((unclaimedCount: number) => {
    // GET bắt đầu trước biên nhận có thể vẫn trả trạng thái thư cũ.
    mailClaimSequence.current = refreshSequence.current;
    setBadges((b) => ({ ...b, mail: unclaimedCount }));
  }, []);

  const refreshBadges = useCallback(async (bag = loadPlayBag()) => {
    const sequence = ++refreshSequence.current;
    const [ret, dailyRes, weekly, friendsRes, ordersRes, mailRes, invRes, feed] = await Promise.all([
      api<RetentionData>("v1/retention").catch(() => null),
      api<DailyQuestResponse>("v1/quests").catch(() => null),
      api<WeeklyQuestResponse>("v1/quests/weekly").catch(() => null),
      api<FriendsData>("v1/friends").catch(() => null),
      api<OrdersBoardData>("v1/orders").catch(() => null),
      api<MailView[]>("v1/mail").catch(() => null),
      bag.catch(() => null),
      api<NotificationFeed>(`${NotificationRoutes.BASE}/${NotificationRoutes.FEED}`).catch(() => null),
    ]);
    if (sequence < appliedSequence.current) return;
    appliedSequence.current = sequence;
    const messages: string[] = [];
    if (feed) {
      const previous = knownNotifications.current;
      if (previous) {
        messages.push(...feed.items.filter((item) => !item.readAt && !previous.has(item.id)).map((item) => item.title));
      }
      knownNotifications.current = new Set(feed.items.map((item) => item.id));
    }
    if (feed) setNotifications(feed);
    else setNotifications((previous) => previous ? { ...previous, stale: true } : null);
    const currentMail = sequence > mailClaimSequence.current ? mailRes : null;
    if (currentMail) {
      const previous = knownMail.current;
      if (previous && currentMail.some((mail) => !mail.claimed && !previous.has(mail.id))) {
        messages.push("Bạn có thư mới.");
      }
      knownMail.current = new Set(currentMail.map((mail) => mail.id));
    }
    if (dailyRes) {
      for (const q of newlyAvailableSideQuests(previousSide.current, dailyRes.side)) {
        messages.push(`${NPC_NAME[q.npc] ?? q.npc} có việc nhờ: ${q.name}`);
      }
      previousSide.current = dailyRes.side;
      setDaily(dailyRes);
    }
    if (messages.length) onToast(`✓ ${[...new Set(messages)].join(" · ")}`);
    let order: number | undefined;
    if (ordersRes) {
      setOrdersLeft(ordersRes.unlocked ? ordersRes.orders.filter((o) => !o.delivered).length : 0);
      const counts: Record<string, number> = {};
      for (const it of invRes ?? fallbackItems() ?? []) counts[it.code] = (counts[it.code] ?? 0) + it.quantity;
      order = countDeliverableOrders(ordersRes, counts);
    }
    setBadges((b) => ({
      gift: ret ? (ret.login.claimable ? 1 : 0) : b.gift,
      quest: dailyRes || weekly ? countDailyClaimable(dailyRes) + countWeeklyClaimable(weekly) : b.quest,
      friend: friendsRes ? countFriendInvites(friendsRes) + countUnreadMessages(friendsRes) : b.friend,
      order: order ?? b.order,
      mail: currentMail ? countUnclaimedMail(currentMail) : b.mail,
    }));
  }, [fallbackItems, onToast]);

  const unread = notifications?.items.filter((item) => !item.readAt) ?? [];
  return {
    badges: {
      ...badges,
      events: unread.filter((item) => item.kind === NOTIFICATION_KIND.EVENT_START).length,
      farm: unread.filter((item) => item.kind === NOTIFICATION_KIND.CROP_READY || item.kind === NOTIFICATION_KIND.DOG_HUNGRY).length,
    },
    daily, ordersLeft, notifications, refreshBadges, patchMailBadge,
  };
}
