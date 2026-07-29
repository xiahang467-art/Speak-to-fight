import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import { normalizeFormulas } from '../defense/BooksmithSystem';
import { DEFENSE_MODULES } from '../defense/DefenseModules';
import { addAtmosphericBackdrop, addGlassPanel } from './SceneArt';
import { addButton } from './SceneHelpers';

export class DefenseLoadoutScene extends Phaser.Scene {
  private selected = new Set<string>();
  private cards = new Map<string, Phaser.GameObjects.Rectangle>();
  private countText!: Phaser.GameObjects.Text;

  constructor() { super('DefenseLoadoutScene'); }

  create(): void {
    const save = SaveManager.load();
    this.selected = new Set(save.defense.selectedLoadout);
    addAtmosphericBackdrop(this, 'neon-shrine', .78);
    this.add.text(64, 44, 'SPELLBOOK LOADOUT', { fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: '#63f0d4', letterSpacing: 5 });
    this.add.text(64, 76, '魔法书配置', { fontFamily: '"Noto Sans SC", Arial', fontSize: '38px', fontStyle: 'bold', color: '#f5f9ff' });
    this.add.text(64, 126, '从已解锁模块中选择 8 页。进入战场后只需念出物体单词。', { fontFamily: '"Noto Sans SC", Arial', fontSize: '14px', color: '#9bacbf' });
    this.countText = this.add.text(1190, 82, '', { fontFamily: 'Arial', fontSize: '18px', fontStyle: 'bold', color: '#63f0d4' }).setOrigin(1, .5);
    addGlassPanel(this, 640, 370, 1160, 410, 0x63f0d4, .78);
    const unlocked = new Set(save.defense.unlockedModules);
    DEFENSE_MODULES.forEach((module, index) => {
      const column = index % 5;
      const row = Math.floor(index / 5);
      const x = 136 + column * 252;
      const y = 245 + row * 126;
      const available = unlocked.has(module.id);
      const card = this.add.rectangle(x, y, 220, 102, 0x0a1525, .94).setStrokeStyle(1, module.color, this.selected.has(module.id) ? .95 : .28);
      if (available) card.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.toggle(module.id));
      this.cards.set(module.id, card);
      if (module.textureKey && this.textures.exists(module.textureKey)) {
        this.add.image(x - 87, y - 28, module.textureKey).setDisplaySize(48, 48);
      } else {
        this.add.text(x - 94, y - 35, module.icon, { fontSize: '29px' });
      }
      this.add.text(x - 52, y - 35, `${module.word.toUpperCase()} · ${module.nameZh}`, { fontFamily: 'Arial', fontSize: '10px', fontStyle: 'bold', color: available ? '#f3f8ff' : '#59677b' });
      this.add.text(x - 94, y - 5, module.spellTemplates.place, { fontFamily: 'Arial', fontSize: '8px', color: available ? '#9eafc3' : '#4d596a' });
      this.add.text(x - 94, y + 18, available ? `${module.baseCost} 魔力 · ${module.description}` : '在魔法书匠处永久解锁', { fontFamily: '"Noto Sans SC", Arial', fontSize: '8px', color: available ? '#7f91aa' : '#ff9b74', wordWrap: { width: 188 } });
    });
    addButton(this, 430, 650, '保存并返回', () => {
      if (this.selected.size !== 8) return;
      save.defense.selectedLoadout = [...this.selected];
      save.defense.formulas = normalizeFormulas(save.defense.formulas, save.defense.selectedLoadout);
      SaveManager.save(save);
      this.scene.start('MainMenuScene');
    }, true).setScale(.78);
    addButton(this, 850, 650, '取消', () => this.scene.start('MainMenuScene')).setScale(.78);
    this.refresh();
  }

  private toggle(id: string): void {
    if (this.selected.has(id)) this.selected.delete(id);
    else if (this.selected.size < 8) this.selected.add(id);
    this.refresh();
  }

  private refresh(): void {
    this.countText.setText(`${this.selected.size} / 8 PAGES`);
    this.cards.forEach((card, id) => {
      const module = DEFENSE_MODULES.find((entry) => entry.id === id);
      if (module) card.setStrokeStyle(this.selected.has(id) ? 3 : 1, module.color, this.selected.has(id) ? .95 : .28);
    });
  }
}
