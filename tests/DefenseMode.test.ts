import { describe, expect, it } from 'vitest';
import {
  actionCost,
  DEFAULT_DEFENSE_UNLOCKED,
  DEFENSE_MODULES,
  effectiveMaxHealth,
  removeRefund,
} from '../src/game/defense/DefenseModules';
import {
  maxMana,
  purchaseRune,
  purchaseScroll,
  purchaseUpgrade,
  purchaseWord,
  runeCooldownMultiplier,
  runeEffectMultiplier,
  runePlacementCostMultiplier,
  setFormulaRune,
  startingMana,
  WORD_OFFERS,
} from '../src/game/defense/BooksmithSystem';
import {
  DEFENSE_CORE_X,
  snapWorldXToGrid,
  validatePlacement,
} from '../src/game/defense/DefenseGrid';
import { resolveDefenseSpell } from '../src/game/defense/DefenseSpellResolver';
import type { ActiveDefenseRun, DefenseModuleState } from '../src/game/defense/DefenseTypes';
import { DEFENSE_WAVES, requiresManualReady } from '../src/game/defense/DefenseWaves';
import type { GameSave } from '../src/storage/SaveManager';

describe('defense module catalog and economy', () => {
  it('defines fifteen unique modules and effects', () => {
    expect(DEFENSE_MODULES).toHaveLength(15);
    expect(new Set(DEFENSE_MODULES.map((module) => module.id)).size).toBe(15);
    expect(new Set(DEFENSE_MODULES.map((module) => module.effectId)).size).toBe(15);
    expect(DEFENSE_MODULES.every((module) => module.spellTemplates.place === module.word)).toBe(true);
  });

  it('starts with three stackable material blocks with distinct durability', () => {
    const wood = DEFENSE_MODULES.find((module) => module.id === 'wood')!;
    const stone = DEFENSE_MODULES.find((module) => module.id === 'stone')!;
    const iron = DEFENSE_MODULES.find((module) => module.id === 'iron')!;
    expect([wood, stone, iron].every((module) => module.stackable && module.category === 'barrier')).toBe(true);
    expect([wood, stone, iron].every((module) => module.textureKey && module.assetPath?.endsWith('.webp'))).toBe(true);
    expect(wood.maxHealth).toBeLessThan(stone.maxHealth);
    expect(stone.maxHealth).toBeLessThan(iron.maxHealth);
  });

  it('gives new players exactly the planned eight permanent words', () => {
    expect(DEFAULT_DEFENSE_UNLOCKED).toEqual(['wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin']);
    expect(WORD_OFFERS.map((offer) => offer.id)).toEqual(['door', 'bell', 'lantern', 'bamboo', 'statue', 'lamp', 'clock']);
  });

  it('applies assault cost, upgrade health and phase refunds', () => {
    const shield = DEFENSE_MODULES.find((module) => module.id === 'shield')!;
    expect(actionCost(shield, 'place', 1, true)).toBe(Math.ceil(shield.baseCost * 1.5));
    expect(actionCost(shield, 'upgrade', 1, false)).toBe(Math.ceil(shield.baseCost * .75));
    expect(effectiveMaxHealth(shield, 2)).toBe(Math.round(shield.maxHealth * 1.35));
    const state: DefenseModuleState = { instanceId: 'one', moduleId: 'shield', gridX: 10, gridY: 0, level: 1, health: 100, investedInk: 100 };
    expect(removeRefund(state, false)).toBe(50);
    expect(removeRefund(state, true)).toBe(25);
  });

  it('applies permanent rune multipliers without changing unruned modules', () => {
    const shield = DEFENSE_MODULES.find((module) => module.id === 'shield')!;
    expect(effectiveMaxHealth(shield, 1, 'fortify')).toBe(Math.round(shield.maxHealth * 1.25));
    expect(runePlacementCostMultiplier('efficient')).toBe(.85);
    expect(runeEffectMultiplier('amplify')).toBe(1.2);
    expect(runeCooldownMultiplier('rapid')).toBe(.82);
    expect(effectiveMaxHealth(shield, 1)).toBe(shield.maxHealth);
  });
});

