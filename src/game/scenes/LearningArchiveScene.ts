import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import { DEFENSE_MODULES } from '../defense/DefenseModules';
import { addAtmosphericBackdrop, addGlassPanel } from './SceneArt';
import { addButton } from './SceneHelpers';

export class LearningArchiveScene extends Phaser.Scene {
  constructor() { super('LearningArchiveScene'); }

  create(): void {
    const save = SaveManager.load();
    addAtmosphericBackdrop(this, 'neon-shrine', .82);
    this.add.text(64, 44, 'LANGUAGE ARCHIVE', { fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: '#63f0d4', letterSpacing: 5 });
    this.add.text(64, 76, '学习档案', { fontFamily: '"Noto Sans SC", Arial', fontSize: '38px', fontStyle: 'bold', color: '#f5f9ff' });
    this.add.text(64, 126, '语音原始转写计入口语掌握度；念写只执行，不替代发音成绩。', { fontFamily: '"Noto Sans SC", Arial', fontSize: '14px', color: '#9bacbf' });
    addGlassPanel(this, 640, 378, 1120, 430, 0x63f0d4, .78);
    DEFENSE_MODULES.forEach((module, index) => {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = 170 + column * 370;
      const y = 220 + row * 88;
      const placeKey = `place-${module.id}`;
      const mastery = Math.round(save.sentenceMastery[placeKey] ?? 0);
      if (module.textureKey && this.textures.exists(module.textureKey)) {
        this.add.image(x, y, module.textureKey).setDisplaySize(44, 44);
      } else {
        this.add.text(x, y, module.icon, { fontSize: '27px' }).setOrigin(.5);
      }
      this.add.text(x + 28, y - 18, `${module.word.toUpperCase()} · ${module.nameZh}`, { fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: '#eef6ff' });
      this.add.text(x + 28, y + 3, module.spellTemplates.place, { fontFamily: 'Arial', fontSize: '9px', color: '#92a4bb' });
      this.add.rectangle(x + 28, y + 27, 230, 4, 0x14233a, .9).setOrigin(0, .5);
      this.add.rectangle(x + 28, y + 27, 230 * mastery / 100, 3, module.color, .9).setOrigin(0, .5);
      this.add.text(x + 266, y + 21, `${mastery}%`, { fontFamily: 'Arial', fontSize: '8px', color: '#7890aa' });
    });
    addButton(this, 640, 650, '返回主菜单', () => this.scene.start('MainMenuScene'), true).setScale(.78);
  }
}
