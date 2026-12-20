// Icon giao diện dùng ảnh trong /public/icons; ký hiệu nhỏ (dấu tích, khoá, mặt trời…) là SVG tự vẽ, không dùng react-icons.
/* eslint-disable @next/next/no-img-element -- icon tĩnh nhỏ trong public/icons */

function HudImg(src: string) {
  return function HudIcon({ className }: { className?: string }) {
    return (
      <img
        src={src}
        alt=""
        className={className ? `hud-img ${className}` : "hud-img"}
        draggable={false}
      />
    );
  };
}

/** Ảnh nhỏ cỡ chữ (1,25em) chen trong chữ/nút, thay icon react-icons cũ. */
function InlineImg(src: string) {
  return function InlineIcon({
    className,
  }: {
    className?: string;
    "aria-hidden"?: boolean;
  }) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        className={className ? `li-img ${className}` : "li-img"}
        draggable={false}
      />
    );
  };
}
/** Ký hiệu SVG nét đơn, màu theo chữ (currentColor), cỡ 1em. */
function Glyph(d: string, fill = false) {
  return function GlyphIcon({
    className,
  }: {
    className?: string;
    "aria-hidden"?: boolean;
  }) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="1em"
        height="1em"
        aria-hidden
        className={className}
        fill={fill ? "currentColor" : "none"}
        stroke={fill ? "none" : "currentColor"}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={d} />
      </svg>
    );
  };
}

// Thay bộ Gi* (react-icons) bằng ảnh trong máy / SVG tự vẽ, giữ nguyên tên để các bảng không phải đổi chỗ dùng
export const GiCheckMark = Glyph("M4 12.5l5 5L20 6.5");
export const GiAlert = Glyph("M12 6.5v7M12 17.5h.01");
export const GiPadlock = Glyph("M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z");
export const GiCycle = Glyph("M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7");
export const GiHearts = Glyph(
  "M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z",
  true,
);
export const GiWalk = Glyph("M13 3h.01M12 7l-3 5-4 2m4-2 4 3 2 6m-4-7-2 4-4 3m7-14 3 5 4 1");
export const GiHouse = Glyph("M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10");
export const GiCar = Glyph("M5 11l2-5h10l2 5M3 11h18v5h-2a2 2 0 1 1-4 0H9a2 2 0 1 1-4 0H3z");
// Tạm dùng SVG nét đơn thay emoji còi; có thể đổi sang InlineImg("/icons/vehicle/horn.webp") khi có ảnh ChatGPT Image.
export const GiSun = Glyph(
  "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
);
export const GiMoon = Glyph(
  "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z",
  true,
);
export const GiLightBulb = Glyph(
  "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z",
);
export const GiMagnifyingGlass = Glyph(
  "M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM16 16l5 5",
);
export const GiMicrophone = Glyph(
  "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7",
);
export const GiPresent = InlineImg("/icons/hud/btn_menu_gift.webp");
export const GiTicket = InlineImg("/icons/hud/btn_menu_gift.webp");
export const GiFarmer = InlineImg("/icons/hud/ui_find_friend.webp");
export const GiPerson = InlineImg("/icons/hud/mascot_be_ma.webp");
export const GiCalendar = InlineImg("/icons/hud/ui_clock.webp");
export const GiPlantSeed = InlineImg("/icons/care/sow.webp");
export const GiCardboardBox = InlineImg("/icons/hud/btn_menu_storage.webp");
export const GiChest = InlineImg("/icons/hud/btn_menu_storage.webp");
export const GiMeal = InlineImg("/icons/items/food_banh_xeo.webp");
export const GiSparkles = InlineImg("/icons/farming/item_fertilizer.webp");
export const GiWheat = InlineImg("/icons/crops/item_lua_mi.webp");
export const GiEnvelope = InlineImg("/icons/hud/ui_mail.webp");
export const GiMailbox = InlineImg("/icons/hud/ui_mail.webp");
export const GiCrown = InlineImg("/icons/hud/ui_map_pin_medal.webp");
export const GiLaurelCrown = InlineImg("/icons/hud/ui_map_pin_medal.webp");
export const GiStarMedal = InlineImg("/icons/currency/ui_reward_exp.webp");
export const GiTruck = InlineImg("/icons/hud/building_order_board.webp");
export const GiTiedScroll = InlineImg("/icons/hud/ui_quests.webp");
export const GiGame = InlineImg("/minigames/icons/all.webp");

