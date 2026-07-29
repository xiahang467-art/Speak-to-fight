import { describe, expect, it } from 'vitest';
import type { GameplayCommand } from '../src/language/GameplayCommand';
import { bankRunGold, settleRunDeath, settleRunVictory, spendRunGold } from '../src/game/rogue/RunEconomy';
import { generateRun, roomAtX, validateRunReachability } from '../src/game/rogue/RunGenerator';
import type { ActiveRunState } from '../src/game/rogue/RogueTypes';
import { resolveCommandRoomWord } from '../src/game/rogue/RoomChallengeResolver';
import { resolveNpcAction } from '../src/game/rogue/NpcActionResolver';
import { VoiceContextRouter } from '../src/game/rogue/VoiceContextRouter';

const activeRun = (runGold = 100): ActiveRunState => ({
  schemaVersion: 1,
  seed: 'test-seed',
  biomeId: 'neon-shrine',
  lastClearedRoomIndex: -1,
  health: 100,
  stamina: 100,
  runGold,
  equippedSkills: ['shield'],
  temporaryBuffs: [],
  purchasedOfferIds: [],
  startedAt: 1,
});

const command = (intent: GameplayCommand['intent'], itemId?: string, text = ''): GameplayCommand => ({
  intent,
  itemId,
  rawTranscript: text,
  normalizedTranscript: text.toLowerCase(),
  confidence: 1,
  languageScore: 90,
});

describe('rogue run generation', () => {
  it('is deterministic and creates the required seven-room route', () => {
    const first = generateRun('stable-seed');
    const second = generateRun('stable-seed');
    expect(first).toEqual(second);
    expect(first.rooms.map((room) => room.type)).toEqual([
      'start', 'language', 'combat', 'command', 'safe', 'elite', 'boss',
    ]);
    expect(first.worldWidth).toBeGreaterThanOrEqual(8000);
    expect(first.worldWidth).toBeLessThanOrEqual(10000);
    expect(validateRunReachability(first)).toEqual({ valid: true, errors: [] });
  });

  it('maps world positions to their generated room', () => {
    const run = generateRun('room-lookup');
    run.rooms.forEach((room) => {
      expect(roomAtX(run, room.startX + room.width / 2).index).toBe(room.index);
    });
    expect(roomAtX(run, run.worldWidth + 100).type).toBe('boss');
  });
});

describe('rogue economy', () => {
  it('spends and banks run gold without duplicating currency', () => {
    const state = activeRun(80);
    expect(spendRunGold(state, 30)).toBe(true);
    expect(state.runGold).toBe(50);
    expect(spendRunGold(state, 60)).toBe(false);
    const banked = bankRunGold(state, 12);
    expect(banked).toEqual({ runGold: 0, permanentCoins: 62, transferred: 50 });
    expect(state.runGold).toBe(0);
  });

  it('keeps 30 percent on death and all currency on victory', () => {
    const deathState = activeRun(99);
    expect(settleRunDeath(deathState, 10)).toEqual({
      runGold: 0,
      permanentCoins: 39,
      transferred: 29,
    });
    const victoryState = activeRun(99);
    expect(settleRunVictory(victoryState, 10)).toEqual({
      runGold: 0,
      permanentCoins: 109,
      transferred: 99,
    });
  });
});

describe('run voice context routing', () => {
  it('accepts one complete spoken word only in command rooms', () => {
    const run = generateRun('stable-seed');
    const commandRoom = run.rooms.find((room) => room.type === 'command');
    const languageRoom = run.rooms.find((room) => room.type === 'language');
    const speech = (transcript: string) => ({
      transcript,
      alternatives: [],
      confidence: .9,
      language: 'en-US',
      durationMs: 120,
      provider: 'browser' as const,
    });
    const target = commandRoom?.challenge?.targetWord ?? '';
    expect(resolveCommandRoomWord(speech(target.toUpperCase()), commandRoom)?.itemId).toBe(commandRoom?.challenge?.itemId);
    expect(resolveCommandRoomWord(speech(target.slice(0, -1)), commandRoom)).toBeUndefined();
    expect(resolveCommandRoomWord(speech(`please ${target}`), commandRoom)).toBeUndefined();
    expect(resolveCommandRoomWord(speech(languageRoom?.challenge?.targetWord ?? ''), languageRoom)).toBeUndefined();
  });

  it('enforces the active room allowlist', () => {
    const router = new VoiceContextRouter();
    router.setFreeCombat(['shield', 'heal']);
    expect(router.route(command('SUMMON_EQUIPMENT', 'shield')).accepted).toBe(true);
    expect(router.route(command('SUMMON_EQUIPMENT', 'sword')).reason).toBe('item-not-allowed');
    router.setRoomGate({
      type: 'room-gate',
      gateId: 'gate',
      allowedIntents: ['OPEN_OBJECT'],
      allowedItems: ['gate'],
    });
    expect(router.route(command('OPEN_OBJECT', 'gate')).accepted).toBe(true);
    expect(router.route(command('USE_OBJECT', 'gate')).reason).toBe('intent-not-allowed');
  });

  it('prioritizes npc over boss, room gate and free combat', () => {
    const router = new VoiceContextRouter();
    router.setRoomGate({ type: 'room-gate', gateId: 'gate', allowedIntents: ['OPEN_OBJECT'], allowedItems: ['gate'] });
    router.setBoss({ type: 'boss-challenge', phase: 2, promptId: 'shield', allowedIntents: ['SUMMON_EQUIPMENT'], allowedItems: ['shield'] });
    expect(router.active.type).toBe('boss-challenge');
    router.setNpc({ type: 'npc', entityId: 'merchant', allowedActions: ['buy'] });
    expect(router.active.type).toBe('npc');
    expect(router.route(command('UNKNOWN', undefined, 'Buy this item')).accepted).toBe(true);
    router.setNpc(undefined);
    expect(router.active.type).toBe('boss-challenge');
  });

  it('resolves precise npc services instead of selecting the first option', () => {
    expect(resolveNpcAction('recover my stamina', 'doctor', [])).toBe('recover');
    expect(resolveNpcAction('upgrade max health', 'doctor', [])).toBe('upgrade');
    expect(resolveNpcAction('buy the speed charm', 'merchant', [])).toBe('buy:speed');
    expect(resolveNpcAction('buy food', 'merchant', [])).toBe('buy:food');
    expect(resolveNpcAction('equip sword', 'booksmith', ['shield', 'sword'])).toBe('equip:sword');
    expect(resolveNpcAction('buy something', 'merchant', [])).toBeUndefined();
  });

  it('allows bounded confusable-word summons to reach the failure effect', () => {
    const router = new VoiceContextRouter();
    router.setFreeCombat(['shield']);
    expect(router.route(command('SUMMON_WRONG_ITEM', 'ship')).accepted).toBe(true);
  });
});
