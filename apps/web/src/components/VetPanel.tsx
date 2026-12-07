"use client";

import {
  ApiRoutes,
  PetNameSchema,
  PetReactionSchema,
  type PetReactionEvent,
  type PetsView,
  type PetView,
} from "@avoria/contracts";
import {
  CROPS_CONFIG,
  FISHING_CONFIG,
  PET_ACCESSORY,
  PET_ROLE,
  POIS,
  POI_SERVICE,
} from "@avoria/game-config";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePanelAction } from "../hooks/use-panel-action";
import { api } from "../lib/api";
import { useCityDiscovery } from "../lib/city-pin";
import { loadPlayBag } from "../lib/play-inventory";
import { GamePanel } from "./ui";
import { SideQuestButton } from "./SideQuestButton";
import { StoryDialog } from "./StoryDialog";
import styles from "./VetPanel.module.css";

interface VetPanelProps {
  level: number;
  atClinic?: boolean;
  outside: boolean;
  onClose: () => void;
  onChanged: () => void;
  onPetsLoaded?: (pets: PetsView) => void;
  feedPetId?: string;
  spousePet?: Pick<PetView, "id" | "name" | "species" | "fedUntil"> | null;
  onCare?: (petId: string, fedUntil: string | null) => void;
  onTrick?: (event: PetReactionEvent) => void;
}

const FOOD_NAMES = new Map([
  ...Object.values(CROPS_CONFIG).map(
    ({ productCode, name }) => [productCode, name] as const,
  ),
  ...FISHING_CONFIG.common.map(({ code, name }) => [code, name] as const),
]);
const STAGE_NAMES = ["Con non", "Nhỡ", "Trưởng thành"] as const;
const TICKET_ICON = "/icons/pets/rename-ticket.webp";
const PET_PANEL_ICON = "/icons/pets/shiba.webp";
const ACCESSORY_ICONS = new Map<string, string>([
  [PET_ACCESSORY.COLLAR, "/icons/pets/accessory-collar.webp"],
  [PET_ACCESSORY.BOW, "/icons/pets/accessory-bow.webp"],
  [PET_ACCESSORY.COAT, "/icons/pets/accessory-coat.webp"],
]);
const CLINIC = POIS.find((poi) => poi.services?.includes(POI_SERVICE.VET));

function formatGifts(gifts: readonly { name: string; qty: number }[]) {
  return gifts.map(({ name, qty }) => `${qty} ${name}`).join(", ");
}

function growthNotice(before: PetView, after: PetView) {
  const stage = STAGE_NAMES[after.stage];
  if (after.stage > before.stage && stage) {
    return `${after.name} đã lớn thành ${stage}!`;
  }
  if (after.bond > before.bond) {
    return `${after.name} lên bậc thân ${after.bond}!`;
  }
  return "";
}

