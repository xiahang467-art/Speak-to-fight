export type DefenseCategory = 'barrier' | 'weapon' | 'trap' | 'support' | 'economy';
export type DefensePhase = 'preparation' | 'assault' | 'victory' | 'defeat';
export type DefenseAction = 'place' | 'repair' | 'upgrade' | 'remove' | 'start-wave';
export type FormulaRuneId = 'fortify' | 'efficient' | 'amplify' | 'rapid';
export type DefenseScrollId = 'mana' | 'repair' | 'ward' | 'revive';

export interface BooksmithProgress {
  schemaVersion: 1;
  vitalityLevel: number;
  manaPoolLevel: number;
  manaRegenLevel: number;
  unlockedRunes: FormulaRuneId[];
}

export interface DefenseFormula {
  moduleId: string;
  runeId?: FormulaRuneId;
}

export interface DefenseModuleDefinition {
  id: string;
  word: string;
  nameZh: string;
  icon: string;
  color: number;
  textureKey?: string;
  assetPath?: string;
  category: DefenseCategory;
  baseCost: number;
  maxHealth: number;
  footprint: { width: number; height: number };
  stackable: boolean;
  spellTemplates: {
    place: string;
    repair: string;
    upgrade: string;
    remove: string;
  };
  effectId: string;
  description: string;
}

export interface DefenseModuleState {
  instanceId: string;
  moduleId: string;
  gridX: number;
  gridY: number;
  level: 1 | 2 | 3;
  health: number;
  investedInk: number;
  runeId?: FormulaRuneId;
}

export interface ActiveDefenseRun {
  schemaVersion: 1;
  seed: string;
  wave: number;
  phase: DefensePhase;
  coreHealth: number;
  ink: number;
  gold: number;
  playerHealth: number;
  selectedLoadout: string[];
  formulas: DefenseFormula[];
  scrolls: Record<DefenseScrollId, number>;
  merchantWard: number;
  reviveReady: boolean;
  modules: DefenseModuleState[];
}

export interface DefenseSpellMatch {
  action: DefenseAction;
  moduleId?: string;
  normalizedText: string;
}

export type DefenseEnemyKind = 'runner' | 'brute' | 'ranged' | 'sapper' | 'boss';

export interface DefenseEnemySpawn {
  kind: DefenseEnemyKind;
  side: 'left' | 'right';
  delayMs: number;
}

export interface DefenseWaveDefinition {
  wave: number;
  spawns: DefenseEnemySpawn[];
}

export interface DefenseSaveStats {
  bestWave: number;
  wins: number;
  totalKills: number;
  unlockedModules: string[];
  selectedLoadout: string[];
  formulas: DefenseFormula[];
}
