import type { ArenaId } from '../arena/BattleContent';
import type { GameplayIntent } from '../../language/GameplayCommand';

export type RogueRoomType = 'start' | 'combat' | 'language' | 'command' | 'safe' | 'elite' | 'boss';
export type RogueInteractableKind = 'booksmith' | 'archive' | 'doctor' | 'merchant' | 'bank';

export interface PlatformDefinition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EnemySpawnDefinition {
  x: number;
  y: number;
  kind: 'grunt' | 'ranged' | 'elite' | 'boss';
}

export interface WorldInteractableDefinition {
  id: string;
  kind: RogueInteractableKind;
  x: number;
  y: number;
  label: string;
  subtitle: string;
}

export interface RoomChallengeDefinition {
  id: string;
  prompt: string;
  targetWord: string;
  intent: GameplayIntent;
  itemId?: string;
}

export interface RoomChunkDefinition {
  id: string;
  type: RogueRoomType;
  width: number;
  platforms: PlatformDefinition[];
  enemies: EnemySpawnDefinition[];
  interactables: WorldInteractableDefinition[];
  lessonIds: string[];
  challenge?: RoomChallengeDefinition;
}

export interface GeneratedRoom extends RoomChunkDefinition {
  index: number;
  startX: number;
  endX: number;
  variantId: string;
}

export interface RunDefinition {
  seed: string;
  biomeId: ArenaId;
  rooms: GeneratedRoom[];
  worldWidth: number;
}

export interface ActiveRunState {
  schemaVersion: 1;
  seed: string;
  biomeId: ArenaId;
  lastClearedRoomIndex: number;
  health: number;
  stamina: number;
  runGold: number;
  equippedSkills: string[];
  temporaryBuffs: string[];
  purchasedOfferIds: string[];
  startedAt: number;
}

export type RunVoiceContext =
  | { type: 'free-combat'; allowedItems: string[] }
  | { type: 'room-gate'; gateId: string; allowedIntents: GameplayIntent[]; allowedItems: string[] }
  | { type: 'npc'; entityId: string; allowedActions: string[] }
  | { type: 'boss-challenge'; phase: number; promptId: string; allowedIntents: GameplayIntent[]; allowedItems: string[] };

export interface RogueRunStats {
  bestRoomsCleared: number;
  completedRuns: number;
  deaths: number;
  bossesDefeated: number;
  bestVoiceGates: number;
}