describe('booksmith purchases and formulas', () => {
  const makeSave = (): GameSave => ({
    player: { coins: 500, maxHealth: 100 },
    defense: {
      unlockedModules: ['wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin'],
      selectedLoadout: ['wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin'],
      formulas: ['wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin'].map((moduleId) => ({ moduleId })),
    },
    booksmith: { schemaVersion: 1, vitalityLevel: 0, manaPoolLevel: 0, manaRegenLevel: 0, unlockedRunes: [] },
  } as unknown as GameSave);

  const makeRun = (): ActiveDefenseRun => ({
    schemaVersion: 1 as const,
    seed: 'shop-test',
    wave: 1,
    phase: 'preparation' as const,
    coreHealth: 1200,
    ink: 240,
    gold: 200,
    playerHealth: 100,
    selectedLoadout: ['wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin'],
    formulas: ['wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin'].map((moduleId) => ({ moduleId })),
    scrolls: { mana: 0, repair: 0, ward: 0, revive: 0 },
    merchantWard: 0,
    reviveReady: false,
    modules: [],
  });

  it('charges permanent coins once for words and runes', () => {
    const save = makeSave();
    expect(purchaseWord(save, 'door').success).toBe(true);
    expect(save.player.coins).toBe(460);
    expect(purchaseWord(save, 'door').success).toBe(false);
    expect(save.player.coins).toBe(460);
    expect(purchaseRune(save, 'fortify').success).toBe(true);
    expect(save.player.coins).toBe(380);
  });

  it('updates permanent attributes and current-run resources immediately', () => {
    const save = makeSave();
    const run = makeRun();
    expect(purchaseUpgrade(save, run, 'vitality').success).toBe(true);
    expect(save.player.maxHealth).toBe(110);
    expect(run.playerHealth).toBe(110);
    expect(purchaseUpgrade(save, run, 'manaPool').success).toBe(true);
    expect(maxMana(save)).toBe(540);
    expect(startingMana(save)).toBe(260);
    expect(run.ink).toBe(260);
  });

  it('caps scroll inventory at three and uses only run gold', () => {
    const run = makeRun();
    expect(purchaseScroll(run, 'ward').success).toBe(true);
    expect(purchaseScroll(run, 'ward').success).toBe(true);
    expect(purchaseScroll(run, 'ward').success).toBe(true);
    expect(purchaseScroll(run, 'ward').success).toBe(false);
    expect(run.scrolls.ward).toBe(3);
    expect(run.gold).toBe(65);
  });

  it('requires rune ownership and writes the formula without mutating module instances', () => {
    const save = makeSave();
    const run = makeRun();
    run.modules.push({ instanceId: 'old', moduleId: 'stone', gridX: 3, gridY: 0, level: 1, health: 260, investedInk: 18 });
    expect(setFormulaRune(save, run, 1, 'fortify').success).toBe(false);
    save.booksmith.unlockedRunes.push('fortify');
    expect(setFormulaRune(save, run, 1, 'fortify').success).toBe(true);
    expect(run.formulas[1].runeId).toBe('fortify');
    expect(run.modules[0].runeId).toBeUndefined();
  });
});

describe('single-word defense spell resolver', () => {
  const loadout = ['shield', 'sword', 'apple'];

  it('arms placement from a spoken object word and keeps maintenance commands available', () => {
    expect(resolveDefenseSpell('Shield.', loadout)).toMatchObject({ action: 'place', moduleId: 'shield' });
    expect(resolveDefenseSpell('Repair this shield.', loadout)).toMatchObject({ action: 'repair', moduleId: 'shield' });
    expect(resolveDefenseSpell('Upgrade this apple.', loadout)).toMatchObject({ action: 'upgrade', moduleId: 'apple' });
    expect(resolveDefenseSpell('Remove this sword.', loadout)).toMatchObject({ action: 'remove', moduleId: 'sword' });
    expect(resolveDefenseSpell('Start.', loadout)).toMatchObject({ action: 'start-wave' });
  });

  it('accepts material names with an optional block suffix', () => {
    const materials = ['wood', 'stone', 'iron'];
    expect(resolveDefenseSpell('wood', materials)).toMatchObject({ action: 'place', moduleId: 'wood' });
    expect(resolveDefenseSpell('stone block', materials)).toMatchObject({ action: 'place', moduleId: 'stone' });
    expect(resolveDefenseSpell('Repair this stone block.', materials)).toMatchObject({ action: 'repair', moduleId: 'stone' });
    expect(resolveDefenseSpell('Upgrade this iron block.', materials)).toMatchObject({ action: 'upgrade', moduleId: 'iron' });
  });

  it('rejects fragments, multiple targets and pages outside the loadout', () => {
    expect(resolveDefenseSpell('place shield', loadout)).toBeUndefined();
    expect(resolveDefenseSpell('shield sword', loadout)).toBeUndefined();
    expect(resolveDefenseSpell('coin', loadout)).toBeUndefined();
  });
});

describe('invisible defense grid', () => {
  const shield = DEFENSE_MODULES.find((module) => module.id === 'shield')!;

  it('snaps to 64px cells and rejects core and out-of-range placement', () => {
    expect(snapWorldXToGrid(641)).toBe(10);
    expect(validatePlacement(shield, DEFENSE_CORE_X / 64, 0, DEFENSE_CORE_X, []).valid).toBe(false);
    expect(validatePlacement(shield, 10, 0, 2000, []).reason).toContain('720px');
  });

  it('requires complete support and prevents a third layer', () => {
    const base: DefenseModuleState = { instanceId: 'base', moduleId: 'shield', gridX: 10, gridY: 0, level: 1, health: 100, investedInk: 34 };
    expect(validatePlacement(shield, 10, 1, 900, [base]).valid).toBe(true);
    expect(validatePlacement(shield, 10, 2, 900, [base]).valid).toBe(false);
    expect(validatePlacement(shield, 10, 0, 900, [base]).valid).toBe(false);
  });
});

describe('eight defense waves', () => {
  it('keeps the first assault locked until the player presses READY', () => {
    expect(requiresManualReady(1)).toBe(true);
    expect(requiresManualReady(2)).toBe(false);
  });

  it('ends with a bilateral boss assault and respects enemy caps per wave', () => {
    expect(DEFENSE_WAVES).toHaveLength(8);
    expect(DEFENSE_WAVES.every((wave) => wave.spawns.length <= 35)).toBe(true);
    const bosses = DEFENSE_WAVES[7].spawns.filter((spawn) => spawn.kind === 'boss');
    expect(bosses).toHaveLength(2);
    expect(new Set(bosses.map((spawn) => spawn.side))).toEqual(new Set(['left', 'right']));
  });
});
