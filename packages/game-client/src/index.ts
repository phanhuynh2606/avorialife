export { roomGeometry } from './interior/home-room';
export { ChickenCoop, type CoopTier } from "./coop";
export { DecorLayer } from "./decor";
export { House, type HouseLevel } from "./house";
export { FARM, Yard } from "./farm";
export { Surroundings } from "./surroundings";
export { GameCanvas, rendererInfo } from "./GameCanvas";
export { DrivingGround } from "./interior/DrivingGround";
export { applyDrift, leavesDriftMarks } from "./hanoi/drift";
export { initKtx2Loader } from "./gltf-ktx2";
export { AVORIA_CITY_PREVIEW } from "./city-layout-preview";
export * from "./audio/sfx";
export {
  createGameBridge,
  type GameBridge,
  type GameCommand,
  type FarmPlotView,
  type FarmTreeView,
  type DecorView,
  type GameEvent,
} from "./bridge";
export {
  Post,
  QUALITY,
  type Quality,
  type Light,
  Sky,
  StarfruitTree,
  lightAt,
  vnHour,
} from "./world";
export { Tree, StreetTrees, type TreeKind, type StreetTreeInstance } from "./trees";
export { Lamps } from "./lamps";
export {
  Character,
  SAMPLE_LOOKS,
  type Appearance,
  type Outfit,
  type CharacterAction,
} from "./character";
export { FarmNpcs, NpcModel } from "./npcs";
export { NPC_ACTION, type NpcAction } from "./npc-animation";
export { Shop } from "./shops";
export { Barn, type BarnKind, type BarnTier } from "./barns";
export { FarmKennel, Kennel, KENNEL_FOOT } from "./kennel";
export { FarmAnimal, isFarmAnimalSpecies } from "./FarmAnimal";
export { FarmHerd } from "./livestockLayer";
export { PondWater } from "./pond";
export { FarmCrops } from "./crops";
export { AVATAR_CLIPS, type AvatarClip } from "./avatar/constants";
export { PresetAvatar } from "./avatar/PresetAvatar";
export { ToolProp, TOOL_IDS, type ToolId } from "./tools";

export { HANOI_MODELS } from "@avoria/assets-manifest";
export { HanoiGeometry } from "./hanoi/HanoiGeometry";
export { preloadCityGeometry } from "./hanoi/geometry-resource";
export { clearStreetCache } from "./hanoi/street-cache";
export { HanoiDetails } from "./hanoi/HanoiDetails";
export { HanoiPerimeter } from "./hanoi/HanoiPerimeter";
export { HanoiFlagMapContext } from "./hanoi/street-flags";
export { DINH_NAM_HUONG_POSE } from "./hanoi/landmarks-extended";
export { HangHanhPost, HangHanhScene } from "./hanoi/hang-hanh/HangHanhScene";
export { buildStreetProp, PROPS_ATLAS_URL, type StreetPropId } from "./hanoi/street-props";
export { buildNhaOngGeometry, createNhaOngMaterial, createFoliageMaterial, foliageBuilder, FOLIAGE_ATLAS_URL, NHA_ONG, NHA_ONG_SIZE, type NhaOngVariant } from "./hanoi/nha-ong";
export { buildSalonKiosk } from "./hanoi/salon-kiosk";

export {
  houseStyle,
  proceduralBuildings,
  frontagePaint,
} from "./hanoi/hanoi-houses";
export { setShopSigns, setJobMarkers, type JobMarkerState } from "./job-markers";
export { setCityDiscoveryMarkers } from "./CityWorkMarkers";
