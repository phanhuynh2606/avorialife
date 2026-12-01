"use client";

import {
  ApiRoutes,
  PetNameSchema,
  type PetsView,
  type PetView,
} from "@avoria/contracts";
import { PET_ROLE } from "@avoria/game-config";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { usePanelAction } from "../hooks/use-panel-action";
import { api } from "../lib/api";
import { GamePanel } from "./ui";
import styles from "./VetPanel.module.css";

interface VetPanelProps {
  level: number;
  atClinic?: boolean;
  outside: boolean;
  onClose: () => void;
  onChanged: () => void;
  onPetsLoaded?: (pets: PetsView) => void;
}

export function VetPanel({
  level,
  atClinic = true,
  outside,
  onClose,
  onChanged,
  onPetsLoaded,
}: VetPanelProps) {
  const [view, setView] = useState<PetsView | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [names, setNames] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try {
      const next = await api<PetsView>(ApiRoutes.PETS);
      setView(next);
      setClockOffset(Date.parse(next.serverTime) - Date.now());
      setClock(Date.now());
      setLoadError(false);
      onPetsLoaded?.(next);
    } catch (error) {
      setLoadError(true);
      throw error;
    }
  }, [onPetsLoaded]);
  const { busy, error, act } = usePanelAction(load, onChanged);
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
  const petCard = (
    pet: PetView,
    definition: PetsView["config"]["species"][string],
  ) => {
    const ownPath = `${ApiRoutes.PETS}/${pet.id}`;
    const name = names[pet.id] ?? pet.name;
    const walking = view?.walkingPetId === pet.id;
    const fed = pet.fedUntil !== null && Date.parse(pet.fedUntil) > now;
    const guard = pet.role === PET_ROLE.GUARD;
    const tier = guard ? view?.guardTiers[pet.tier - 1] : undefined;
    const upgrade = guard ? view?.guardTiers[pet.tier] : undefined;
    const petCooling =
      pet.nextPetAt !== null && Date.parse(pet.nextPetAt) > now;
    const buffs: ([string, boolean] | false | undefined)[] = [
      tier && [`Bắt trộm ${percentage(tier.catchChance)}%`, fed],
      definition.energyRegenBonus > 0 && [
        `Hồi Thể lực +${percentage(definition.energyRegenBonus)}%`,
        fed,
      ],
      definition.walkSpeedBonus > 0 && [
        `Đi bộ +${percentage(definition.walkSpeedBonus)}%`,
        fed && walking && outside,
      ],
      definition.pestReduction > 0 && [
        `Sâu/cỏ −${percentage(definition.pestReduction)} điểm %`,
        fed,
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
            Thân thiết {pet.affection}
            {walking ? " · Đã chọn đi dạo" : ""}
          </small>
          {buffs.map(
            (buff) =>
              buff && (
                <small key={buff[0]}>
                  {buff[0]} · {buff[1] ? "Đang bật" : "Tạm ngưng"}
                </small>
              ),
          )}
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
            void act(`${ownPath}/rename`, { name }).then(() =>
              setNames((prev) => {
                const next = { ...prev };
                delete next[pet.id];
                return next;
              }),
            );
          }}
        >
          <input
            className={styles.nameInput}
            aria-label={`Đổi tên ${pet.name}`}
            value={name}
            minLength={2}
            maxLength={20}
            onChange={(event) =>
              setNames((prev) => ({ ...prev, [pet.id]: event.target.value }))
            }
          />
          <button
            className="gpn-btn sm"
            disabled={
              busy ||
              name.trim() === pet.name ||
              !PetNameSchema.safeParse(name).success
            }
          >
            Đổi tên
          </button>
        </form>
        <div className={`gpn-factions ${styles.actions}`}>
          <button
            className="gpn-btn sm"
            disabled={busy}
            onClick={() => void act(`${ownPath}/feed`)}
          >
            Cho ăn ({xu(definition.foodPriceXu)} Xu)
          </button>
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
      </div>
    );
  };

  return (
    <GamePanel
      title={atClinic ? "Phòng khám Thú Y" : "Thú cưng ở nhà"}
      icon={<span aria-hidden>🐾</span>}
      onClose={onClose}
    >
      <div className="gpn-qlist">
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
        {!view && !loadError && <div className="gpn-empty">Đang tải…</div>}
        {view && (
          <>
            <strong>
              Đang nuôi {view.pets.length}/{view.config.maxPetsPerPlayer} · Mỗi
              lần cho ăn thêm {view.config.foodHours} giờ
            </strong>
            {!atClinic && view.pets.length === 0 && (
              <div className="gpn-empty">
                Bạn có thể nhận nuôi tại Phòng khám Thú Y ngoài phố.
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
                          <small>
                            Cấp {definition.unlockLevel} ·{" "}
                            {xu(definition.priceXu)} Xu
                          </small>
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