/** Icon trạng thái (GPT Image, `/icons/status/`): thông báo thành công/lỗi và đếm giờ. */
export const StatusIcon = {
  success: InlineImg("/icons/status/success.webp"),
  warning: InlineImg("/icons/status/warning.webp"),
  hourglass: InlineImg("/icons/status/hourglass.webp"),
  stopwatch: InlineImg("/icons/status/stopwatch.webp"),
} as const;

export const WeatherIcon = {
  SUNNY: GiSun,
  CLOUDY: InlineImg("/icons/hud/weather_cloudy.webp"),
  RAINY: InlineImg("/icons/hud/weather_rainy.webp"),
  HEATWAVE: InlineImg("/icons/hud/weather_heatwave.webp"),
} as const;

/** Icon cửa hàng xe/showroom (GPT Image, `/icons/vehicle/`). */
export const VehIcon = {
  lock: InlineImg("/icons/vehicle/lock.webp"),
  speed: InlineImg("/icons/vehicle/speed.webp"),
  battery: InlineImg("/icons/vehicle/battery.webp"),
  fuel: InlineImg("/icons/vehicle/fuel.webp"),
  pedal: InlineImg("/icons/vehicle/pedal.webp"),
  rescue: InlineImg("/icons/vehicle/rescue.webp"),
  charge: InlineImg("/icons/vehicle/charge.webp"),
  key: InlineImg("/icons/vehicle/key.webp"),
  coin: InlineImg("/icons/currency/currency_gold_coin.webp"),
  gem: InlineImg("/icons/currency/currency_diamond.webp"),
} as const;

export const Icon = {
  coin: HudImg("/icons/currency/currency_gold_coin.webp"),
  gem: HudImg("/icons/currency/currency_diamond.webp"),
  energy: HudImg("/icons/currency/item_nuoc_than.webp"),
  xp: HudImg("/icons/currency/ui_reward_exp.webp"),
  quests: HudImg("/icons/hud/ui_quests.webp"),
  gifts: HudImg("/icons/hud/btn_menu_gift.webp"),
  friends: HudImg("/icons/hud/ui_find_friend.webp"),
  guild: HudImg("/icons/guild/myth_diamond_rice.webp"),
  bag: HudImg("/icons/hud/btn_menu_storage.webp"),
  orders: HudImg("/icons/hud/building_order_board.webp"),
  kitchen: HudImg("/icons/hud/btn_kitchen.webp"),
  market: HudImg("/icons/hud/btn_market.webp"),
  shop: HudImg("/icons/hud/btn_menu_shop.webp"),
  clock: HudImg("/icons/hud/ui_clock.webp"),
  mail: HudImg("/icons/hud/ui_mail.webp"),
  settings: HudImg("/icons/hud/btn_hud_settings.webp"),
  place: HudImg("/icons/hud/ui_map_pin_medal.webp"),
  map: HudImg("/icons/hud/btn_hud_map.webp"),
  chat: HudImg("/icons/hud/ui_loa.webp"),
  phone: HudImg("/icons/hud/btn_menu_phone.webp"),
  crab: HudImg("/minigames/baucua/cua.webp"),
  appEvents: HudImg("/icons/apps/app_events.webp"),
  appHome: HudImg("/icons/home/house_1.webp"),
  appGarage: HudImg("/icons/vehicle/key.webp"),
  drivingExam: HudImg("/icons/poi/trung_tam_sat_hach.webp"),
  avatar: HudImg("/icons/hud/mascot_be_ma.webp"),
  avatarFrame: HudImg("/icons/hud/ui_avatar_frame.webp"),
  sun: GiSun,
  moon: GiMoon,
  tip: GiLightBulb,
} as const;
export type IconName = keyof typeof Icon;
