import { Module } from "@nestjs/common";
import { WorldWeatherController } from "./modules/world/world-weather.controller";
import { HealthController } from "./health/health.controller";
import { AuthModule } from "./modules/auth/auth.module";
import { AccountModule } from "./modules/account/account.module";
import { CharacterModule } from "./modules/character/character.module";
import { FarmingModule } from "./modules/farming/farming.module";
import { ShopModule } from "./modules/shop/shop.module";
import { QuestModule } from "./modules/quest/quest.module";
import { LivestockModule } from "./modules/livestock/livestock.module";
import { GameConfigModule } from "./modules/game-config/game-config.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { HomeModule } from "./modules/home/home.module";
import { KitchenModule } from "./modules/kitchen/kitchen.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { ShipperModule } from "./modules/shipper/shipper.module";
import { LicenseModule } from "./modules/license/license.module";
import { MailModule } from "./modules/mail/mail.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { GiftcodeModule } from "./modules/giftcode/giftcode.module";
import { AdminModule } from "./modules/admin/admin.module";
import { PetsModule } from "./modules/pets/pets.module";
import { SocialModule } from "./modules/social/social.module";
import { RetentionModule } from "./modules/retention/retention.module";
import { TreesModule } from "./modules/trees/trees.module";
import { MarketModule } from "./modules/market/market.module";
import { GuildModule } from "./modules/guild/guild.module";
import { CityModule } from "./modules/city/city.module";
import { ChatModule } from "./modules/chat/chat.module";
import { EventsModule } from "./modules/events/events.module";
import { MarriageModule } from "./modules/marriage/marriage.module";
import { WalletModule } from "./modules/wallet/wallet.module";
import { LeaderboardModule } from "./modules/leaderboard/leaderboard.module";

@Module({
  imports: [
    GameConfigModule,
    AuthModule,
    AccountModule,
    CharacterModule,
    FarmingModule,
    ShopModule,
    QuestModule,
    LivestockModule,
    InventoryModule,
    HomeModule,
    KitchenModule,
    OrdersModule,
    ShipperModule,
    LicenseModule,
    MailModule,
    NotificationsModule,
    GiftcodeModule,
    AdminModule,
    SocialModule,
    PetsModule,
    RetentionModule,
    TreesModule,
    MarketModule,
    GuildModule,
    CityModule,
    ChatModule,
    EventsModule,
    MarriageModule,
    WalletModule,
    LeaderboardModule,
  ],
  controllers: [HealthController, WorldWeatherController],
})
export class AppModule {}
