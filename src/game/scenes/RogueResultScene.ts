import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import { addAtmosphericBackdrop, addGlassPanel } from './SceneArt';
import { addButton } from './SceneHelpers';

export interface RogueResultData {
  won: boolean;
  roomsCleared: number;
  runGold: number;
  permanentCoins: number;
  voiceUses: number;
  correctExpressions: number;
  independentExpressions: number;
  damageDealt: number;
  damageTaken: number;
}

export class RogueResultScene extends Phaser.Scene {
  private result!: RogueResultData;

  constructor() { super('RogueResultScene'); }
  init(data: RogueResultData): void { this.result = data; }

  create(): void {
    const save = SaveManager.load();
    const arena = addAtmosphericBackdrop(this, 'neon-shrine', .8);
    const accent = this.result.won ? 0x63f0d4 : 0xff6279;
    const accentCss = this.result.won ? '#63f0d4' : '#ff6279';
    this.add.rectangle(640, 360, 1280, 720, 0x02040b, .58);
    this.add.text(74, 46, 'ROGUE EXPEDITION REPORT', {
      fontFamily: 'Arial',
      fontSize: '11px',
      fontStyle: 'bold',
      color: accentCss,
      letterSpacing: 5,
    });
    this.add.rectangle(74, 72, 1132, 2, accent, .48).setOrigin(0, .5);
    this.add.text(72, 82, this.result.won ? 'WARDEN DEFEATED' : 'EXPEDITION LOST', {
      fontFamily: 'Arial Black, Arial',
      fontSize: '50px',
      color: '#f7faff',
      letterSpacing: 2,
    }).setShadow(0, 7, '#02040a', 16);
    this.add.text(74, 146, this.result.won ? '无言圣所已经突破 · 本局金币全部结算' : '局内强化已经消散 · 未存金币保留 30%', {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '16px',
      color: '#aebbd0',
    });

    addGlassPanel(this, 640, 366, 1120, 340, accent, .9);
    const metrics = [
      ['ROOMS', `${this.result.roomsCleared} / 7`, '推进房间'],
      ['VOICE', String(this.result.voiceUses), '言灵次数'],
      ['CORRECT', String(this.result.correctExpressions), '正确表达'],
      ['INDEPENDENT', String(this.result.independentExpressions), '独立表达'],
      ['BANKED', String(this.result.runGold), this.result.won ? '本局全额结算' : '死亡保留金币'],
      ['META COINS', String(save.player.coins), '永久金币'],
    ];
    metrics.forEach(([code, value, label], index) => {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = 264 + column * 376;
      const y = 295 + row * 118;
      this.add.text(x, y - 42, code, {
        fontFamily: 'Arial',
        fontSize: '9px',
        fontStyle: 'bold',
        color: arena.accentCss,
        letterSpacing: 3,
      }).setOrigin(.5);
      this.add.text(x, y - 9, value, {
        fontFamily: 'Arial Black, Arial',
        fontSize: '31px',
        color: '#f5f9ff',
      }).setOrigin(.5);
      this.add.text(x, y + 28, label, {
        fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
        fontSize: '11px',
        color: '#8594ab',
      }).setOrigin(.5);
    });

    this.add.text(640, 548, `永久记录 · 完成 ${save.rogue.completedRuns} 次 · 击败 Boss ${save.rogue.bossesDefeated} 次 · 死亡 ${save.rogue.deaths} 次`, {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '12px',
      color: '#91a3bb',
    }).setOrigin(.5);
    addButton(this, 455, 638, '开始新远征', () => this.scene.start('RogueRunScene', { newRun: true }), true).setScale(.84);
    addButton(this, 825, 638, '返回主菜单', () => this.scene.start('MainMenuScene')).setScale(.84);
    this.cameras.main.fadeIn(360, 2, 4, 10);
  }
}
