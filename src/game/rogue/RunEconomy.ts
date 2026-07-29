import type { ActiveRunState } from './RogueTypes';

export interface EconomyResult {
  runGold: number;
  permanentCoins: number;
  transferred: number;
}

export function spendRunGold(state: ActiveRunState, cost: number): boolean {
  const normalized = Math.max(0, Math.round(cost));
  if (state.runGold < normalized) return false;
  state.runGold -= normalized;
  return true;
}

export function bankRunGold(state: ActiveRunState, permanentCoins: number): EconomyResult {
  const transferred = Math.max(0, Math.round(state.runGold));
  state.runGold = 0;
  return { runGold: 0, permanentCoins: permanentCoins + transferred, transferred };
}

export function settleRunDeath(state: ActiveRunState, permanentCoins: number): EconomyResult {
  const transferred = Math.floor(Math.max(0, state.runGold) * .3);
  state.runGold = 0;
  return { runGold: 0, permanentCoins: permanentCoins + transferred, transferred };
}

export function settleRunVictory(state: ActiveRunState, permanentCoins: number): EconomyResult {
  return bankRunGold(state, permanentCoins);
}
