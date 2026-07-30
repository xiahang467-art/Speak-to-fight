import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import type { TowerDefenseRunStats } from './TowerDefenseScene';
import { addAtmosphericBackdrop, addGlassPanel } from './SceneArt';
import { addButton } from './SceneHelpers';

export class TowerDefenseResultScene extends Phaser.Scene {
  private stats!: TowerDefenseRunStats;

  constructor() { super('TowerDefenseResultScene'); }
  init(data: TowerDefenseRunStats): void { this.stats = data; }

  create(): void {
    const arena = addAtmosphericBackdrop(this, SaveManager.load().selectedArenaId, .82);
    const accent = this.stats.won ? arena.accent : 0xff657d;
    const accentCss = this.stats.won ? arena.accentCss : '#ff657d';

    this.add.text(76, 48, 'TOWER DEFENSE REPORT', {
      fontFamily: 'Arial', fontSize: '10px', fontStyle: 'bold', color: accentCss, letterSpacing: 5,
    });
    this.add.text(73, 75, this.stats.won ? '防线守住了' : '防线失守', {
      fontFamily: 'Arial Black, Arial', fontSize: '52px', color: '#f8fbff',
    }).setShadow(0, 7, '#02040a', 14);
    this.add.text(76, 143, `${this.stats.wavesCleared} / ${this.stats.totalWaves} 波清空`, {
      fontFamily: 'Arial', fontSize: '15px', color: '#a8b7ca',
    });

    addGlassPanel(this, 640, 274, 1120, 180, accent, .88);
    this.metric(230, 223, 'WAVES CLEARED', `${this.stats.wavesCleared} / ${this.stats.totalWaves}`, accentCss);
    this.metric(560, 223, 'STRUCTURES BUILT', String(this.stats.structuresBuilt), '#72ddff');
    this.metric(890, 223, 'WOOD GATHERED', String(this.stats.resourcesGathered), '#c4a3ff');

    this.add.text(82, 590, `奖励  +${this.stats.rewardCoins} COINS`, {
      fontFamily: 'Arial', fontSize: '13px', fontStyle: 'bold', color: accentCss, letterSpacing: 2,
    });
    addButton(this, 466, 654, '返回家园', () => this.scene.start('HomeScene'), true).setScale(.84);
    addButton(this, 812, 654, '再来一次防守', () => this.scene.start('TowerDefensePrepareScene')).setScale(.84);
    this.cameras.main.fadeIn(380, 2, 4, 10);
  }

  private metric(x: number, y: number, label: string, value: string, color: string): void {
    this.add.text(x, y, label, {
      fontFamily: 'Arial', fontSize: '8px', fontStyle: 'bold', color: '#71819b', letterSpacing: 2,
    });
    this.add.text(x, y + 27, value, {
      fontFamily: 'Arial Black, Arial', fontSize: '27px', color,
    });
  }
}
