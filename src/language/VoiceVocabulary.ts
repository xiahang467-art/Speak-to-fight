// Single source of truth for the intent/item/target vocabulary shared across the
// client voice pipeline (IntentResolver, InterpretationClient) and the server-side
// AI fallback (server/index.ts). Both previously hand-duplicated these lists —
// this file exists so adding a new mode's verbs/items only means editing one place.
//
// server/index.ts runs standalone via `tsx` and is intentionally outside this repo's
// tsconfig.json `include`, so it does not get type-checked by `tsc`/`npm run build`;
// it still imports this module at runtime for the actual allowed-value lists.

export const DAILY_OBJECT_IDS = [
  'lantern', 'bell', 'gate', 'charm', 'bamboo', 'leaf', 'umbrella', 'bridge',
  'noodles', 'coin', 'basket', 'cup', 'plate', 'spoon', 'pan', 'kettle',
  'fridge', 'apple', 'table', 'book', 'lamp', 'computer', 'phone', 'clock',
  'window', 'desk', 'ticket', 'train', 'door', 'seat', 'bag', 'map',
] as const;

// Tower-defense structures, resources and targets (Phase 1: single arena scope).
export const TOWER_DEFENSE_STRUCTURE_IDS = ['wall', 'watchtower'] as const;
export const TOWER_DEFENSE_RESOURCE_IDS = ['wood'] as const;

export const GAME_INTENTS = [
  'SUMMON_EQUIPMENT', 'MOVE_OBJECT', 'THROW_OBJECT', 'OPEN_OBJECT', 'TURN_LIGHT_OFF',
  'CAST_SKILL', 'SUMMON_WRONG_ITEM', 'USE_OBJECT',
  // Tower-defense additions (Phase 1 lands BUILD_STRUCTURE + GATHER_RESOURCE only;
  // the rest are declared now so the vocabulary/schema shape is stable across phases).
  'BUILD_STRUCTURE', 'UPGRADE_STRUCTURE', 'REPAIR_STRUCTURE', 'GATHER_RESOURCE',
  'RETREAT_TO', 'CALL_NEXT_WAVE',
  'UNKNOWN',
] as const;

export const GAME_ITEM_IDS = [
  'shield', 'sword', 'chair', 'bottle', 'box', 'cabinet', 'light', 'help', 'heal', 'push',
  'ship', 'dictionary', 'bed', 'heel', 'eyes', 'desert',
  ...DAILY_OBJECT_IDS,
  ...TOWER_DEFENSE_STRUCTURE_IDS,
  ...TOWER_DEFENSE_RESOURCE_IDS,
] as const;

export const GAME_TARGET_IDS = ['player', 'enemy', ...GAME_ITEM_IDS] as const;
export const GAME_DIRECTIONS = ['left', 'right', 'up', 'down'] as const;
export const MISTAKE_TYPES = ['confusable', 'grammar', 'missing_slot'] as const;
