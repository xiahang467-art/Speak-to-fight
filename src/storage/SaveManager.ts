import type { ArenaId } from '../game/arena/BattleContent';
import type { ActiveRunState, RogueRunStats } from '../game/rogue/RogueTypes';
import { DEFAULT_DEFENSE_LOADOUT, DEFAULT_DEFENSE_UNLOCKED, DEFENSE_MODULES, STARTER_MATERIAL_IDS } from '../game/defense/DefenseModules';
import { normalizeFormulas } from '../game/defense/BooksmithSystem';
import type {
  ActiveDefenseRun,
  BooksmithProgress,
  DefenseFormula,
  DefenseModuleState,
  DefenseSaveStats,
  DefenseScrollId,
  FormulaRuneId,
} from '../game/defense/DefenseTypes';
import { createDefaultHomeState, migrateHomeState, type HomeSaveState } from '../home/HomeSave';

export interface GameSave {
  saveVersion: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  player: { level: number; coins: number; englishXp: number; hunger: number; thirst: number; maxHealth: number; maxStamina: number; skillSlots: number; };
  vocabularyMastery: Record<string, number>;
  sentenceMastery: Record<string, number>;
  unlockedSkills: string[];
  equippedSkills: string[];
  selectedArenaId?: ArenaId;
  commandBlock: {
    bestScore: number;
    bestCombo: number;
    clearedArenas: ArenaId[];
    perfectArenas: ArenaId[];
  };
  activeRun?: ActiveRunState;
  activeDefenseRun?: ActiveDefenseRun;
  defense: DefenseSaveStats;
  booksmith: BooksmithProgress;
  rogue: RogueRunStats;
  home: HomeSaveState;
  settings: { musicVolume: number; soundVolume: number; language: string; tutorialSeen: boolean; hapticsEnabled?: boolean; effectsQuality?: 'high' | 'low'; };
}

const SAVE_KEY = 'speak-to-fight:save';
const defaultSave = (): GameSave => ({
  saveVersion: 9,
  player: { level: 1, coins: 50, englishXp: 0, hunger: 82, thirst: 74, maxHealth: 100, maxStamina: 100, skillSlots: 3 },
  vocabularyMastery: {},
  sentenceMastery: {},
  unlockedSkills: ['shield', 'sword', 'heal', 'push', 'help'],
  equippedSkills: ['shield', 'sword', 'heal'],
  selectedArenaId: 'neon-shrine',
  commandBlock: { bestScore: 0, bestCombo: 0, clearedArenas: [], perfectArenas: [] },
  defense: {
    bestWave: 0,
    wins: 0,
    totalKills: 0,
    unlockedModules: [...DEFAULT_DEFENSE_UNLOCKED],
    selectedLoadout: [...DEFAULT_DEFENSE_LOADOUT],
    formulas: DEFAULT_DEFENSE_LOADOUT.map((moduleId) => ({ moduleId })),
  },
  booksmith: { schemaVersion: 1, vitalityLevel: 0, manaPoolLevel: 0, manaRegenLevel: 0, unlockedRunes: [] },
  rogue: { bestRoomsCleared: 0, completedRuns: 0, deaths: 0, bossesDefeated: 0, bestVoiceGates: 0 },
  home: createDefaultHomeState(),
  settings: { musicVolume: 0.7, soundVolume: 0.8, language: 'zh-CN', tutorialSeen: false, hapticsEnabled: true, effectsQuality: 'high' },
});

