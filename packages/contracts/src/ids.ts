import { z } from "zod";

export const AccountIdSchema = z.string().uuid();
export const PlayerIdSchema = z.string().uuid();
export const CharacterIdSchema = z.string().uuid();
export const ItemDefinitionIdSchema = z.string().uuid();
export const InventoryItemIdSchema = z.string().uuid();
