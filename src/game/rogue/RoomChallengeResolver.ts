import type { GameplayCommand } from '../../language/GameplayCommand';
import type { SpeechResult } from '../../voice/SpeechProvider';
import type { GeneratedRoom } from './RogueTypes';

const normalize = (value: string): string => value
  .toLowerCase()
  .normalize('NFKC')
  .replace(/[^a-z0-9\s'-]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Command rooms test pronunciation of one complete visible word. Other room
 * challenges intentionally keep their sentence/verb requirements.
 */
export function resolveCommandRoomWord(
  result: SpeechResult,
  room: GeneratedRoom | undefined,
): GameplayCommand | undefined {
  const challenge = room?.challenge;
  if (!challenge || room.type !== 'command') return;
  const transcript = normalize(result.transcript);
  const target = normalize(challenge.targetWord);
  if (!transcript || transcript !== target) return;
  return {
    intent: challenge.intent,
    itemId: challenge.itemId,
    rawTranscript: result.transcript,
    normalizedTranscript: transcript,
    confidence: result.confidence ?? .5,
    languageScore: 90,
  };
}
