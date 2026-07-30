import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import type { SpeechResult } from '../src/voice/SpeechProvider';
import {
  getStructureDefinition, getTowerDefenseArena, isResourceKind, isStructureKind,
} from '../src/game/tower-defense/TowerDefenseContent';
import { ResourceEconomy } from '../src/game/tower-defense/ResourceEconomy';
import {
  TowerDefenseIntentResolver, languageScoreToMultiplier,
} from '../src/game/tower-defense/TowerDefenseIntentResolver';
import { WaveController } from '../src/game/tower-defense/WaveController';

const speech = (transcript: string, provider = 'browser'): SpeechResult => ({
  transcript, alternatives: [], confidence: 0.9, language: 'en-US', durationMs: 0, provider,
});

describe('tower defense content', () => {
  it('narrows a plain string to a structure/resource kind only for known ids', () => {
    expect(isStructureKind('wall')).toBe(true);
    expect(isStructureKind('watchtower')).toBe(true);
    expect(isStructureKind('wood')).toBe(false);
    expect(isResourceKind('wood')).toBe(true);
    expect(isResourceKind('wall')).toBe(false);
  });

  it('falls back to the first arena for an unknown or missing id', () => {
    expect(getTowerDefenseArena(undefined).id).toBe('workshop');
    expect(getTowerDefenseArena('not-a-real-arena').id).toBe('workshop');
  });

  it('gives the wall a movement-blocking collider and the watchtower ranged damage', () => {
    expect(getStructureDefinition('wall').blocksMovement).toBe(true);
    expect(getStructureDefinition('wall').damagePerSecond).toBe(0);
    expect(getStructureDefinition('watchtower').blocksMovement).toBe(false);
    expect(getStructureDefinition('watchtower').damagePerSecond).toBeGreaterThan(0);
  });
});

describe('tower defense intent resolver', () => {
  const resolver = new TowerDefenseIntentResolver();

  it('resolves a bare noun to the matching build/gather intent', () => {
    expect(resolver.resolve(speech('wall'))).toMatchObject({ intent: 'BUILD_STRUCTURE', itemId: 'wall' });
    expect(resolver.resolve(speech('tower'))).toMatchObject({ intent: 'BUILD_STRUCTURE', itemId: 'watchtower' });
    expect(resolver.resolve(speech('wood'))).toMatchObject({ intent: 'GATHER_RESOURCE', itemId: 'wood' });
  });

  it('also resolves full, natural sentences carrying the same keywords', () => {
    expect(resolver.resolve(speech('Build a wall here.'))).toMatchObject({ intent: 'BUILD_STRUCTURE', itemId: 'wall' });
    expect(resolver.resolve(speech('I need more wood.'))).toMatchObject({ intent: 'GATHER_RESOURCE', itemId: 'wood' });
  });

  it('scores a complete sentence higher than a bare keyword (the "expressing something matters" lever)', () => {
    const bare = resolver.resolve(speech('wood'));
    const sentence = resolver.resolve(speech('I need more wood.'));
    expect(sentence.languageScore).toBeGreaterThan(bare.languageScore);
  });

  it('falls back to UNKNOWN for unrelated speech, so the caller can forward it to the AI', () => {
    expect(resolver.resolve(speech('what a nice day')).intent).toBe('UNKNOWN');
  });
});

describe('languageScoreToMultiplier', () => {
  it('clamps to a sane range and is monotonically increasing', () => {
    expect(languageScoreToMultiplier(0)).toBeCloseTo(0.85);
    expect(languageScoreToMultiplier(100)).toBeCloseTo(1.35);
    expect(languageScoreToMultiplier(-50)).toBeCloseTo(0.85);
    expect(languageScoreToMultiplier(500)).toBeCloseTo(1.35);
    expect(languageScoreToMultiplier(80)).toBeGreaterThan(languageScoreToMultiplier(20));
  });
});

describe('resource economy', () => {
  it('starts from the given stock and gathers more, scaled by language quality', () => {
    const economy = new ResourceEconomy({ wood: 10 });
    expect(economy.amountOf('wood')).toBe(10);
    const poor = economy.gather('wood', 0);
    const good = economy.gather('wood', 100);
    expect(good.amount).toBeGreaterThan(poor.amount);
    expect(economy.amountOf('wood')).toBe(10 + poor.amount + good.amount);
  });

  it('spends only when affordable, and a low language score costs more (not less)', () => {
    const economy = new ResourceEconomy({ wood: 5 });
    expect(economy.canAffordStructure('wall', 100)).toBe(true); // wall costs 5 wood at full price
    const cheap = economy.spendOnStructure('wall', 100);
    expect(cheap.affordable).toBe(true);
    expect(economy.amountOf('wood')).toBe(5 - (cheap.effectiveCost.wood ?? 0)); // full-price cost (5) discounted by the high language score

    const poorEconomy = new ResourceEconomy({ wood: 5 });
    const expensive = poorEconomy.spendOnStructure('wall', 0);
    expect(expensive.effectiveCost.wood).toBeGreaterThan(cheap.effectiveCost.wood ?? 0);
  });

  it('reports a shortfall and does not mutate stock when unaffordable', () => {
    const economy = new ResourceEconomy({ wood: 1 });
    const result = economy.spendOnStructure('watchtower', 0); // watchtower costs 12 wood
    expect(result.affordable).toBe(false);
    expect(result.shortfall?.wood).toBeGreaterThan(0);
    expect(economy.amountOf('wood')).toBe(1);
  });
});

describe('wave controller', () => {
  it('walks a single-wave run through prep -> combat -> victory', () => {
    const waves = new WaveController([{ index: 0, enemyCount: 2, prepMs: 1000 }]);
    waves.startPrep(0);
    expect(waves.isPrep).toBe(true);
    expect(waves.tick(500)).toBe('idle'); // still prepping
    expect(waves.tick(1100)).toBe('wave-started');
    expect(waves.isCombat).toBe(true);
    expect(waves.enemyDefeated(1200)).toBe('combat-continues');
    expect(waves.enemyDefeated(1300)).toBe('run-won');
    expect(waves.isVictory).toBe(true);
  });

  it('advances to the next wave prep after clearing an earlier one', () => {
    const waves = new WaveController([
      { index: 0, enemyCount: 1, prepMs: 500 },
      { index: 1, enemyCount: 1, prepMs: 500 },
    ]);
    waves.startPrep(0);
    waves.tick(600);
    expect(waves.enemyDefeated(700)).toBe('wave-cleared');
    expect(waves.isPrep).toBe(true);
    expect(waves.snapshot.waveIndex).toBe(1);
  });

  it('lets CALL_NEXT_WAVE skip the remaining prep time voluntarily', () => {
    const waves = new WaveController([{ index: 0, enemyCount: 1, prepMs: 10000 }]);
    waves.startPrep(0);
    expect(waves.callNextWaveEarly()).toBe(true);
    expect(waves.isCombat).toBe(true);
    expect(waves.callNextWaveEarly()).toBe(false); // already in combat, nothing to skip
  });

  it('marks defeat explicitly rather than inferring it', () => {
    const waves = new WaveController([{ index: 0, enemyCount: 1, prepMs: 100 }]);
    waves.startPrep(0);
    waves.markDefeat();
    expect(waves.isDefeat).toBe(true);
  });
});
