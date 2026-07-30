// Pure wave/prep state machine — no Phaser, no wall-clock (all timing is passed
// in explicitly via `now`, same convention as CommandBlockRoundController.ts).
//
// Phase 1 scope: constructed with exactly ONE wave (enemyCount matching the
// single stationary enemy CommandBlockScene.ts already has) so the
// prep -> combat -> result skeleton can be proven end-to-end without the new
// multi-enemy AI work that's explicitly Phase 2 scope. The class itself already
// supports N waves so Phase 2 only needs to pass a longer `waves` array in and
// build real enemy-spawning on top — no state-machine rework required.

export type WavePhase = 'prep' | 'combat' | 'victory' | 'defeat';

export interface WaveDefinition {
  index: number;
  enemyCount: number;
  prepMs: number;
}

export interface WaveControllerSnapshot {
  phase: WavePhase;
  waveIndex: number;
  totalWaves: number;
  enemiesRemaining: number;
}

export class WaveController {
  private phase: WavePhase = 'prep';
  private waveIndex = 0;
  private enemiesRemaining = 0;
  private prepStartedAt = 0;

  constructor(private readonly waves: readonly WaveDefinition[]) {
    if (!waves.length) throw new Error('WaveController requires at least one wave');
  }

  get snapshot(): WaveControllerSnapshot {
    return {
      phase: this.phase,
      waveIndex: this.waveIndex,
      totalWaves: this.waves.length,
      enemiesRemaining: this.enemiesRemaining,
    };
  }

  get isVictory(): boolean { return this.phase === 'victory'; }
  get isDefeat(): boolean { return this.phase === 'defeat'; }
  get isPrep(): boolean { return this.phase === 'prep'; }
  get isCombat(): boolean { return this.phase === 'combat'; }

  startPrep(now: number): void {
    this.phase = 'prep';
    this.prepStartedAt = now;
  }

  prepRemainingMs(now: number): number {
    if (this.phase !== 'prep') return 0;
    const wave = this.waves[this.waveIndex];
    return Math.max(0, wave.prepMs - (now - this.prepStartedAt));
  }

  /** Called every frame; transitions prep -> combat once the prep timer elapses. */
  tick(now: number): 'wave-started' | 'idle' {
    if (this.phase === 'prep' && this.prepRemainingMs(now) <= 0) {
      this.beginCombat();
      return 'wave-started';
    }
    return 'idle';
  }

  /** CALL_NEXT_WAVE voice command — voluntarily end prep early (Terraria-style risk/reward). */
  callNextWaveEarly(): boolean {
    if (this.phase !== 'prep') return false;
    this.beginCombat();
    return true;
  }

  private beginCombat(): void {
    this.phase = 'combat';
    this.enemiesRemaining = this.waves[this.waveIndex].enemyCount;
  }

  /** Call once per enemy kill. Advances to the next wave's prep, or to victory if this was the last wave. */
  enemyDefeated(now: number): 'combat-continues' | 'wave-cleared' | 'run-won' {
    if (this.phase !== 'combat') return 'combat-continues';
    this.enemiesRemaining = Math.max(0, this.enemiesRemaining - 1);
    if (this.enemiesRemaining > 0) return 'combat-continues';
    if (this.waveIndex + 1 >= this.waves.length) {
      this.phase = 'victory';
      return 'run-won';
    }
    this.waveIndex += 1;
    this.startPrep(now);
    return 'wave-cleared';
  }

  markDefeat(): void {
    this.phase = 'defeat';
  }
}
