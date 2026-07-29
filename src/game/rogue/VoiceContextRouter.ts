import type { GameplayCommand, GameplayIntent } from '../../language/GameplayCommand';
import type { RunVoiceContext } from './RogueTypes';

export interface VoiceRouteResult {
  accepted: boolean;
  context: RunVoiceContext;
  reason?: 'intent-not-allowed' | 'item-not-allowed' | 'npc-action-not-allowed';
}

const npcActionFrom = (command: GameplayCommand): string => {
  const text = command.normalizedTranscript;
  if (/(heal|doctor|recover|restore|治疗|恢复)/.test(text)) return 'heal';
  if (/(buy|shop|purchase|商店|购买)/.test(text)) return 'buy';
  if (/(bank|save|deposit|存入|结算)/.test(text)) return 'bank';
  if (/(equip|skill|spell|装备|技能|言灵)/.test(text)) return 'equip';
  if (/(archive|mastery|progress|档案|掌握)/.test(text)) return 'archive';
  return 'unknown';
};

const intentAllowed = (intent: GameplayIntent, allowed: readonly GameplayIntent[]): boolean => (
  intent !== 'UNKNOWN' && allowed.includes(intent)
);

export class VoiceContextRouter {
  private freeCombat: RunVoiceContext = { type: 'free-combat', allowedItems: [] };
  private roomGate?: Extract<RunVoiceContext, { type: 'room-gate' }>;
  private npc?: Extract<RunVoiceContext, { type: 'npc' }>;
  private boss?: Extract<RunVoiceContext, { type: 'boss-challenge' }>;

  setFreeCombat(allowedItems: string[]): void {
    this.freeCombat = { type: 'free-combat', allowedItems: [...allowedItems] };
  }

  setRoomGate(context?: Extract<RunVoiceContext, { type: 'room-gate' }>): void {
    this.roomGate = context;
  }

  setNpc(context?: Extract<RunVoiceContext, { type: 'npc' }>): void {
    this.npc = context;
  }

  setBoss(context?: Extract<RunVoiceContext, { type: 'boss-challenge' }>): void {
    this.boss = context;
  }

  get active(): RunVoiceContext {
    return this.npc ?? this.boss ?? this.roomGate ?? this.freeCombat;
  }

  route(command: GameplayCommand): VoiceRouteResult {
    const context = this.active;
    if (context.type === 'npc') {
      return context.allowedActions.includes(npcActionFrom(command))
        ? { accepted: true, context }
        : { accepted: false, context, reason: 'npc-action-not-allowed' };
    }
    if (context.type === 'free-combat') {
      if (command.intent === 'SUMMON_WRONG_ITEM') return { accepted: true, context };
      if (!command.itemId || context.allowedItems.includes(command.itemId)) return { accepted: command.intent !== 'UNKNOWN', context };
      return { accepted: false, context, reason: 'item-not-allowed' };
    }
    if (!intentAllowed(command.intent, context.allowedIntents)) {
      return { accepted: false, context, reason: 'intent-not-allowed' };
    }
    if (command.itemId && !context.allowedItems.includes(command.itemId)) {
      return { accepted: false, context, reason: 'item-not-allowed' };
    }
    return { accepted: true, context };
  }
}
