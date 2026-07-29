import Phaser from 'phaser';
import { Enemy } from './Enemy';

export class RogueBoss extends Enemy {
  phase: 1 | 2 | 3 = 1;
  shielded = false;
  nextSpecialAt = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y);
    this.stats.maxHealth = 360;
    this.stats.health = 360;
    this.moveSpeed = 175;
    this.body!.setSize(58, 126).setOffset(19, 6);
    this.rig.setVisualScale(1.58);
  }

  updatePhase(): 1 | 2 | 3 {
    const ratio = this.stats.health / this.stats.maxHealth;
    this.phase = ratio <= .35 ? 3 : ratio <= .7 ? 2 : 1;
    return this.phase;
  }
}
