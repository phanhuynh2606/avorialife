"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ComponentType } from "react";

export const GameCanvas = dynamic(
  () => import("@avoria/game-client").then((m) => m.GameCanvas),
  { ssr: false },
);

export const InventoryPanel: ComponentType<
  ComponentProps<typeof import("../InventoryPanel").InventoryPanel>
> = dynamic(() => import("../InventoryPanel").then((m) => m.InventoryPanel), {
  ssr: false,
});

export const NpcShopPanel: ComponentType<
  ComponentProps<typeof import("../NpcShopPanel").NpcShopPanel>
> = dynamic(() => import("../NpcShopPanel").then((m) => m.NpcShopPanel), {
  ssr: false,
});

export const GiftPanel: ComponentType<
  ComponentProps<typeof import("../GiftPanel").GiftPanel>
> = dynamic(() => import("../GiftPanel").then((m) => m.GiftPanel), {
  ssr: false,
});

export const QuestPanel: ComponentType<
  ComponentProps<typeof import("../QuestPanel").QuestPanel>
> = dynamic(() => import("../QuestPanel").then((m) => m.QuestPanel), {
  ssr: false,
});

export const FriendsPanel: ComponentType<
  ComponentProps<typeof import("../FriendsPanel").FriendsPanel>
> = dynamic(() => import("../FriendsPanel").then((m) => m.FriendsPanel), {
  ssr: false,
});

export const OrdersPanel: ComponentType<
  ComponentProps<typeof import("../OrdersPanel").OrdersPanel>
> = dynamic(() => import("../OrdersPanel").then((m) => m.OrdersPanel), {
  ssr: false,
});

export const ShipperPanel: ComponentType<
  ComponentProps<typeof import("../ShipperPanel").ShipperPanel>
> = dynamic(() => import("../ShipperPanel").then((m) => m.ShipperPanel), {
  ssr: false,
});

export const BarnPanel: ComponentType<
  ComponentProps<typeof import("../BarnPanel").BarnPanel>
> = dynamic(() => import("../BarnPanel").then((m) => m.BarnPanel), {
  ssr: false,
});

export const KitchenPanel: ComponentType<
  ComponentProps<typeof import("../KitchenPanel").KitchenPanel>
> = dynamic(() => import("../KitchenPanel").then((m) => m.KitchenPanel), {
  ssr: false,
});

export const MarketPanel: ComponentType<
  ComponentProps<typeof import("../MarketPanel").MarketPanel>
> = dynamic(() => import("../MarketPanel").then((m) => m.MarketPanel), {
  ssr: false,
});

export const MailPanel: ComponentType<
  ComponentProps<typeof import("../MailPanel").MailPanel>
> = dynamic(() => import("../MailPanel").then((m) => m.MailPanel), {
  ssr: false,
});

export const MinigamePanel: ComponentType<
  ComponentProps<typeof import("../minigame/MinigamePanel").MinigamePanel>
> = dynamic(
  () => import("../minigame/MinigamePanel").then((m) => m.MinigamePanel),
  { ssr: false },
);

export const CityPoiSheet: ComponentType<
  ComponentProps<typeof import("./CityPoiSheet").CityPoiSheet>
> = dynamic(() => import("./CityPoiSheet").then((m) => m.CityPoiSheet), {
  ssr: false,
});

export const GaragePanel: ComponentType<
  ComponentProps<typeof import("../GaragePanel").GaragePanel>
> = dynamic(() => import("../GaragePanel").then((m) => m.GaragePanel), {
  ssr: false,
});

export const VetPanel: ComponentType<
  ComponentProps<typeof import("../VetPanel").VetPanel>
> = dynamic(() => import("../VetPanel").then((m) => m.VetPanel), {
  ssr: false,
});

export const PlayPhone: ComponentType<
  ComponentProps<typeof import("./PlayPhone").PlayPhone>
> = dynamic(() => import("./PlayPhone").then((m) => m.PlayPhone), {
  ssr: false,
});

export const PlotPanel: ComponentType<
  ComponentProps<typeof import("../PlotPanel").PlotPanel>
> = dynamic(() => import("../PlotPanel").then((m) => m.PlotPanel), {
  ssr: false,
});

export function prewarmPlotPanel() {
  void import("../PlotPanel").catch(() => undefined);
}

export const TreePanel: ComponentType<
  ComponentProps<typeof import("../PlotPanel").TreePanel>
> = dynamic(() => import("../PlotPanel").then((m) => m.TreePanel), {
  ssr: false,
});

export const HomeSheet: ComponentType<
  ComponentProps<typeof import("./HomeSheet").HomeSheet>
> = dynamic(() => import("./HomeSheet").then((m) => m.HomeSheet), {
  ssr: false,
});

export const ExpandPlotSheet: ComponentType<
  ComponentProps<typeof import("./ExpandPlotSheet").ExpandPlotSheet>
> = dynamic(() => import("./ExpandPlotSheet").then((m) => m.ExpandPlotSheet), {
  ssr: false,
});

export const ChatReportSheet: ComponentType<
  ComponentProps<typeof import("./ChatReportSheet").ChatReportSheet>
> = dynamic(() => import("./ChatReportSheet").then((m) => m.ChatReportSheet), {
  ssr: false,
});
export const PlayerCardSheet: ComponentType<
  ComponentProps<typeof import("./PlayerCardSheet").PlayerCardSheet>
> = dynamic(() => import("./PlayerCardSheet").then((m) => m.PlayerCardSheet), {
  ssr: false,
});
