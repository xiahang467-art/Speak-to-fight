// Speaking mechanic for tower-defense mode. Deliberately reuses the
// IntentResolver/LanguageEvaluator slot-grammar already proven in BattleScene
// (src/language/IntentResolver.ts) instead of CommandBlock's bare
// word-bump-on-timer SpokenWordResolver — see the plan notes on why: the whole
// point of this mode is that players say something with real communicative
// intent ("I need more wood", "Build a wall here") rather than react to a
// countdown by shouting a memorized noun, and LanguageEvaluator already scores
// complete sentences higher than bare keywords, which the caller can turn into
// a real gameplay reward (see applyLanguageBonus below).
//
// Phase 1 scope: BUILD_STRUCTURE and GATHER_RESOURCE only. Later phases add
// UPGRADE_STRUCTURE / REPAIR_STRUCTURE / RETREAT_TO / CALL_NEXT_WAVE rules here
// — the intents already exist in VoiceVocabulary.GAME_INTENTS so the schema/
// allow-list shape won't need to change again.

import type { SpeechResult } from '../../voice/SpeechProvider';
import type { GameplayCommand, GameplayIntent } from '../../language/GameplayCommand';
import { LanguageEvaluator } from '../../language/LanguageEvaluator';
import { TranscriptNormalizer } from '../../language/TranscriptNormalizer';
import type { ResourceKind, StructureKind } from './TowerDefenseContent';

interface TowerDefenseIntentRule {
  intent: GameplayIntent;
  itemId: StructureKind | ResourceKind;
  keywordGroups: string[][];
}

const rules: TowerDefenseIntentRule[] = [
  { intent: 'BUILD_STRUCTURE', itemId: 'wall', keywordGroups: [
    ['build', 'wall'], ['wall'], ['need', 'wall'], ['put', 'wall'],
  ] },
  { intent: 'BUILD_STRUCTURE', itemId: 'watchtower', keywordGroups: [
    ['build', 'tower'], ['build', 'watchtower'], ['tower'], ['watchtower'], ['need', 'tower'],
  ] },
  { intent: 'GATHER_RESOURCE', itemId: 'wood', keywordGroups: [
    ['gather', 'wood'], ['need', 'wood'], ['wood'], ['more', 'wood'],
  ] },
];

export class TowerDefenseIntentResolver {
  private readonly normalizer = new TranscriptNormalizer();
  private readonly evaluator = new LanguageEvaluator();

  resolve(result: SpeechResult, hintLevel = 0): GameplayCommand {
    const normalized = this.normalizer.normalize(result.transcript);
    const tokens = new Set(normalized.split(' ').filter(Boolean));
    for (const rule of rules) {
      const matched = rule.keywordGroups.find((group) => group.every((word) => tokens.has(word)));
      if (matched) {
        return this.make(result, normalized, rule.intent, rule.itemId, this.evaluator.evaluate(normalized, matched, hintLevel));
      }
    }
    return this.make(result, normalized, 'UNKNOWN', undefined, this.evaluator.evaluate(normalized, [], hintLevel));
  }

  private make(
    result: SpeechResult,
    normalized: string,
    intent: GameplayIntent,
    itemId: string | undefined,
    evaluation: ReturnType<LanguageEvaluator['evaluate']>,
  ): GameplayCommand {
    return {
      intent,
      itemId,
      rawTranscript: result.transcript,
      normalizedTranscript: normalized,
      confidence: result.confidence ?? 0.5,
      languageScore: evaluation.score,
    };
  }
}

/**
 * Turns sentence-completeness (already scored by LanguageEvaluator, 0-100) into
 * a real strategic payoff: a complete sentence like "I need more wood" costs
 * less / yields more than a bare "wood". This is the concrete lever for "make
 * expressing something meaningful actually matter", not just cosmetic praise.
 * Returns a multiplier: >1 favors the player (cheaper cost / higher yield),
 * clamped to a sane range so a perfect score isn't absurdly overpowered.
 */
export function languageScoreToMultiplier(languageScore: number): number {
  // 0 score -> 0.85x (a slight penalty for a bare, low-effort utterance)
  // 100 score -> 1.35x (a real, felt bonus for a complete, independent sentence)
  const clamped = Math.max(0, Math.min(100, languageScore));
  return 0.85 + (clamped / 100) * 0.5;
}
