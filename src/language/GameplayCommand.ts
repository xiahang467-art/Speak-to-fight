import { DAILY_OBJECT_IDS, GAME_INTENTS } from './VoiceVocabulary';

export type GameplayIntent = typeof GAME_INTENTS[number];

export { DAILY_OBJECT_IDS };

export type DailyObjectId = typeof DAILY_OBJECT_IDS[number];

export interface GameplayCommand {
  intent: GameplayIntent;
  itemId?: string;
  rawTranscript: string;
  normalizedTranscript: string;
  confidence: number;
  languageScore: number;
  mistakeType?: 'CONFUSABLE_WORD';
  mistakenWord?: string;
}
