// Pure resource gather/spend state — no Phaser, no wall-clock, fully unit-testable
// (mirrors the style of CommandBlockRoundController.ts: plain class, no internal
// Date.now() calls, all "how much" math lives here so the scene stays thin glue).

import { getResourceDefinition, getStructureDefinition, type ResourceKind, type StructureKind } from './TowerDefenseContent';
import { languageScoreToMultiplier } from './TowerDefenseIntentResolver';

export interface GatherResult { kind: ResourceKind; amount: number; multiplier: number; total: number; }
export interface SpendResult {
  affordable: boolean;
  effectiveCost: Partial<Record<ResourceKind, number>>;
  shortfall?: Partial<Record<ResourceKind, number>>;
}

export class ResourceEconomy {
  private readonly stock: Partial<Record<ResourceKind, number>>;

  constructor(startingResources: Partial<Record<ResourceKind, number>> = {}) {
    this.stock = { ...startingResources };
  }

  amountOf(kind: ResourceKind): number {
    return this.stock[kind] ?? 0;
  }

  get snapshot(): Readonly<Partial<Record<ResourceKind, number>>> {
    return { ...this.stock };
  }

  /**
   * Gathering a resource by voice: a complete, well-formed sentence yields more
   * than a bare noun (languageScoreToMultiplier — see TowerDefenseIntentResolver
   * for why). This is the concrete reward for "wanting to express something",
   * not just a completion checkmark.
   */
  gather(kind: ResourceKind, languageScore: number): GatherResult {
    const multiplier = languageScoreToMultiplier(languageScore);
    const amount = Math.max(1, Math.round(getResourceDefinition(kind).gatherYield * multiplier));
    const total = this.amountOf(kind) + amount;
    this.stock[kind] = total;
    return { kind, amount, multiplier, total };
  }

  private effectiveCost(
    cost: Partial<Record<ResourceKind, number>>,
    languageScore: number,
  ): Partial<Record<ResourceKind, number>> {
    const multiplier = languageScoreToMultiplier(languageScore);
    const result: Partial<Record<ResourceKind, number>> = {};
    for (const [kind, amount] of Object.entries(cost) as [ResourceKind, number][]) {
      result[kind] = Math.max(1, Math.round(amount / multiplier));
    }
    return result;
  }

  canAffordStructure(kind: StructureKind, languageScore: number): boolean {
    const cost = this.effectiveCost(getStructureDefinition(kind).cost, languageScore);
    return (Object.entries(cost) as [ResourceKind, number][]).every(
      ([resourceKind, amount]) => this.amountOf(resourceKind) >= amount,
    );
  }

  /** Attempts to pay for a structure. Stock is only mutated when affordable. */
  spendOnStructure(kind: StructureKind, languageScore: number): SpendResult {
    const cost = this.effectiveCost(getStructureDefinition(kind).cost, languageScore);
    const shortfall: Partial<Record<ResourceKind, number>> = {};
    let affordable = true;
    for (const [resourceKind, amount] of Object.entries(cost) as [ResourceKind, number][]) {
      const have = this.amountOf(resourceKind);
      if (have < amount) {
        affordable = false;
        shortfall[resourceKind] = amount - have;
      }
    }
    if (!affordable) return { affordable: false, effectiveCost: cost, shortfall };
    for (const [resourceKind, amount] of Object.entries(cost) as [ResourceKind, number][]) {
      this.stock[resourceKind] = this.amountOf(resourceKind) - amount;
    }
    return { affordable: true, effectiveCost: cost };
  }
}
