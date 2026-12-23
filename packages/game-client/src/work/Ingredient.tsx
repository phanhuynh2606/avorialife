import type { StallIngredientCode } from "@avoria/game-config";
import { ModelPart } from "./WorkStage";

export const FOOD_MODEL = "/models/props/nha_hang/food.glb";

export function Ingredient({ code }: { code: StallIngredientCode }) {
  return <ModelPart src={FOOD_MODEL} name={code} />;
}
