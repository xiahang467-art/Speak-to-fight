import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';
import { getArena } from '../arena/BattleContent';
import { TOWER_DEFENSE_ARENAS, getTowerDefenseArena } from '../tower-defense/TowerDefenseContent';
import { addButton } from './SceneHelpers';

// Phase 1: exactly one tower-defense arena ('workshop'), so this is a rules
// screen rather than CommandBlockPrepareScene's arena-picker grid. The picker
// UI is deliberately deferred to Phase 5 (see plan) once TOWER_DEFENSE_ARENAS
// actually has more than one entry.
export class TowerDefensePrepareScene extends Phaser.Scene {
  constructor() { super('TowerDefensePrepareScene'); }

  create(): void {
    const battleArena = getArena(SaveManager.load().selectedArenaId);
    const tdArena = getTowerDefenseArena(TOWER_DEFENSE_ARENAS[0].id);
    this.cameras.main.setBackgroundColor('#030610');
    this.add.image(640, 360, battleArena.textureKey).setDisplaySize(1310, 738).setAlpha(.55).setDepth(-20);
    this.add.rectangle(640, 360, 1280, 720, 0x030611, .78).setDepth(-19);

    this.add.text(58, 36, 'TOWER DEFENSE / PREPARE', {
      fontFamily: 'Arial', fontSize: '10px', fontStyle: 'bold',
      color: battleArena.accentCss, letterSpacing: 4,
    });
    this.add.text(55, 59, tdArena.nameZh + ' · 战前简报', {
      fontFamily: 'Arial Black, Arial', fontSize: '36px', color: '#f7faff',
    });
    this.add.text(58, 106, '说出真正想表达的话来建造、采集、升级 —— 完整句子比干喊一个词更划算。', {
      fontFamily: 'Arial', fontSize: '13px', color: '#9dacbf',
    });

    this.add.text(84, 190, 'HOW TO PLAY', {
      fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#7d8faa', letterSpacing: 3,
    });
    const lines = [
      ['"I need more wood" / "Gather wood"', '采集木材（完整句子采集更多）'],
      ['"Build a wall here" / "I need a wall"', '建造城墙 —— 挡住敌人'],
      ['"Build a tower" / "I need a tower"', '建造哨塔 —— 持续攻击范围内的敌人'],
    ];
    lines.forEach(([en, zh], index) => {
      const y = 224 + index * 56;
      this.add.text(84, y, en, {
        fontFamily: 'Arial Black, Arial', fontSize: '16px', color: battleArena.accentCss,
      });
      this.add.text(84, y + 22, zh, { fontFamily: 'Arial', fontSize: '12px', color: '#9aa9bd' });
    });

    this.add.text(84, 430, `起始资源：木材 ${tdArena.startingResources.wood ?? 0}`, {
      fontFamily: 'Arial', fontSize: '13px', fontStyle: 'bold', color: '#eef5ff',
    });

    addButton(this, 1052, 652, '开始防守', () => this.startRun(), true).setScale(.86);
    addButton(this, 230, 652, '返回模式选择', () => this.scene.start('ModeSelectScene')).setScale(.72);
    this.cameras.main.fadeIn(340, 2, 4, 10);
  }

  private startRun(): void {
    this.scene.start('TowerDefenseScene');
  }
}