export class SaveManager {
  static load(): GameSave {
    try {
      const raw = localStorage.getItem(SAVE_KEY); if (!raw) return defaultSave();
      const parsed: unknown = JSON.parse(raw); if (!parsed || typeof parsed !== 'object') throw new Error('存档格式无效');
      const record = parsed as Record<string, unknown>;
      const migrated = this.migrate(record);
      if (record.saveVersion !== 9) this.save(migrated);
      return migrated;
    } catch (error) { console.warn('读取存档失败，已使用默认存档。', error); return defaultSave(); }
  }
  static save(data: GameSave): boolean { try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch (error) { console.error('保存游戏失败。', error); return false; } }
  static reset(): GameSave { const save = defaultSave(); this.save(save); return save; }
  private static migrate(value: Record<string, unknown>): GameSave {
    const defaults = defaultSave(); const player = value.player && typeof value.player === 'object' ? value.player as Record<string, unknown> : {};
    const arenaIds: readonly ArenaId[] = ['neon-shrine', 'moon-bamboo', 'cyber-market', 'sunrise-kitchen', 'cozy-study', 'metro-commute'];
    const selectedArenaId = typeof value.selectedArenaId === 'string' && arenaIds.includes(value.selectedArenaId as ArenaId)
      ? value.selectedArenaId as ArenaId
      : 'neon-shrine';
    const storedUnlocked = Array.isArray(value.unlockedSkills)
      ? value.unlockedSkills.filter((item): item is string => typeof item === 'string')
      : defaults.unlockedSkills;
    const unlockedSkills = [...new Set([...storedUnlocked, 'help'])];
    const storedCommandBlock = value.commandBlock && typeof value.commandBlock === 'object'
      ? value.commandBlock as Record<string, unknown>
      : {};
    const validArenaList = (candidate: unknown): ArenaId[] => Array.isArray(candidate)
      ? [...new Set(candidate.filter((item): item is ArenaId => typeof item === 'string' && arenaIds.includes(item as ArenaId)))]
      : [];
    const commandBlock = {
      bestScore: typeof storedCommandBlock.bestScore === 'number' ? Math.max(0, Math.round(storedCommandBlock.bestScore)) : 0,
      bestCombo: typeof storedCommandBlock.bestCombo === 'number' ? Math.max(0, Math.round(storedCommandBlock.bestCombo)) : 0,
      clearedArenas: validArenaList(storedCommandBlock.clearedArenas),
      perfectArenas: validArenaList(storedCommandBlock.perfectArenas),
    };
    const storedRogue = value.rogue && typeof value.rogue === 'object' ? value.rogue as Record<string, unknown> : {};
    const count = (candidate: unknown): number => typeof candidate === 'number' && Number.isFinite(candidate) ? Math.max(0, Math.round(candidate)) : 0;
    const rogue: RogueRunStats = {
      bestRoomsCleared: count(storedRogue.bestRoomsCleared),
      completedRuns: count(storedRogue.completedRuns),
      deaths: count(storedRogue.deaths),
      bossesDefeated: count(storedRogue.bossesDefeated),
      bestVoiceGates: count(storedRogue.bestVoiceGates),
    };
    const oldRun = this.activeRun(value.activeRun, selectedArenaId, defaults);
    const oldVersion = typeof value.saveVersion === 'number' ? value.saveVersion : 2;
    if (oldVersion < 8 && oldRun) player.coins = count(player.coins ?? defaults.player.coins) + Math.floor(oldRun.runGold * .3);
    const storedDefense = value.defense && typeof value.defense === 'object' ? value.defense as Record<string, unknown> : {};
    const validModuleIds = new Set(DEFENSE_MODULES.map((module) => module.id));
    const runeIds: readonly FormulaRuneId[] = ['fortify', 'efficient', 'amplify', 'rapid'];
    const storedBooksmith = value.booksmith && typeof value.booksmith === 'object'
      ? value.booksmith as Record<string, unknown>
      : {};
    const booksmith: BooksmithProgress = {
      schemaVersion: 1,
      vitalityLevel: Math.min(5, count(storedBooksmith.vitalityLevel)),
      manaPoolLevel: Math.min(5, count(storedBooksmith.manaPoolLevel)),
      manaRegenLevel: Math.min(4, count(storedBooksmith.manaRegenLevel)),
      unlockedRunes: Array.isArray(storedBooksmith.unlockedRunes)
        ? [...new Set(storedBooksmith.unlockedRunes.filter((item): item is FormulaRuneId =>
          typeof item === 'string' && runeIds.includes(item as FormulaRuneId)))]
        : [],
    };
    const moduleList = (candidate: unknown, fallback: readonly string[]): string[] => {
      const filtered = Array.isArray(candidate)
        ? candidate
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item === 'food' ? 'stone' : item)
          .filter((item) => validModuleIds.has(item))
        : [...fallback];
      return [...new Set(filtered)];
    };
    const mappedUnlocked = [...new Set([
      ...STARTER_MATERIAL_IDS,
      ...moduleList(storedDefense.unlockedModules, defaults.defense.unlockedModules),
    ])];
    const storedLoadout = moduleList(storedDefense.selectedLoadout, defaults.defense.selectedLoadout)
      .filter((id) => mappedUnlocked.includes(id));
    const selectedLoadout = [
      ...STARTER_MATERIAL_IDS,
      ...storedLoadout.filter((id) => !STARTER_MATERIAL_IDS.includes(id as typeof STARTER_MATERIAL_IDS[number])),
    ].slice(0, 8);
    const formulas = this.formulas(storedDefense.formulas, selectedLoadout, validModuleIds, booksmith.unlockedRunes);
    const defense: DefenseSaveStats = {
      bestWave: Math.min(8, count(storedDefense.bestWave)),
      wins: count(storedDefense.wins),
      totalKills: count(storedDefense.totalKills),
      unlockedModules: mappedUnlocked,
      selectedLoadout: selectedLoadout.length ? selectedLoadout : [...DEFAULT_DEFENSE_LOADOUT],
      formulas,
    };
    defense.formulas = normalizeFormulas(defense.formulas, defense.selectedLoadout);
    const migratedPlayer = { ...defaults.player, ...player };
    return {
      ...defaults,
      ...value,
      saveVersion: 9,
      selectedArenaId,
      player: migratedPlayer,
      vocabularyMastery: this.record(value.vocabularyMastery),
      sentenceMastery: this.record(value.sentenceMastery),
      unlockedSkills,
      equippedSkills: Array.isArray(value.equippedSkills) ? value.equippedSkills.filter((item): item is string => typeof item === 'string') : defaults.equippedSkills,
      commandBlock,
      activeRun: oldVersion < 8 ? undefined : oldRun,
      activeDefenseRun: this.activeDefenseRun(
        value.activeDefenseRun,
        defense.selectedLoadout,
        defense.formulas,
        booksmith,
      ),
      defense,
      booksmith,
      rogue,
      home: migrateHomeState(value.home),
      settings: { ...defaults.settings, ...(value.settings && typeof value.settings === 'object' ? value.settings : {}) },
    };
  }
  private static activeDefenseRun(
    value: unknown,
    fallbackLoadout: string[],
    fallbackFormulas: DefenseFormula[],
    booksmith: BooksmithProgress,
  ): ActiveDefenseRun | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const record = value as Record<string, unknown>;
    if (typeof record.seed !== 'string' || !record.seed.trim()) return undefined;
    const validModuleIds = new Set(DEFENSE_MODULES.map((module) => module.id));
    const number = (candidate: unknown, fallback: number, min: number, max: number): number =>
      typeof candidate === 'number' && Number.isFinite(candidate) ? Math.min(max, Math.max(min, candidate)) : fallback;
    const modules: DefenseModuleState[] = Array.isArray(record.modules)
      ? record.modules.flatMap((candidate) => {
        if (!candidate || typeof candidate !== 'object') return [];
        const state = candidate as Record<string, unknown>;
        if (typeof state.moduleId !== 'string') return [];
        const moduleId = state.moduleId === 'food' ? 'stone' : state.moduleId;
        if (!validModuleIds.has(moduleId)) return [];
        return [{
          instanceId: typeof state.instanceId === 'string' ? state.instanceId : crypto.randomUUID(),
          moduleId,
          gridX: Math.round(number(state.gridX, 0, 0, 60)),
          gridY: Math.round(number(state.gridY, 0, 0, 1)),
          level: Math.round(number(state.level, 1, 1, 3)) as 1 | 2 | 3,
          health: number(state.health, 1, 1, 5000),
          investedInk: Math.round(number(state.investedInk, 0, 0, 99999)),
          runeId: typeof state.runeId === 'string' && booksmith.unlockedRunes.includes(state.runeId as FormulaRuneId)
            ? state.runeId as FormulaRuneId
            : undefined,
        }];
      }).slice(0, 24)
      : [];
    const loadout = Array.isArray(record.selectedLoadout)
      ? [...new Set(record.selectedLoadout
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item === 'food' ? 'stone' : item)
        .filter((item) => validModuleIds.has(item)))].slice(0, 8)
      : fallbackLoadout;
    const formulas = this.formulas(record.formulas, loadout, validModuleIds, booksmith.unlockedRunes);
    const scrollIds: readonly DefenseScrollId[] = ['mana', 'repair', 'ward', 'revive'];
    const storedScrolls = record.scrolls && typeof record.scrolls === 'object'
      ? record.scrolls as Record<string, unknown>
      : {};
    const scrolls = Object.fromEntries(scrollIds.map((id) => [
      id,
      Math.round(number(storedScrolls[id], 0, 0, 3)),
    ])) as Record<DefenseScrollId, number>;
    const phases = ['preparation', 'assault', 'victory', 'defeat'] as const;
    return {
      schemaVersion: 1,
      seed: record.seed,
      wave: Math.round(number(record.wave, 1, 1, 8)),
      phase: typeof record.phase === 'string' && phases.includes(record.phase as typeof phases[number]) ? record.phase as ActiveDefenseRun['phase'] : 'preparation',
      coreHealth: number(record.coreHealth, 1200, 0, 1200),
      ink: number(record.ink, 240, 0, 500 + booksmith.manaPoolLevel * 40),
      gold: Math.round(number(record.gold, 0, 0, 999999)),
      playerHealth: number(record.playerHealth, 100, 0, 500),
      selectedLoadout: loadout.length ? loadout : fallbackLoadout,
      formulas: normalizeFormulas(formulas.length ? formulas : fallbackFormulas, loadout.length ? loadout : fallbackLoadout),
      scrolls,
      merchantWard: number(record.merchantWard, 0, 0, 2000),
      reviveReady: record.reviveReady === true,
      modules,
    };
  }
  private static formulas(
    value: unknown,
    loadout: readonly string[],
    validModuleIds: ReadonlySet<string>,
    unlockedRunes: readonly FormulaRuneId[],
  ): DefenseFormula[] {
    const stored = Array.isArray(value)
      ? value.flatMap((candidate) => {
        if (!candidate || typeof candidate !== 'object') return [];
        const record = candidate as Record<string, unknown>;
        if (typeof record.moduleId !== 'string') return [];
        const moduleId = record.moduleId === 'food' ? 'stone' : record.moduleId;
        if (!validModuleIds.has(moduleId)) return [];
        const runeId = typeof record.runeId === 'string' && unlockedRunes.includes(record.runeId as FormulaRuneId)
          ? record.runeId as FormulaRuneId
          : undefined;
        return [{ moduleId, runeId }];
      })
      : [];
    return normalizeFormulas(stored, loadout);
  }
  private static activeRun(value: unknown, fallbackArena: ArenaId, defaults: GameSave): ActiveRunState | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const record = value as Record<string, unknown>;
    if (typeof record.seed !== 'string' || !record.seed.trim()) return undefined;
    const arenaIds: readonly ArenaId[] = ['neon-shrine', 'moon-bamboo', 'cyber-market', 'sunrise-kitchen', 'cozy-study', 'metro-commute'];
    const biomeId = typeof record.biomeId === 'string' && arenaIds.includes(record.biomeId as ArenaId) ? record.biomeId as ArenaId : fallbackArena;
    const number = (candidate: unknown, fallback: number, min: number, max: number): number => typeof candidate === 'number' && Number.isFinite(candidate) ? Math.min(max, Math.max(min, candidate)) : fallback;
    return {
      schemaVersion: 1,
      seed: record.seed,
      biomeId,
      lastClearedRoomIndex: Math.round(number(record.lastClearedRoomIndex, -1, -1, 6)),
      health: number(record.health, defaults.player.maxHealth, 1, defaults.player.maxHealth + 100),
      stamina: number(record.stamina, defaults.player.maxStamina, 0, defaults.player.maxStamina + 100),
      runGold: Math.round(number(record.runGold, 0, 0, 999999)),
      equippedSkills: Array.isArray(record.equippedSkills) ? record.equippedSkills.filter((entry): entry is string => typeof entry === 'string') : [...defaults.equippedSkills],
      temporaryBuffs: Array.isArray(record.temporaryBuffs) ? record.temporaryBuffs.filter((entry): entry is string => typeof entry === 'string') : [],
      purchasedOfferIds: Array.isArray(record.purchasedOfferIds) ? record.purchasedOfferIds.filter((entry): entry is string => typeof entry === 'string') : [],
      startedAt: number(record.startedAt, Date.now(), 0, Number.MAX_SAFE_INTEGER),
    };
  }
  private static record(value: unknown): Record<string, number> { if (!value || typeof value !== 'object') return {}; return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number')); }
}
