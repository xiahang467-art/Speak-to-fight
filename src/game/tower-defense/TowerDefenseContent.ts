// Tower-defense mode content: structures, resources, and per-arena layout.
//
// Phase 1 scope (deliberately minimal — this is the "prove the loop" slice):
// exactly one arena, two structure kinds, one resource kind. Later phases add
// arenas/structures/resources here without touching the resolver or scenes,
// same content/logic separation CommandBlockContent.ts already established.
//
// Unlike CommandBlockContent.ts's `preset: string` (matched via scattered
// string-equality chains — a known, accepted risk for that file, see project
// notes), every identifier here is a real union type so a typo is a compile
// error, not a silent fallthrough to a default effect.

import { TOWER_DEFENSE_RESOURCE_IDS, TOWER_DEFENSE_STRUCTURE_IDS } from '../../language/VoiceVocabulary';

export type StructureKind = typeof TOWER_DEFENSE_STRUCTURE_IDS[number];
export type ResourceKind = typeof TOWER_DEFENSE_RESOURCE_IDS[number];
export type TowerDefenseArenaId = 'workshop';

export interface StructureDefinition {
  kind: StructureKind;
  label: string;
  labelZh: string;
  cost: Partial<Record<ResourceKind, number>>;
  maxHp: number;
  /** Blocks enemy movement (a wall) vs. purely offensive/utility (a watchtower). */
  blocksMovement: boolean;
  /** Damage dealt per second to enemies within range, 0 for purely passive structures. */
  damagePerSecond: number;
  rangePx: number;
  displaySize: { width: number; height: number };
  color: number;
}

export const STRUCTURE_DEFINITIONS: Readonly<Record<StructureKind, StructureDefinition>> = {
  wall: {
    kind: 'wall',
    label: 'Wall',
    labelZh: '城墙',
    cost: { wood: 5 },
    maxHp: 120,
    blocksMovement: true,
    damagePerSecond: 0,
    rangePx: 0,
    displaySize: { width: 48, height: 96 },
    color: 0x8a6a4a,
  },
  watchtower: {
    kind: 'watchtower',
    label: 'Watchtower',
    labelZh: '哨塔',
    cost: { wood: 12 },
    maxHp: 80,
    blocksMovement: false,
    damagePerSecond: 14,
    rangePx: 260,
    displaySize: { width: 56, height: 120 },
    color: 0x6ab7ff,
  },
};

export interface ResourceDefinition {
  kind: ResourceKind;
  label: string;
  labelZh: string;
  /** Amount gathered per successful GATHER_RESOURCE command. */
  gatherYield: number;
  color: number;
}

export const RESOURCE_DEFINITIONS: Readonly<Record<ResourceKind, ResourceDefinition>> = {
  wood: { kind: 'wood', label: 'Wood', labelZh: '木材', gatherYield: 4, color: 0xa9793f },
};

export interface TowerDefenseArenaDefinition {
  id: TowerDefenseArenaId;
  name: string;
  nameZh: string;
  /** Starting resource stockpile so Phase 1 can prove BUILD_STRUCTURE without gating everything behind gathering first. */
  startingResources: Partial<Record<ResourceKind, number>>;
}

export const TOWER_DEFENSE_ARENAS: readonly TowerDefenseArenaDefinition[] = [
  { id: 'workshop', name: 'The Booksmith Workshop', nameZh: '书匠工坊', startingResources: { wood: 10 } },
] as const;

export function getTowerDefenseArena(id: string | undefined): TowerDefenseArenaDefinition {
  return TOWER_DEFENSE_ARENAS.find((arena) => arena.id === id) ?? TOWER_DEFENSE_ARENAS[0];
}

export function getStructureDefinition(kind: StructureKind): StructureDefinition {
  return STRUCTURE_DEFINITIONS[kind];
}

export function getResourceDefinition(kind: ResourceKind): ResourceDefinition {
  return RESOURCE_DEFINITIONS[kind];
}

// Runtime type guards — a resolved GameplayCommand.itemId is just `string`
// (see GameplayCommand.ts), so scene code narrows it before touching the
// economy/structure systems, which are typed on the real StructureKind/ResourceKind unions.
export function isStructureKind(id: string): id is StructureKind {
  return Object.hasOwn(STRUCTURE_DEFINITIONS, id);
}

export function isResourceKind(id: string): id is ResourceKind {
  return Object.hasOwn(RESOURCE_DEFINITIONS, id);
}
