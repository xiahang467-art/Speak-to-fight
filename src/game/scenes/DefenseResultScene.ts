import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import { addAtmosphericBackdrop, addGlassPanel } from './SceneArt';
import { addButton } from './SceneHelpers';

interface DefenseResultData { won: boolean; wave: number; kills: number; coreHealth: number; reward: number; }

export class DefenseResultScene extends Phaser.Scene {
  private result!: DefenseResultData;
  constructor() { super('DefenseResultScene'); }
  init(data: DefenseResultData): void { this.result = data; }

  create(): void {
    const save = SaveManager.load();
    addAtmosphericBackdrop(this, 'neon-shrine', .78);
    const accent = this.result.won ? 0x63f0d4 : 0xff657e;
    this.add.rectangle(640, 360, 1280, 720, 0x02040b, .56);
    this.add.text(72, 48, 'ARCANE FRONTIER REPORT', { fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: this.result.won ? '#63f0d4' : '#ff657e', letterSpacing: 5 });
    this.add.text(72, 84, this.result.won ? '防线守住' : '魔法师失守', { fontFamily: '"Noto Sans SC", Arial', fontSize: '52px', fontStyle: 'bold', color: '#f7faff' });
    this.add.text(74, 150, this.result.won ? '双侧裂隙已被封印，新的魔法书页已经解锁。' : '重新配置魔法书，念出单词构筑下一条防线。', { fontFamily: '"Noto Sans SC", Arial', fontSize: '16px', color: '#aebbd0' });
    addGlassPanel(this, 640, 370, 1080, 320, accent, .86);
    const metrics = [
      ['WAVE', `${this.result.wave} / 8`, '抵达波次'],
      ['KILLS', String(this.result.kills), '本局击败'],
      ['MAGE', `${this.result.coreHealth} / 1200`, '魔法师生命'],
      ['REWARD', `+${this.result.reward}`, '永久金币'],
      ['BEST', `${save.defense.bestWave} / 8`, '最佳波次'],
      ['CLEARS', String(save.defense.wins), '完整通关'],
    ];
    metrics.forEach(([code, value, label], index) => {
      const x = 270 + (index % 3) * 370;
      const y = 310 + Math.floor(index / 3) * 120;
      this.add.text(x, y - 42, code, { fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#7f92ae', letterSpacing: 3 }).setOrigin(.5);
      this.add.text(x, y - 8, value, { fontFamily: 'Arial Black, Arial', fontSize: '29px', color: '#f5f9ff' }).setOrigin(.5);
      this.add.text(x, y + 28, label, { fontFamily: '"Noto Sans SC", Arial', fontSize: '11px', color: '#8495ab' }).setOrigin(.5);
    });
    addButton(this, 450, 635, '再次构筑', () => this.scene.start('DefenseScene', { newRun: true }), true).setScale(.82);
    addButton(this, 830, 635, '返回主菜单', () => this.scene.start('MainMenuScene')).setScale(.82);
  }
}