export function VetPanel({
  level,
  atClinic = true,
  outside,
  onClose,
  onChanged,
  onPetsLoaded,
  feedPetId,
  spousePet,
  onCare,
  onTrick,
}: VetPanelProps) {
  const [view, setView] = useState<PetsView | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [names, setNames] = useState<Record<string, string>>({});
  const [renameConfirmation, setRenameConfirmation] = useState<{
    petId: string;
    name: string;
  } | null>(null);
  const [bag, setBag] = useState<Awaited<
    ReturnType<typeof loadPlayBag>
  > | null>([]);
  const [notice, setNotice] = useState("");
  const [sideCode, setSideCode] = useState<string>();
  const side = useCityDiscovery()?.daily.side;
  const sideStory = side?.find((quest) => quest.code === sideCode);
  const beforeCare = useRef<PetView | undefined>(undefined);
  const load = useCallback(async () => {
    const before = beforeCare.current;
    beforeCare.current = undefined;
    try {
      const [next, items] = await Promise.all([
        api<PetsView>(ApiRoutes.PETS),
        loadPlayBag().catch(() => null),
      ]);
      setBag(items);
      setView(next);
      setClockOffset(Date.parse(next.serverTime) - Date.now());
      setClock(Date.now());
      setLoadError(false);
      onPetsLoaded?.(next);
      if (before) {
        const after = next.pets.find(({ id }) => id === before.id);
        if (after) setNotice(growthNotice(before, after));
      }
    } catch (error) {
      setLoadError(true);
      throw error;
    }
  }, [onPetsLoaded]);
  const { busy, error, act } = usePanelAction(load, onChanged, (result, path) => {
    setNotice("");
    const reaction = PetReactionSchema.safeParse(result);
    if (reaction.success && reaction.data.trick) onTrick?.(reaction.data);
    if (
      typeof result === "object" &&
      result !== null &&
      "id" in result &&
      "affection" in result &&
      typeof result.affection === "number"
    ) {
      if (
        (path.endsWith("/feed") || path.endsWith("/pet")) &&
        typeof result.id === "string" &&
        "fedUntil" in result &&
        (typeof result.fedUntil === "string" || result.fedUntil === null)
      ) {
        onCare?.(result.id, result.fedUntil);
      }
      const before = view?.pets.find(({ id }) => id === result.id);
      // Vuốt ve và cho ăn trả điểm thân mới; bậc và giai đoạn lấy từ bản tải lại.
      if (before && result.affection > before.affection)
        beforeCare.current = before;
    }
    if (
      typeof result !== "object" ||
      result === null ||
      !("gifts" in result) ||
      !Array.isArray(result.gifts)
    ) {
      return;
    }
    const gifts = result.gifts.filter(
      (gift: unknown): gift is { name: string; qty: number } =>
        typeof gift === "object" &&
        gift !== null &&
        "name" in gift &&
        typeof gift.name === "string" &&
        "qty" in gift &&
        typeof gift.qty === "number",
    );
    if (gifts.length) setNotice(`Đã nhận quà: ${formatGifts(gifts)}`);
  });
  const refresh = useCallback(() => {
    void load().catch(() => undefined);
  }, [load]);

  useEffect(refresh, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const now = clock + clockOffset;
  const xu = (amount: number) => amount.toLocaleString("vi-VN");
  const percentage = (value: number) => Math.round(value * 100);
  const bagNames = new Map(
    bag
      ?.filter(({ quantity }) => quantity > 0)
      .map(({ code, name }) => [code, name]),
  );
  const foodActions = (
    pet: Pick<PetView, "id">,
    definition: PetsView["config"]["species"][string],
  ) => {
    if (!view) return null;
    const path = `${ApiRoutes.PETS}/${pet.id}/${spousePet ? "spouse/feed" : "feed"}`;
    return (
      <>
        <button
          className="gpn-btn sm"
          disabled={busy}
          onClick={() => void act(path, {})}
        >
          Cho ăn ({xu(definition.foodPriceXu)} Xu)
        </button>
        {definition.foods.map((item) => {
          const foodName = bagNames.get(item);
          if (!foodName) return null;
          return (
            <button
              key={item}
              className="gpn-btn sm"
              disabled={busy}
              onClick={() => void act(path, { item })}
            >
              <span>
                Cho ăn {foodName}{" "}
                <small>
                  (+{view.config.feedItemAffection} thân,{" "}
                  {view.config.feedAffectionPerDay} bữa/ngày)
                </small>
              </span>
            </button>
          );
        })}
      </>
    );
  };
  const petCard = (
    pet: PetView,
    definition: PetsView["config"]["species"][string],
  ) => {
    if (!view) return null;
    const {
      bondLevels,
      buffMinBond,
      giftMinBond,
      growthStageBonds,
      giftBonusBond,
      giftBonusMultiplier,
      renameTicket,
    } = view.config;
    const { renameTickets } = view;
    const ownPath = `${ApiRoutes.PETS}/${pet.id}`;
    const name = names[pet.id] ?? pet.name;
    const parsedName = PetNameSchema.safeParse(name);
    const canRename =
      !busy &&
      renameTickets > 0 &&
      parsedName.success &&
      parsedName.data !== pet.name;
    const confirmingRename =
      renameConfirmation?.petId === pet.id && renameConfirmation.name === name;
    const stage = STAGE_NAMES[pet.stage];
    const nextStage = STAGE_NAMES[pet.stage + 1];
    const nextStageBond = growthStageBonds[pet.stage + 1];
    const walking = view.walkingPetId === pet.id;
    const fed = pet.fedUntil !== null && Date.parse(pet.fedUntil) > now;
    const buffActive = pet.buffActive && fed;
    const buffLocked = pet.bond < buffMinBond;
    const bondStart = bondLevels[pet.bond - 1];
    const guard = pet.role === PET_ROLE.GUARD;
    const tier = guard ? view.guardTiers[pet.tier - 1] : undefined;
    const upgrade = guard ? view.guardTiers[pet.tier] : undefined;
    const petCooling =
      pet.nextPetAt !== null && Date.parse(pet.nextPetAt) > now;
    const buffs: ([string, boolean] | false)[] = [
      definition.energyRegenBonus > 0 && [
        `Hồi Thể lực +${percentage(definition.energyRegenBonus)}%`,
        buffActive,
      ],
      definition.walkSpeedBonus > 0 && [
        `Đi bộ +${percentage(definition.walkSpeedBonus)}%`,
        buffActive && walking && outside,
      ],
      definition.pestReduction > 0 && [
        `Sâu/cỏ −${percentage(definition.pestReduction)} điểm %`,
        buffActive,
      ],
    ];
    return (
      <div className={`gpn-fcard ${styles.petCard}`} key={pet.id}>
        <div className="gpn-finfo">
          <strong>
            {pet.name}
            {guard && ` · Chó canh bậc ${pet.tier}`}
          </strong>
          <small>
            {fed && pet.fedUntil
              ? `Đang no đến ${new Date(pet.fedUntil).toLocaleString("vi-VN")}`
              : "Đang đói và buồn"}
          </small>
          <small>
            {pet.nextBondAt === null
              ? "Thân tối đa"
              : `Thân bậc ${pet.bond}/${bondLevels.length}`}
            {walking ? " · Đã chọn đi dạo" : ""}
          </small>
          {stage && (
            <small className={`${styles.iconLabel} ${styles.stage}`}>
              <Image
                src={`/icons/pets/stage-${pet.stage}.webp`}
                alt={stage}
                width={24}
                height={24}
                unoptimized
              />
              {stage}
            </small>
          )}
          {nextStage && nextStageBond !== undefined && (
            <small>
              Lớn thành {nextStage} ở bậc thân {nextStageBond}
            </small>
          )}
          {pet.bestie && (
            <small>
              Bạn thân — nhãn tên trên đầu hiện thêm dòng “Bạn thân của” kèm tên
              bạn
            </small>
          )}
          {pet.nextBondAt !== null && bondStart !== undefined && (
            <progress
              aria-label={`Tiến độ thân thiết của ${pet.name} đến bậc ${pet.bond + 1}`}
              max={pet.nextBondAt - bondStart}
              value={pet.affection - bondStart}
            />
          )}
          {tier && (
            <small>
              Bắt trộm {percentage(tier.catchChance)}% ·{" "}
              {fed ? "Đang bật" : "Tạm ngưng"}
            </small>
          )}
          {buffs.map(
            (buff) =>
              buff && (
                <small key={buff[0]}>
                  {buff[0]} ·{" "}
                  {buffLocked
                    ? `Mở ở bậc thân ${buffMinBond}`
                    : buff[1]
                      ? "Đang bật"
                      : "Tạm ngưng"}
                </small>
              ),
          )}
          {pet.bond < giftMinBond && definition.gifts.length > 0 && (
            <small>
              Quà mỗi ngày mở ở bậc thân {giftMinBond}:{" "}
              {formatGifts(definition.gifts)}
            </small>
          )}
          {definition.gifts.length > 0 &&
            (pet.bond >= giftBonusBond ? (
              <strong>Quà ×{giftBonusMultiplier}</strong>
            ) : (
              <small>
                Quà ×{giftBonusMultiplier} ở bậc thân {giftBonusBond}
              </small>
            ))}
          {petCooling && pet.nextPetAt && (
            <small>
              Vuốt ve lại lúc {new Date(pet.nextPetAt).toLocaleString("vi-VN")}
            </small>
          )}
        </div>
        <form
          className={`gpn-factions ${styles.actions}`}
          onSubmit={(event) => {
            event.preventDefault();
            if (!canRename) return;
            if (!confirmingRename) {
              setRenameConfirmation({ petId: pet.id, name });
              return;
            }
            setRenameConfirmation(null);
            void act(`${ownPath}/rename`, { name: parsedName.data }).then(
              (success) => {
                if (!success) return;
                setNames((prev) => {
                  if ((prev[pet.id] ?? pet.name) !== name) return prev;
                  const next = { ...prev };
                  delete next[pet.id];
                  return next;
                });
              },
            );
          }}
        >
          <input
            className={styles.nameInput}
            aria-label={`Đổi tên ${pet.name}`}
            value={name}
            minLength={2}
            maxLength={20}
            onChange={(event) => {
              setRenameConfirmation(null);
              setNames((prev) => ({ ...prev, [pet.id]: event.target.value }));
            }}
          />
          <button className="gpn-btn sm" disabled={!canRename}>
            {confirmingRename ? "Dùng 1 vé để đổi tên" : "Đổi tên"}
          </button>
          <div className={`gpn-hint ${styles.ticketHint}`}>
            <span className={styles.iconLabel}>
              <Image
                src={TICKET_ICON}
                alt="Vé đổi tên thú cưng"
                width={24}
                height={24}
                unoptimized
              />
              Còn {renameTickets} vé
            </span>
            {renameTickets === 0 && (
              <span>Cần {renameTicket.name} — mua ở Phòng khám Thú y</span>
            )}
          </div>
        </form>
        <div className={`gpn-factions ${styles.actions}`}>
          {foodActions(pet, definition)}
          {pet.giftReady && fed && (
            <button
              className="gpn-btn sm"
              disabled={busy}
              onClick={() => void act(`${ownPath}/gift`)}
            >
              Nhận quà
            </button>
          )}
          <button
            className="gpn-btn sm"
            disabled={busy || petCooling}
            onClick={() => void act(`${ownPath}/pet`)}
          >
            Vuốt ve
          </button>
          <button
            className="gpn-btn sm"
            disabled={busy}
            onClick={() =>
              void act(`${ApiRoutes.PETS}/walk`, {
                petId: walking ? null : pet.id,
              })
            }
          >
            {walking ? "Thôi dắt đi dạo" : "Dắt đi dạo"}
          </button>
          {atClinic && upgrade && (
            <button
              className="gpn-btn sm"
              disabled={busy || level < upgrade.unlockLevel}
              onClick={() => void act(`${ownPath}/upgrade`)}
            >
              Nâng bậc ({xu(upgrade.upgradeXu)} Xu · Cấp {upgrade.unlockLevel})
            </button>
          )}
        </div>
        <section className="gpn-section">
          <h3>Trò của {pet.name}</h3>
          {outside && !walking && (
            <p>Hãy dắt bé đi dạo để ra lệnh ngoài phố.</p>
          )}
          <div className="gpn-row-wrap">
            {Object.entries(view.config.tricks ?? {}).map(([code, trick]) => (
              <button
                key={code}
                className="gpn-btn sm alt"
                disabled={
                  busy || pet.bond < trick.minBond || (outside && !walking)
                }
                onClick={() => void act(`${ownPath}/trick`, { code })}
              >
                {trick.name}
                {pet.bond < trick.minBond ? ` · Bậc thân ${trick.minBond}` : ""}
              </button>
            ))}
          </div>
        </section>
        <section className="gpn-section">
          <h3>Phụ kiện của {pet.name}</h3>
          <div className="gpn-row-wrap">
            {Object.entries(view.config.accessories ?? {}).map(
              ([code, item]) => {
                const equipped = pet.accessory === code;
                const owned = pet.accessories?.includes(code);
                if (!owned && !atClinic) return null;
                const icon = ACCESSORY_ICONS.get(code);
                return (
                  <button
                    key={code}
                    className={`gpn-btn sm alt ${styles.iconLabel}`}
                    disabled={busy || (!owned && pet.bond < item.minBond)}
                    onClick={() =>
                      void act(
                        `${ownPath}/accessories/${owned ? "equip" : "buy"}`,
                        { code: equipped ? null : code },
                      )
                    }
                  >
                    {icon && <Image src={icon} alt="" width={28} height={28} />}
                    <span>
                      {equipped
                        ? `Tháo ${item.name}`
                        : owned
                          ? `Đeo ${item.name}`
                          : `${item.name} · ${xu(item.priceXu)} Xu · Bậc thân ${item.minBond}`}
                    </span>
                  </button>
                );
              },
            )}
          </div>
          {!atClinic && !pet.accessories?.length && (
            <p>Mua phụ kiện ở Phòng khám Thú y.</p>
          )}
        </section>
      </div>
    );
  };

  if (sideStory) {
    return (
      <StoryDialog
        key={`${sideStory.code}:${sideStory.status}`}
        story={sideStory}
        onClose={() => setSideCode(undefined)}
        onChanged={async () => {
          onChanged();
        }}
      />
    );
  }

  const feeding = spousePet ?? view?.pets.find(({ id }) => id === feedPetId);
  const foodDefinition = feeding && view?.config.species[feeding.species];
  return (
    <GamePanel
      title={
        spousePet
          ? "Chăm thú cưng của bạn đời"
          : feedPetId
            ? "Bát ăn thú cưng"
            : atClinic
              ? "Phòng khám Thú y"
              : outside
                ? "Thú cưng ngoài phố"
                : "Thú cưng ở nhà"
      }
      icon={
        <Image src={PET_PANEL_ICON} alt="" width={28} height={28} unoptimized />
      }
      onClose={onClose}
    >
      <div className="gpn-qlist">
        {atClinic && CLINIC && side && (
          <SideQuestButton
            poiCode={CLINIC.code}
            side={side}
            onOpen={setSideCode}
          />
        )}
        {loadError && (
          <div className="gpn-err" role="alert">
            Không tải được danh sách thú cưng.{" "}
            <button className="gpn-btn sm" onClick={refresh}>
              Thử lại
            </button>
          </div>
        )}
        {error && (
          <div className="gpn-err" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="gpn-hint" role="status">
            {notice}
          </div>
        )}
        {bag === null && (
          <div className="gpn-hint" role="status">
            Không tải được túi đồ.{" "}
            <button className="gpn-btn sm" disabled={busy} onClick={refresh}>
              Thử lại
            </button>
          </div>
        )}
        {!view && !loadError && <div className="gpn-empty">Đang tải…</div>}
        {view &&
          feedPetId &&
          (feeding && foodDefinition ? (
            <section className="gpn-section">
              <h3>{feeding.name}</h3>
              <p>
                {feeding.fedUntil && Date.parse(feeding.fedUntil) > now
                  ? "Đang no"
                  : "Đang đói"}
              </p>
              <div className="gpn-row-wrap">
                {foodActions(feeding, foodDefinition)}
                {spousePet && (
                  <button
                    className="gpn-btn sm alt"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        `${ApiRoutes.PETS}/${feeding.id}/spouse/pet`,
                        )
                    }
                  >
                    Vuốt ve
                  </button>
                )}
              </div>
            </section>
          ) : (
            <div className="gpn-empty">Không tìm thấy thú cưng.</div>
          ))}
        {view && !feedPetId && (
          <>
            <strong>
              Đang nuôi {view.pets.length}/{view.config.maxPetsPerPlayer} · Mỗi
              lần cho ăn thêm {view.config.foodHours} giờ
            </strong>
            {atClinic && (
              <section className="gpn-fcard">
                <Image
                  src={TICKET_ICON}
                  alt="Vé đổi tên thú cưng"
                  width={28}
                  height={28}
                  unoptimized
                />
                <div className="gpn-finfo">
                  <strong>Vé đổi tên</strong>
                  <small>
                    {view.config.renameTicket.name} ·{" "}
                    {xu(view.config.renameTicket.priceXu)} Xu
                  </small>
                  <small>Còn {view.renameTickets} vé</small>
                </div>
                <button
                  className="gpn-btn sm"
                  disabled={busy}
                  onClick={() => void act(`${ApiRoutes.PETS}/rename-ticket`)}
                >
                  Mua
                </button>
              </section>
            )}
            {!atClinic && view.pets.length === 0 && (
              <div className="gpn-empty">
                Bạn có thể nhận nuôi tại Phòng khám Thú y ngoài phố.
              </div>
            )}
            {Object.entries(view.config.species).map(
              ([species, definition]) => {
                const adopted = view.pets.filter((p) => p.species === species);
                if (!atClinic && adopted.length === 0) return null;
                const adoptName = names[species] ?? "";
                const canAdopt =
                  !busy &&
                  level >= definition.unlockLevel &&
                  view.pets.length < view.config.maxPetsPerPlayer &&
                  (!adoptName.trim() ||
                    PetNameSchema.safeParse(adoptName).success);
                return (
                  <section className="gpn-qlist" key={species}>
                    <div className="gpn-fcard">
                      <Image
                        className={styles.portrait}
                        src={`/icons/pets/${species}.webp`}
                        width={64}
                        height={64}
                        alt=""
                      />
                      <div className="gpn-finfo">
                        <strong>{definition.name}</strong>
                        {atClinic && (
                          <>
                            <small>
                              Cấp {definition.unlockLevel} ·{" "}
                              {xu(definition.priceXu)} Xu
                            </small>
                            {definition.foods.length > 0 && (
                              <small>
                                Thích ăn:{" "}
                                {definition.foods
                                  .map(
                                    (code) =>
                                      bagNames.get(code) ??
                                      FOOD_NAMES.get(code) ??
                                      code,
                                  )
                                  .join(", ")}
                              </small>
                            )}
                            {definition.gifts.length > 0 && (
                              <small>
                                Quà: {formatGifts(definition.gifts)}
                              </small>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    {adopted.map((pet) => petCard(pet, definition))}
                    {atClinic && (
                      <form
                        className={`gpn-factions ${styles.actions}`}
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (canAdopt)
                            void act(ApiRoutes.PETS, {
                              species,
                              ...(adoptName.trim() ? { name: adoptName } : {}),
                            });
                        }}
                      >
                        <input
                          className={styles.nameInput}
                          aria-label={`Tên cho ${definition.name}`}
                          value={adoptName}
                          placeholder={definition.defaultName}
                          maxLength={20}
                          onChange={(event) =>
                            setNames((prev) => ({
                              ...prev,
                              [species]: event.target.value,
                            }))
                          }
                        />
                        <button className="gpn-btn sm" disabled={!canAdopt}>
                          Nhận nuôi
                        </button>
                      </form>
                    )}
                  </section>
                );
              },
            )}
          </>
        )}
      </div>
    </GamePanel>
  );
}
