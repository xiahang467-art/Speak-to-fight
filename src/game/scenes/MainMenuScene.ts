import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import { StickFigureRig } from '../entities/StickFigureRig';
import { addButton, addTitle } from './SceneHelpers';

export class MainMenuScene extends Phaser.Scene {
  private heroRig?: StickFigureRig;

  constructor() { super('MainMenuScene'); }

  create(): void {
    const save = SaveManager.load();
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.cameras.main.setBackgroundColor('#030610');
    this.cameras.main.fadeIn(reducedMotion ? 0 : 420, 2, 5, 13);
    const backdrop = this.add.image(640, 360, 'region-one-background').setDisplaySize(1310, 738).setAlpha(.9);
    if (!reducedMotion) this.tweens.add({ targets: backdrop, x: 648, y: 356, duration: 15000, ease: 'Sine.inOut', yoyo: true, repeat: -1 });
    this.add.rectangle(318, 360, 636, 720, 0x02050e, .91);
    this.add.rectangle(784, 360, 296, 720, 0x030711, .38);
    this.add.rectangle(640, 695, 1280, 90, 0x02040a, .76);
    this.add.rectangle(632, 360, 2, 720, 0x63f0d4, .28).setBlendMode(Phaser.BlendModes.ADD);
    this.add.circle(1010, 380, 232, 0x030813, .58).setStrokeStyle(2, 0x63f0d4, .2);
    this.add.circle(1010, 380, 168, 0x63f0d4, .025).setStrokeStyle(1, 0xffffff, .13);
    for (let index = 0; index < 20; index += 1) {
      const mote = this.add.circle(680 + (index * 83) % 550, 90 + (index * 127) % 520, index % 4 ? 1 : 2, index % 3 ? 0x63f0d4 : 0xffd77b, .18);
      if (!reducedMotion) this.tweens.add({ targets: mote, y: mote.y - 28, alpha: .04, duration: 2100 + index * 110, yoyo: true, repeat: -1 });
    }

    addTitle(this, 'Words become structures', 'ARCANE FRONTIER', '念出物体单词，自由构筑防线，守护中央商店魔法师。');
    this.add.text(92, 226, 'VOICE TOWER DEFENSE  /  FREE BUILDING  /  LIVE ENGLISH', {
      fontFamily: 'Arial', fontSize: '10px', fontStyle: 'bold', color: '#71819d', letterSpacing: 2,
    });
    addButton(this, 250, 286, save.activeDefenseRun ? '重新开始防线' : '开始防线', () => {
      save.activeDefenseRun = undefined;
      SaveManager.save(save);
      this.scene.start('DefenseScene', { newRun: true });
    }, true).setScale(.88);
    if (save.activeDefenseRun) {
      addButton(this, 250, 350, `继续防线 · WAVE ${save.activeDefenseRun.wave}`, () => this.scene.start('DefenseScene')).setScale(.88);
    } else {
      this.add.text(92, 350, '暂无可继续的防线记录', { fontFamily: '"Noto Sans SC", Arial', fontSize: '13px', color: '#60708a' }).setOrigin(0, .5);
    }
    addButton(this, 250, 414, '魔法书配置', () => this.scene.start('DefenseLoadoutScene')).setScale(.82);
    addButton(this, 250, 474, '学习档案', () => this.scene.start('LearningArchiveScene')).setScale(.82);
    addButton(this, 250, 534, '设置', () => this.scene.start('SettingsScene')).setScale(.82);

    this.add.text(92, 588, `BEST WAVE ${save.defense.bestWave}/8  ·  CLEARS ${save.defense.wins}  ·  KILLS ${save.defense.totalKills}`, {
      fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#72829b', letterSpacing: 2,
    });
    this.add.rectangle(92, 612, 396, 1, 0x91a5c3, .16).setOrigin(0, .5);
    this.add.text(92, 628, 'B / 魔法书   ·   L / 言灵   ·   N / 念写   ·   SHIFT / 翻滚', {
      fontFamily: 'Arial', fontSize: '10px', color: '#7f8da7', letterSpacing: 1,
    });

    this.add.text(1010, 92, 'THE LAST CASTER', { fontFamily: 'Arial', fontSize: '10px', fontStyle: 'bold', color: '#63f0d4', letterSpacing: 4 }).setOrigin(.5);
    this.add.text(1010, 548, '不持剑，只持魔法书', { fontFamily: '"Noto Sans SC", Arial', fontSize: '15px', fontStyle: 'bold', color: '#eef8ff', letterSpacing: 2 }).setOrigin(.5);
    this.add.text(1010, 580, 'BUILD  ·  REPAIR  ·  UPGRADE  ·  SURVIVE', { fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#8ba0bc', letterSpacing: 3 }).setOrigin(.5);
    this.heroRig = new StickFigureRig(this, 0x63f0d4, 4);
    this.heroRig.setPalette(0x63f0d4, 0xffd77b);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.heroRig?.destroy(); this.heroRig = undefined; });
  }

  update(time: number, delta: number): void {
    this.heroRig?.update(1010, 506, -1, 0, 0, false, true, time, delta);
  }
}
