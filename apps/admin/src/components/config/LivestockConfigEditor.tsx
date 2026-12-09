"use client";

import { useState } from "react";
import {
  FIELD_SECTIONS,
  LIVESTOCK_ENTRY_SECTIONS,
} from "../../constants/config-field-sections";
import type { LivestockConfigItem } from "../../lib/admin-mock-data";
import { useAdminStore } from "../../lib/admin-store";
import { Label, Tabs } from "../ui";
import { StructuredConfig } from "./StructuredConfig";

interface LivestockConfigEditorProps {
  animal: LivestockConfigItem;
  selectedAnimal: string;
  setSelectedAnimal: (type: string) => void;
}

export function LivestockConfigEditor({
  animal,
  selectedAnimal,
  setSelectedAnimal,
}: LivestockConfigEditorProps) {
  const { activeDomain, livestockMap, publishedConfig, updateLivestockItem } =
    useAdminStore();
  const [tab, setTab] = useState("animals");
  if (activeDomain !== "livestock") return null;

  const published = publishedConfig.livestock as
    Record<string, LivestockConfigItem> | undefined;
  const owner = livestockMap[animal.barn ?? animal.type] ?? animal;
  const entry = tab === "animals" ? animal : owner;
  const produces = animal.kind === "PRODUCE";
  const harvest = LIVESTOCK_ENTRY_SECTIONS[1];
  const sections =
    tab === "animals"
      ? [
          LIVESTOCK_ENTRY_SECTIONS[0],
          {
            ...harvest,
            desc: produces
              ? "Sản lượng, số lứa trước khi già và giá xuất bán con đã già."
              : "Giá xuất chuồng tính bằng Xu và sản lượng khi sơ chế.",
            keys: harvest.keys.filter((key) =>
              produces ? key !== "meat" : key === "meat",
            ),
          },
        ]
      : [LIVESTOCK_ENTRY_SECTIONS[tab === "barns" ? 2 : 3]];

  return (
    <div className="space-y-4">
      <Tabs
        items={[
          { id: "animals", label: "Vật nuôi" },
          { id: "barns", label: "Chuồng trại" },
          { id: "feed", label: "Thức ăn & máng ăn" },
        ]}
        activeId={tab}
        onChange={setTab}
      />
      <Label htmlFor="config-livestock-animal" className="block text-xs">
        Chọn vật nuôi
      </Label>
      <select
        id="config-livestock-animal"
        className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
        value={livestockMap[selectedAnimal] ? selectedAnimal : animal.type}
        onChange={(event) => setSelectedAnimal(event.target.value)}
      >
        {FIELD_SECTIONS.livestock.map(({ label, keys }) => (
          <optgroup key={label} label={label}>
            {keys?.map(
              (key) =>
                livestockMap[key] && (
                  <option key={key} value={key}>
                    {livestockMap[key].name}
                  </option>
                ),
            )}
          </optgroup>
        ))}
      </select>
      {tab === "animals" && (
        <p className="text-xs text-muted-foreground">
          {animal.type} ·{" "}
          {produces ? "Nuôi lấy sản phẩm" : "Nuôi để xuất chuồng"}
          {animal.barn && ` · Dùng chung chuồng với ${owner.name}`}
        </p>
      )}
      {tab !== "animals" && animal.type !== owner.type && (
        <p className="text-xs text-muted-foreground">
          {animal.name} dùng chung cấu hình chuồng và thức ăn với {owner.name}.
        </p>
      )}
      <StructuredConfig
        key={entry.type + tab}
        data={entry}
        domain="livestock"
        entryKey={entry.type}
        sections={sections}
        fields={sections.flatMap<string>(({ keys }) => keys)}
        base={published?.[entry.type]}
        editable
        onChange={(next) =>
          updateLivestockItem(entry.type, next as LivestockConfigItem)
        }
      />
    </div>
  );
}
