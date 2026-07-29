import Phaser from 'phaser';
import { SaveManager, type GameSave } from '../../storage/SaveManager';
import type { SpeechResult } from '../../voice/SpeechProvider';
import type { AIInterpretation } from '../../voice/VoiceTypes';
import { getArena } from '../arena/BattleContent';
import {
  actionCost,
  DEFAULT_DEFENSE_LOADOUT,
  DEFENSE_MODULE_BY_ID,
  effectiveMaxHealth,
  effectMultiplier,
  removeRefund,
} from '../defense/DefenseModules';
import {
  manaRegenPerSecond,
  maxMana,
  normalizeFormulas,
  runeCooldownMultiplier,
  runePlacementCostMultiplier,
  startingMana,
  type BooksmithUpgradeId,
} from '../defense/BooksmithSystem';
import {
  DEFENSE_CORE_X,
  DEFENSE_GRID_SIZE,
  DEFENSE_PORTAL_X,
  DEFENSE_WORLD_WIDTH,
  gridToWorldX,
  snapWorldXToGrid,
  validatePlacement,
} from '../defense/DefenseGrid';
import { resolveDefenseSpell } from '../defense/DefenseSpellResolver';
import type {
  ActiveDefenseRun,
  DefenseScrollId,
  DefenseEnemyKind,
  FormulaRuneId,
  DefenseModuleDefinition,
  DefenseModuleState,
  DefenseSpellMatch,
} from '../defense/DefenseTypes';
import { DEFENSE_WAVES, requiresManualReady, wavePreparationSeconds } from '../defense/DefenseWaves';
import { Enemy } from '../entities/Enemy';
import { Player } from '../entities/Player';
import { EventBus } from '../events/EventBus';
import { GameEvents } from '../events/GameEvents';
import { DefenseTouchControls } from '../input/DefenseTouchControls';
import { BooksmithOverlay } from '../ui/BooksmithOverlay';
import { VoiceOverlay } from '../ui/VoiceOverlay';

interface ModuleRuntime {
  state: DefenseModuleState;
  definition: DefenseModuleDefinition;
  container: Phaser.GameObjects.Container;
  healthBar: Phaser.GameObjects.Rectangle;
  cooldownAt: number;
  platform?: Phaser.GameObjects.Rectangle;
}

interface EnemyRuntime {
  fighter: Enemy;
  kind: DefenseEnemyKind;
  side: 'left' | 'right';
  reward: number;
  goldReward: number;
  damage: number;
  attackRange: number;
  attackAt: number;
  slowedUntil: number;
  stunnedUntil: number;
  dead: boolean;
}

const ENEMY_STATS: Record<DefenseEnemyKind, { hp: number; speed: number; damage: number; reward: number; gold: number; range: number; scale: number; color: number }> = {
  runner: { hp: 56, speed: 138, damage: 11, reward: 4, gold: 2, range: 62, scale: .86, color: 0xff6680 },
  brute: { hp: 185, speed: 76, damage: 24, reward: 5, gold: 5, range: 70, scale: 1.18, color: 0xff9a62 },
  ranged: { hp: 92, speed: 90, damage: 14, reward: 4, gold: 3, range: 280, scale: .96, color: 0xc985ff },
  sapper: { hp: 128, speed: 104, damage: 28, reward: 10, gold: 8, range: 68, scale: 1.05, color: 0xffd064 },
  boss: { hp: 920, speed: 62, damage: 38, reward: 80, gold: 60, range: 92, scale: 1.72, color: 0xff416f },
};

export class DefenseScene extends Phaser.Scene {
  private save!: GameSave;
  private run!: ActiveDefenseRun;
  private player!: Player;
  private ground!: Phaser.GameObjects.Rectangle;
  private coreMerchant!: Phaser.GameObjects.Image;
  private coreAura!: Phaser.GameObjects.Ellipse;
  private modulePlatforms!: Phaser.Physics.Arcade.StaticGroup;
  private modules = new Map<string, ModuleRuntime>();
  private enemies: EnemyRuntime[] = [];
  private voice?: VoiceOverlay;
  private booksmithOverlay?: BooksmithOverlay;
  private touch?: DefenseTouchControls;
  private keys!: Record<'left' | 'right' | 'jump' | 'roll' | 'book' | 'interact' | 'escape', Phaser.Input.Keyboard.Key>;
  private inputFocused = false;
  private bookOpen = false;
  private shopOpen = false;
  private voiceWasListening = false;
  private selectedGridX = 30;
  private selectedGridY = 0;
  private selectedModuleId?: string;
  private currentPageModuleId?: string;
  private armedPlacementModuleId?: string;
  private selectionRevision = 0;
  private ghost!: Phaser.GameObjects.Rectangle;
  private ghostImage!: Phaser.GameObjects.Image;
  private ghostVisualReady = false;
  private cursorWorldX = DEFENSE_CORE_X + 256;
  private cursorWorldY = 490;
  private hasCursorPosition = false;
  private targetLabel!: Phaser.GameObjects.Text;
  private bookPanel!: Phaser.GameObjects.Container;
  private promptText!: Phaser.GameObjects.Text;
  private hudWave!: Phaser.GameObjects.Text;
  private hudInk!: Phaser.GameObjects.Text;
  private hudGold!: Phaser.GameObjects.Text;
  private hudCore!: Phaser.GameObjects.Text;
  private hudPlayer!: Phaser.GameObjects.Text;
  private hudHealthFill!: Phaser.GameObjects.Rectangle;
  private hudManaFill!: Phaser.GameObjects.Rectangle;
  private waveButton!: Phaser.GameObjects.Container;
  private waveButtonLabel!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private interactPrompt!: Phaser.GameObjects.Text;
  private scrollButtons = new Map<DefenseScrollId, { container: Phaser.GameObjects.Container; count: Phaser.GameObjects.Text }>();
  private phaseEndsAt = 0;
  private spawned = 0;
  private expectedSpawns = 0;
  private killed = 0;
  private playerRespawnsAt = 0;
  private lastInkTick = 0;
  private totalKillsThisRun = 0;
  private ended = false;
  private pendingAI = new Map<string, { revision: number; allowedModuleId?: string }>();
  private completedUtterances = new Set<string>();

  constructor() { super('DefenseScene'); }

  init(data?: { newRun?: boolean }): void {
    this.modules.clear();
    this.enemies = [];
    this.pendingAI.clear();
    this.completedUtterances.clear();
    this.selectedModuleId = undefined;
    this.currentPageModuleId = undefined;
    this.armedPlacementModuleId = undefined;
    this.ghostVisualReady = false;
    this.cursorWorldX = DEFENSE_CORE_X + 256;
    this.cursorWorldY = 490;
    this.hasCursorPosition = false;
    this.bookOpen = false;
    this.shopOpen = false;
    this.voiceWasListening = false;
    this.inputFocused = false;
    this.spawned = 0;
    this.expectedSpawns = 0;
    this.killed = 0;
    this.totalKillsThisRun = 0;
    this.playerRespawnsAt = 0;
    this.lastInkTick = 0;
    this.ended = false;
    this.scrollButtons.clear();
    this.save = SaveManager.load();
    if (data?.newRun || !this.save.activeDefenseRun) {
      const selected = this.save.defense.selectedLoadout.slice(0, 8);
      const selectedLoadout = selected.length ? selected : [...DEFAULT_DEFENSE_LOADOUT];
      this.run = {
        schemaVersion: 1,
        seed: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        wave: 1,
        phase: 'preparation',
        coreHealth: 1200,
        ink: startingMana(this.save),
        gold: 0,
        playerHealth: this.save.player.maxHealth,
        selectedLoadout,
        formulas: normalizeFormulas(this.save.defense.formulas, selectedLoadout),
        scrolls: { mana: 0, repair: 0, ward: 0, revive: 0 },
        merchantWard: 0,
        reviveReady: false,
        modules: [],
      };
    } else {
      this.run = structuredClone(this.save.activeDefenseRun);
      if (this.run.phase === 'assault') this.run.phase = 'preparation';
      if (this.run.phase === 'victory' || this.run.phase === 'defeat') this.run.phase = 'preparation';
      this.run.formulas = normalizeFormulas(this.run.formulas, this.run.selectedLoadout);
    }
  }

  create(): void {
    document.querySelector('#dom-overlay')?.replaceChildren();
    this.createFighterTextures();
    this.physics.world.setBounds(0, 0, DEFENSE_WORLD_WIDTH, 720);
    this.cameras.main.setBounds(0, 0, DEFENSE_WORLD_WIDTH, 720);
    this.createWorld();
    this.createPlayer();
    this.createHud();
    this.createBook();
    this.restoreModules();
    this.bindInput();
    this.startPreparation(this.run.wave === 1 ? wavePreparationSeconds(1) : 12);
    this.persist();
    this.cameras.main.fadeIn(280, 3, 6, 14);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shutdown());
  }

  update(time: number, delta: number): void {
    if (this.ended) return;
    this.updateBooksmithInteraction();
    if (this.shopOpen) {
      if (this.run.phase === 'preparation' && !requiresManualReady(this.run.wave)) this.phaseEndsAt += delta;
      this.player.setMovementSmoothed(0, delta);
      this.player.animate(time, delta);
      this.updateHud();
      return;
    }
    this.updatePlayer(time, delta);
    this.updateSelection(delta);
    this.updateEnemies(time, delta);
    this.updateModules(time);
    if (!this.lastInkTick) this.lastInkTick = time;
    const inkSeconds = Math.floor((time - this.lastInkTick) / 1000);
    if (inkSeconds > 0) {
      this.lastInkTick += inkSeconds * 1000;
      this.run.ink = Math.min(maxMana(this.save), this.run.ink + manaRegenPerSecond(this.save) * inkSeconds);
    }
    if (this.run.phase === 'preparation') {
      if (requiresManualReady(this.run.wave)) {
        this.timerText.setText('等待 READY');
      } else {
        const remaining = Math.max(0, Math.ceil((this.phaseEndsAt - time) / 1000));
        this.timerText.setText(`准备 ${remaining}s`);
        if (time >= this.phaseEndsAt) this.startWave();
      }
    } else {
      const alive = this.enemies.some((enemy) => !enemy.dead);
      const waiting = this.spawned < this.expectedSpawns;
      this.timerText.setText(`敌袭 ${this.enemies.filter((enemy) => !enemy.dead).length}`);
      if (!alive && !waiting && this.expectedSpawns > 0) this.completeWave();
    }
    this.updateHud();
  }

  private createWorld(): void {
    const arena = getArena('neon-shrine');
    this.cameras.main.setBackgroundColor('#030711');
    for (let x = 0; x < DEFENSE_WORLD_WIDTH; x += 1280) {
      this.add.image(x + 640, 360, arena.textureKey).setDisplaySize(1300, 734).setAlpha(.86).setDepth(-30);
      this.add.rectangle(x + 640, 360, 1280, 720, 0x030711, .26).setDepth(-29);
      for (let index = 0; index < 13; index += 1) {
        this.add.circle(x + 40 + index * 97, 110 + (index * 79) % 390, 1.5, index % 3 ? 0x63f0d4 : 0xffd77b, .2)
          .setDepth(-5).setBlendMode(Phaser.BlendModes.ADD);
      }
    }
    this.add.rectangle(DEFENSE_CORE_X, 648, DEFENSE_WORLD_WIDTH, 160, 0x050914, .98).setDepth(-2);
    for (let x = 0; x < DEFENSE_WORLD_WIDTH; x += 128) {
      this.add.image(x + 64, 572, arena.platformTextureKey).setDisplaySize(132, 72).setDepth(-1);
      this.add.rectangle(x + 64, 602, 128, 2, arena.accent, .14).setDepth(0);
    }
    this.ground = this.add.rectangle(DEFENSE_WORLD_WIDTH / 2, 585, DEFENSE_WORLD_WIDTH, 70, 0x03060d, 0);
    this.physics.add.existing(this.ground, true);
    this.modulePlatforms = this.physics.add.staticGroup();
    this.createPortal(DEFENSE_PORTAL_X.left, 'LEFT RIFT');
    this.createPortal(DEFENSE_PORTAL_X.right, 'RIGHT RIFT');
    this.createCore();
  }

  private createPortal(x: number, label: string): void {
    const color = 0xc35cff;
    const ring = this.add.ellipse(x, 485, 88, 190, 0x120525, .52).setStrokeStyle(5, color, .78).setDepth(2);
    this.add.ellipse(x, 485, 52, 150, color, .1).setStrokeStyle(1, 0xffffff, .3).setDepth(2);
    this.add.text(x, 390, label, { fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#daafff', letterSpacing: 2 }).setOrigin(.5).setDepth(2);
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.tweens.add({ targets: ring, scaleX: 1.08, alpha: .55, duration: 900, yoyo: true, repeat: -1 });
    }
  }

  private createCore(): void {
    this.add.ellipse(DEFENSE_CORE_X - 2, 546, 150, 18, 0x02050a, .56).setDepth(3);
    this.coreAura = this.add.ellipse(DEFENSE_CORE_X, 454, 172, 204, 0x63f0d4, .055)
      .setStrokeStyle(2, 0x63f0d4, .32).setDepth(4).setBlendMode(Phaser.BlendModes.ADD);
    this.add.circle(DEFENSE_CORE_X + 18, 434, 32, 0xffd77b, .08)
      .setStrokeStyle(1, 0xffe6a8, .34).setDepth(4).setBlendMode(Phaser.BlendModes.ADD);
    this.coreMerchant = this.add.image(DEFENSE_CORE_X, 551, 'defense-shop-wizard')
      .setOrigin(.28, 1).setDisplaySize(265, 226).setDepth(6);
    this.add.text(DEFENSE_CORE_X, 312, '魔法书匠', {
      fontFamily: '"Noto Sans SC", Arial', fontSize: '13px', fontStyle: 'bold', color: '#fff0bd',
    }).setOrigin(.5).setDepth(7).setShadow(0, 2, '#02040a', 7);
    this.add.text(DEFENSE_CORE_X, 331, '防线核心 · 守护目标', {
      fontFamily: '"Noto Sans SC", Arial', fontSize: '8px', fontStyle: 'bold', color: '#9edfd5', letterSpacing: 1,
    }).setOrigin(.5).setDepth(7);
    this.interactPrompt = this.add.text(DEFENSE_CORE_X, 356, 'E · 与魔法书匠交谈', {
      fontFamily: '"Noto Sans SC", Arial', fontSize: '11px', fontStyle: 'bold', color: '#fff1bd',
      letterSpacing: .6,
    }).setOrigin(.5).setDepth(20).setShadow(0, 3, '#02040a', 7).setVisible(false);
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.tweens.add({ targets: this.coreAura, scaleX: 1.12, scaleY: 1.05, alpha: .6, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  private createPlayer(): void {
    this.player = new Player(this, DEFENSE_CORE_X + 150, 485, this.save.player.maxHealth, this.save.player.maxStamina);
    this.player.stats.health = Math.max(1, this.run.playerHealth);
    this.player.rig.setPalette(0x63f0d4, 0xffd77b);
    this.player.rig.setWeaponMode('book');
    this.physics.add.collider(this.player, this.ground);
    this.physics.add.collider(this.player, this.modulePlatforms, undefined, (_player, platform) => {
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      const platformBody = (platform as Phaser.GameObjects.Rectangle).body as Phaser.Physics.Arcade.StaticBody;
      return body.velocity.y >= 0 && body.bottom <= platformBody.top + 18;
    });
    this.cameras.main.startFollow(this.player, true, .09, .09);
    this.cameras.main.setDeadzone(300, 300);
    this.cameras.main.setFollowOffset(0, 30);
  }

  private createHud(): void {
    const hud = this.add.rectangle(640, 42, 1220, 62, 0x030813, .78).setStrokeStyle(1, 0x7b90ae, .18).setScrollFactor(0).setDepth(100);
    this.add.text(46, 17, 'SPELLKEEPER', { fontFamily: 'Arial', fontSize: '8px', fontStyle: 'bold', color: '#dce8f8', letterSpacing: 2.4 }).setScrollFactor(0).setDepth(101);
    this.hudWave = this.fixedText(46, 35, 10);

    this.add.text(184, 16, '生命', { fontFamily: '"Noto Sans SC", Arial', fontSize: '9px', fontStyle: 'bold', color: '#ff9dad' }).setScrollFactor(0).setDepth(102);
    this.add.rectangle(184, 36, 176, 10, 0x130a13, .92).setOrigin(0, .5).setStrokeStyle(1, 0xff6f88, .3).setScrollFactor(0).setDepth(101);
    this.hudHealthFill = this.add.rectangle(186, 36, 172, 6, 0xff5474, 1).setOrigin(0, .5).setScrollFactor(0).setDepth(102);
    this.hudPlayer = this.fixedText(364, 36, 10).setOrigin(1, .5);

    this.add.text(408, 16, '魔力', { fontFamily: '"Noto Sans SC", Arial', fontSize: '9px', fontStyle: 'bold', color: '#82c7ff' }).setScrollFactor(0).setDepth(102);
    this.add.rectangle(408, 36, 176, 10, 0x071323, .94).setOrigin(0, .5).setStrokeStyle(1, 0x5ab7ff, .35).setScrollFactor(0).setDepth(101);
    this.hudManaFill = this.add.rectangle(410, 36, 172, 6, 0x4daaff, 1).setOrigin(0, .5).setScrollFactor(0).setDepth(102);
    this.hudInk = this.fixedText(588, 36, 10).setOrigin(1, .5);

    this.hudGold = this.fixedText(642, 29, 15).setColor('#ffe18c');
    this.hudCore = this.fixedText(785, 29, 13).setColor('#a9fff0');
    this.timerText = this.fixedText(1052, 29, 13).setOrigin(1, .5);

    const waveBg = this.add.rectangle(0, 0, 124, 34, 0x10243a, .92).setStrokeStyle(1, 0x63f0d4, .65);
    this.waveButtonLabel = this.add.text(0, 0, 'READY', { fontFamily: 'Arial', fontSize: '13px', fontStyle: 'bold', color: '#dffff7', letterSpacing: 1.5 }).setOrigin(.5);
    this.waveButton = this.add.container(1156, 32, [waveBg, this.waveButtonLabel]).setSize(124, 34).setScrollFactor(0).setDepth(104)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.run.phase === 'preparation' && !this.shopOpen) this.startWave();
      });
    this.messageText = this.add.text(640, 102, '', {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial', fontSize: '15px', fontStyle: 'bold', color: '#f7fbff',
    }).setOrigin(.5).setScrollFactor(0).setDepth(110).setShadow(0, 3, '#02040a', 8);
    this.createScrollBar();
    void hud;
  }

  private fixedText(x: number, y: number, size = 12): Phaser.GameObjects.Text {
    return this.add.text(x, y, '', { fontFamily: 'Arial', fontSize: `${size}px`, fontStyle: 'bold', color: '#eaf3ff', letterSpacing: 1 })
      .setScrollFactor(0).setDepth(101);
  }

  private createScrollBar(): void {
    this.add.text(310, 590, '卷轴', {
      fontFamily: '"Noto Sans SC", Arial', fontSize: '8px', fontStyle: 'bold', color: '#9badc3', letterSpacing: 1,
    }).setScrollFactor(0).setDepth(205);
    const definitions: readonly { id: DefenseScrollId; icon: string; color: number; title: string }[] = [
      { id: 'mana', icon: '✦', color: 0x69b9ff, title: '魔力卷轴' },
      { id: 'repair', icon: '⌁', color: 0x65edc7, title: '修复卷轴' },
      { id: 'ward', icon: '◈', color: 0xffd778, title: '守护卷轴' },
      { id: 'revive', icon: '♢', color: 0xd8a0ff, title: '重生卷轴' },
    ];
    definitions.forEach((definition, index) => {
      const bg = this.add.circle(0, 0, 23, 0x07101f, .82).setStrokeStyle(1, definition.color, .56);
      const icon = this.add.text(0, -2, definition.icon, { fontFamily: 'Arial', fontSize: '18px', fontStyle: 'bold', color: '#f2f8ff' }).setOrigin(.5);
      const count = this.add.text(17, -16, '0', { fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#ffe8a7' }).setOrigin(.5);
      const container = this.add.container(340 + index * 54, 626, [bg, icon, count])
        .setSize(50, 50).setScrollFactor(0).setDepth(206)
        .setInteractive(new Phaser.Geom.Circle(25, 25, 23), Phaser.Geom.Circle.Contains)
        .on('pointerdown', () => {
          if (!this.shopOpen) this.useScroll(definition.id);
        })
        .on('pointerover', () => this.showMessage(`${definition.title} · 点击使用`, '#dffefa'));
      this.scrollButtons.set(definition.id, { container, count });
    });
    this.refreshScrollBar();
  }

  private refreshScrollBar(): void {
    for (const [id, entry] of this.scrollButtons) {
      const count = this.run.scrolls[id];
      entry.count.setText(String(count));
      entry.container.setAlpha(count > 0 ? 1 : .35);
    }
  }

  private useScroll(id: DefenseScrollId): void {
    if (this.run.scrolls[id] <= 0) { this.showMessage('这个卷轴栏还是空的', '#9eafc5'); return; }
    if (id === 'mana') {
      const cap = maxMana(this.save);
      if (this.run.ink >= cap) { this.showMessage('魔力已经充满', '#ffcf86'); return; }
      this.run.ink = Math.min(cap, this.run.ink + 100);
      this.showMessage('魔力卷轴展开 · +100 魔力', '#85caff');
    } else if (id === 'repair') {
      const damaged = [...this.modules.values()].filter((runtime) =>
        runtime.state.health < effectiveMaxHealth(runtime.definition, runtime.state.level, runtime.state.runeId));
      if (!damaged.length) { this.showMessage('所有模块都处于完整状态', '#ffcf86'); return; }
      damaged.forEach((runtime) => {
        const maximum = effectiveMaxHealth(runtime.definition, runtime.state.level, runtime.state.runeId);
        runtime.state.health = Math.min(maximum, runtime.state.health + maximum * .3);
        this.refreshModule(runtime);
        this.modulePulse(runtime, 0x65edc7);
      });
      this.showMessage(`修复卷轴展开 · ${damaged.length} 个模块恢复30%`, '#85ffdf');
    } else if (id === 'ward') {
      this.run.merchantWard = Math.min(2000, this.run.merchantWard + 250);
      this.tweens.add({ targets: this.coreAura, alpha: .95, scaleX: 1.25, scaleY: 1.18, duration: 140, yoyo: true });
      this.showMessage('守护卷轴展开 · 魔法书匠护盾 +250', '#ffe18b');
    } else {
      if (this.run.reviveReady) { this.showMessage('重生法阵已经处于待命状态', '#ffcf86'); return; }
      this.run.reviveReady = true;
      this.showMessage('重生卷轴已预备 · 下次倒下立即复苏', '#e0b5ff');
    }
    this.run.scrolls[id] -= 1;
    this.refreshScrollBar();
    this.persist();
  }

  private createBook(): void {
    const dictionary = this.bookDictionary();
    const patterns: string[] = [];
    this.voice = new VoiceOverlay('battle', {
      arenaId: 'neon-shrine',
      title: '本局单词',
      dictionary,
      patterns,
      placeholder: '输入一个物体单词，例如 stone',
      interpret: false,
    });
    this.buildBookPanel();
    this.promptText = this.add.text(54, 78, '念出物体单词 · 例如 STONE', {
      fontFamily: 'Arial', fontSize: '13px', fontStyle: 'bold', color: '#dbe8f8', letterSpacing: .5,
    }).setOrigin(0, 0).setScrollFactor(0).setDepth(125).setShadow(0, 3, '#02040a', 7);
    this.targetLabel = this.add.text(0, 0, '', { fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(.5).setDepth(80);
    this.ghost = this.add.rectangle(0, 0, 58, 76, 0x63f0d4, .16).setStrokeStyle(2, 0x63f0d4, .8).setDepth(70).setVisible(false);
    this.ghostImage = this.add.image(0, 0, '__WHITE').setDisplaySize(88, 88).setAlpha(.64).setDepth(71).setVisible(false);
  }

  private bookDictionary(): { word: string; chinese: string; effect: string }[] {
    return this.run.selectedLoadout.flatMap((id) => {
      const module = DEFENSE_MODULE_BY_ID.get(id);
      return module ? [{ word: module.word, chinese: module.nameZh, effect: module.description }] : [];
    });
  }

  private buildBookPanel(): void {
    const bg = this.add.rectangle(0, 0, 960, 222, 0x040916, .94).setStrokeStyle(1, 0x63f0d4, .4);
    const title = this.add.text(-450, -95, '魔法书 · 念出一个物体单词，再移动游标放置', { fontFamily: '"Noto Sans SC", Arial', fontSize: '13px', fontStyle: 'bold', color: '#dffefa' });
    const close = this.add.text(444, -96, 'B 关闭', { fontFamily: 'Arial', fontSize: '10px', color: '#8292aa' }).setOrigin(1, 0);
    const objects: Phaser.GameObjects.GameObject[] = [bg, title, close];
    this.run.selectedLoadout.forEach((id, index) => {
      const module = DEFENSE_MODULE_BY_ID.get(id);
      if (!module) return;
      const x = -420 + (index % 4) * 220;
      const y = -46 + Math.floor(index / 4) * 78;
      const card = this.add.rectangle(x, y, 202, 64, 0x0c1729, .94).setStrokeStyle(1, module.color, .46).setInteractive({ useHandCursor: true });
      const icon = module.textureKey && this.textures.exists(module.textureKey)
        ? this.add.image(x - 82, y, module.textureKey).setDisplaySize(48, 48)
        : this.add.text(x - 82, y, module.icon, { fontSize: '27px' }).setOrigin(.5);
      const label = this.add.text(x - 56, y - 17, module.word.toUpperCase(), { fontFamily: 'Arial', fontSize: '13px', fontStyle: 'bold', color: '#f5f9ff' });
      const runeId = this.formulaRune(module.id);
      const cost = this.placementCost(module);
      const rune = runeId ? ` · ${this.runeName(runeId)}` : '';
      const prompt = this.add.text(x - 56, y + 5, `${module.nameZh} · ${cost} 魔力${rune}`, { fontFamily: '"Noto Sans SC", Arial', fontSize: '9px', color: '#95a6bd' });
      card.on('pointerdown', () => this.selectBookPage(module));
      objects.push(card, icon, label, prompt);
    });
    this.bookPanel = this.add.container(640, 390, objects).setScrollFactor(0).setDepth(130).setVisible(false);
  }

  private refreshBookPresentation(): void {
    this.voice?.updateLesson(this.bookDictionary(), '本局单词');
    this.bookPanel?.destroy(true);
    this.buildBookPanel();
    this.refreshVoiceContext();
  }

  private createFighterTextures(): void {
    const draw = (key: string, color: number): void => {
      if (this.textures.exists(key)) return;
      const graphics = this.make.graphics({ x: 0, y: 0 }, false);
      graphics.lineStyle(10, color, 1).strokeCircle(48, 30, 22);
      graphics.lineBetween(48, 53, 48, 92);
      graphics.lineBetween(48, 63, 17, 82);
      graphics.lineBetween(48, 63, 78, 47);
      graphics.lineBetween(48, 91, 23, 126);
      graphics.lineBetween(48, 91, 76, 126);
      graphics.generateTexture(key, 96, 136);
      graphics.destroy();
    };
    draw('fighter-player', 0x4de6c8);
    draw('fighter-enemy', 0xff6279);
  }

  private bindInput(): void {
    if (!this.input.keyboard) throw new Error('键盘输入不可用');
    this.keys = this.input.keyboard.addKeys({ left: 'A', right: 'D', jump: 'W', roll: 'SHIFT', book: 'B', interact: 'E', escape: 'ESC' }) as typeof this.keys;
    this.touch = new DefenseTouchControls(this);
    this.input.on('pointerdown', this.pointerDown);
    this.input.on('pointermove', this.pointerMove);
    window.addEventListener('pointermove', this.windowPointerMove, { passive: true });
    EventBus.on(GameEvents.VOICE_RESULT, this.voiceResult);
    EventBus.on(GameEvents.VOICE_INTERPRETATION, this.voiceInterpretation);
    EventBus.on(GameEvents.VOICE_INTERPRETATION_FAILED, this.voiceInterpretationFailed);
    EventBus.on(GameEvents.TEXT_INPUT_FOCUS, this.textFocus);
  }

  private updatePlayer(time: number, delta: number): void {
    if (this.player.defeated) {
      if (time >= this.playerRespawnsAt) this.respawnPlayer();
      return;
    }
    if (this.inputFocused) { this.player.setMovementSmoothed(0, delta); this.player.animate(time, delta); return; }
    const keyboardMove = this.keys.left.isDown ? -1 : this.keys.right.isDown ? 1 : 0;
    const movement = (keyboardMove || this.touch?.movement || 0) as -1 | 0 | 1;
    this.player.setMovementSmoothed(movement, delta);
    if (Phaser.Input.Keyboard.JustDown(this.keys.jump) || this.touch?.consumeJump()) this.player.queueJump(time);
    if (!this.keys.jump.isDown && !this.touch?.isJumpHeld) this.player.releaseJump();
    if (Phaser.Input.Keyboard.JustDown(this.keys.roll) || this.touch?.consumeRoll()) this.player.roll(time, movement);
    if (Phaser.Input.Keyboard.JustDown(this.keys.book) || this.touch?.consumeBook()) this.toggleBook();
    if (Phaser.Input.Keyboard.JustDown(this.keys.interact) || this.touch?.consumeInteract()) this.openBooksmith();
    if (Phaser.Input.Keyboard.JustDown(this.keys.escape)) this.closeBook();
    this.player.animate(time, delta);
  }

  private updateBooksmithInteraction(): void {
    if (!this.player || !this.interactPrompt) return;
    const nearby = !this.player.defeated && Math.abs(this.player.x - DEFENSE_CORE_X) <= 160;
    this.touch?.setInteractVisible(nearby && !this.shopOpen);
    if (this.shopOpen || !nearby) {
      this.interactPrompt.setVisible(false);
      return;
    }
    this.interactPrompt
      .setText(this.run.phase === 'preparation' ? 'E · 与魔法书匠交谈' : '魔法书匠正在维持防线')
      .setColor(this.run.phase === 'preparation' ? '#fff1bd' : '#9fb0c7')
      .setVisible(true);
  }

  private openBooksmith(): void {
    if (this.shopOpen || this.player.defeated || Math.abs(this.player.x - DEFENSE_CORE_X) > 160) return;
    if (this.run.phase !== 'preparation') {
      this.showMessage('魔法书匠正在维持防线 · 敌袭结束后再来', '#ffcf86');
      return;
    }
    this.closeBook();
    this.shopOpen = true;
    this.inputFocused = true;
    this.armedPlacementModuleId = undefined;
    this.selectedModuleId = undefined;
    this.player.setVelocity(0, 0);
    this.voiceWasListening = this.voice?.pauseForModal() ?? false;
    this.interactPrompt.setVisible(false);
    this.touch?.setInteractVisible(false);
    this.booksmithOverlay = new BooksmithOverlay({
      save: this.save,
      run: this.run,
      onChange: () => {
        this.refreshScrollBar();
        this.persist();
      },
      onUpgrade: (id) => this.applyPurchasedUpgrade(id),
      onClose: () => this.closeBooksmith(),
    });
  }

  private closeBooksmith(): void {
    if (!this.shopOpen) return;
    this.booksmithOverlay?.destroy();
    this.booksmithOverlay = undefined;
    this.shopOpen = false;
    this.inputFocused = false;
    this.run.selectedLoadout = this.run.formulas.map((formula) => formula.moduleId);
    this.save.defense.selectedLoadout = [...this.run.selectedLoadout];
    this.save.defense.formulas = this.run.formulas.map((formula) => ({ ...formula }));
    this.refreshBookPresentation();
    this.voice?.resumeAfterModal(this.voiceWasListening);
    this.voiceWasListening = false;
    this.persist();
    this.showMessage('魔法书已经重新装订 · 防线继续运转', '#90ffe5');
  }

  private applyPurchasedUpgrade(id: BooksmithUpgradeId): void {
    if (id === 'vitality') {
      this.player.stats.maxHealth = this.save.player.maxHealth;
      this.player.stats.health = Math.min(this.player.stats.maxHealth, this.run.playerHealth);
      this.run.playerHealth = this.player.stats.health;
    } else if (id === 'manaPool') {
      this.run.ink = Math.min(maxMana(this.save), this.run.ink);
    }
    this.updateHud();
  }

  private updateSelection(delta: number): void {
    if (!this.armedPlacementModuleId && !this.selectedModuleId) {
      this.ghost.setVisible(false);
      this.ghostImage.setVisible(false);
      this.targetLabel.setVisible(false);
      return;
    }
    const definition = this.armedPlacementModuleId
      ? DEFENSE_MODULE_BY_ID.get(this.armedPlacementModuleId)
      : this.currentBookDefinition();
    const selected = this.selectedModuleId ? this.modules.get(this.selectedModuleId) : undefined;
    if (selected) {
      const worldX = gridToWorldX(selected.state.gridX, selected.definition.footprint.width);
      const worldY = 493 - selected.state.gridY * 82;
      this.ghost.setPosition(worldX, worldY).setSize(selected.definition.footprint.width * 58, 76).setDisplaySize(selected.definition.footprint.width * 58, 76).setVisible(true).setStrokeStyle(2, 0xffd77b, .9);
      this.ghostImage.setVisible(false);
      this.targetLabel.setPosition(worldX, worldY - 58).setText(`${selected.definition.word.toUpperCase()} · LV.${selected.state.level}`).setVisible(true);
      return;
    }
    if (!definition) { this.ghost.setVisible(false); this.ghostImage.setVisible(false); return; }
    const result = validatePlacement(definition, this.selectedGridX, this.selectedGridY, this.player.x, this.run.modules);
    const color = result.valid ? 0x63f0d4 : 0xff657e;
    const hasTexture = Boolean(definition.textureKey && this.textures.exists(definition.textureKey));
    const desiredX = this.cursorWorldX;
    const desiredY = this.cursorWorldY;
    const follow = this.ghostVisualReady ? 1 - Math.exp(-delta / 42) : 1;
    const visualX = Phaser.Math.Linear(hasTexture ? this.ghostImage.x : this.ghost.x, desiredX, follow);
    const visualY = Phaser.Math.Linear(hasTexture ? this.ghostImage.y : this.ghost.y, desiredY, follow);
    this.ghostVisualReady = true;
    this.ghost.setPosition(visualX, visualY).setSize(definition.footprint.width * 58, 76).setDisplaySize(definition.footprint.width * 58, 76)
      .setVisible(!hasTexture).setFillStyle(color, .15).setStrokeStyle(2, color, .9);
    if (hasTexture) {
      this.ghostImage.setTexture(definition.textureKey!).setPosition(visualX, visualY).setDisplaySize(88, 88)
        .setTint(result.valid ? 0xffffff : 0xff657e).setAlpha(result.valid ? .7 : .42).setVisible(true);
    } else {
      this.ghostImage.setVisible(false);
    }
    this.targetLabel.setPosition(visualX, visualY - 60)
      .setText(result.valid ? `${definition.word.toUpperCase()} · 点击放置` : result.reason ?? '无法召唤')
      .setColor(result.valid ? '#bffff1' : '#ff9aaa').setVisible(true);
  }

  private pointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (this.shopOpen) return;
    if (this.bookPanel.visible) {
      const column = Math.floor((pointer.x - 110) / 220);
      const row = pointer.y < 384 ? 0 : 1;
      const index = row * 4 + column;
      const module = column >= 0 && column < 4 ? DEFENSE_MODULE_BY_ID.get(this.run.selectedLoadout[index] ?? '') : undefined;
      if (module && pointer.y >= 310 && pointer.y <= 456) this.selectBookPage(module);
      return;
    }
    if (this.armedPlacementModuleId) {
      if (pointer.y < 150 || pointer.y > 560) return;
      const definition = DEFENSE_MODULE_BY_ID.get(this.armedPlacementModuleId);
      if (!definition) return;
      const existingRuntime = [...this.modules.values()].find((runtime) => {
        const halfWidth = runtime.definition.footprint.width * DEFENSE_GRID_SIZE / 2;
        return Math.abs(pointer.worldX - runtime.container.x) <= halfWidth
          && Math.abs(pointer.worldY - runtime.container.y) <= 40;
      });
      this.selectedGridX = existingRuntime?.state.gridX ?? snapWorldXToGrid(pointer.worldX);
      this.selectedGridY = existingRuntime && existingRuntime.state.gridY === 0 ? 1 : pointer.worldY < 465 ? 1 : 0;
      this.placeModule(definition.id);
      return;
    }
    if (!this.bookOpen) return;
    if (pointer.y < 190 || pointer.y > 530) return;
    const worldX = pointer.worldX;
    const gridX = snapWorldXToGrid(worldX);
    const existingRuntime = [...this.modules.values()].find((runtime) => {
      const halfWidth = runtime.definition.footprint.width * DEFENSE_GRID_SIZE / 2;
      return Math.abs(worldX - runtime.container.x) <= halfWidth
        && Math.abs(pointer.worldY - runtime.container.y) <= 38;
    });
    const existing = existingRuntime?.state;
    const gridY = pointer.worldY < 465 ? 1 : 0;
    this.selectionRevision += 1;
    if (existing) {
      const runtime = this.modules.get(existing.instanceId);
      if (!runtime) return;
      this.selectedModuleId = existing.instanceId;
      this.promptText.setText(`${runtime.definition.spellTemplates.repair}  ·  ${runtime.definition.spellTemplates.upgrade}  ·  ${runtime.definition.spellTemplates.remove}`);
      this.refreshVoiceContext();
      return;
    }
    this.selectedModuleId = undefined;
    this.selectedGridX = gridX;
    this.selectedGridY = gridY;
    const definition = this.currentBookDefinition();
    if (definition) this.promptText.setText(`念出 ${definition.word.toUpperCase()} · 召唤 ${definition.nameZh}`);
    this.refreshVoiceContext();
  };

  private pointerMove = (pointer: Phaser.Input.Pointer): void => {
    this.updateSpellCursor(pointer.worldX, pointer.worldY);
  };

  private windowPointerMove = (event: PointerEvent): void => {
    const target = event.target;
    if (target instanceof Element && target.closest('.voice-command-ui button, .write-tray, .booksmith-overlay')) return;
    const bounds = this.game.canvas.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) return;
    const logicalX = Phaser.Math.Clamp((event.clientX - bounds.left) * this.scale.gameSize.width / bounds.width, 0, this.scale.gameSize.width);
    const logicalY = Phaser.Math.Clamp((event.clientY - bounds.top) * this.scale.gameSize.height / bounds.height, 150, 525);
    const world = this.cameras.main.getWorldPoint(logicalX, logicalY);
    this.updateSpellCursor(world.x, world.y);
  };

  private updateSpellCursor(worldX: number, worldY: number): void {
    this.cursorWorldX = worldX;
    this.cursorWorldY = Phaser.Math.Clamp(worldY, 150, 525);
    this.hasCursorPosition = true;
    if (!this.armedPlacementModuleId) return;
    const hoveredRuntime = [...this.modules.values()].find((runtime) => {
      const halfWidth = runtime.definition.footprint.width * DEFENSE_GRID_SIZE / 2;
      return Math.abs(worldX - runtime.container.x) <= halfWidth
        && Math.abs(worldY - runtime.container.y) <= 40;
    });
    this.selectedGridX = hoveredRuntime?.state.gridX ?? snapWorldXToGrid(worldX);
    this.selectedGridY = hoveredRuntime && hoveredRuntime.state.gridY === 0 ? 1 : worldY < 465 ? 1 : 0;
  }

  private selectBookPage(module: DefenseModuleDefinition): void {
    this.selectedModuleId = undefined;
    this.currentPageModuleId = module.id;
    this.armedPlacementModuleId = undefined;
    this.selectionRevision += 1;
    this.promptText.setText(`念出 ${module.word.toUpperCase()} · 召唤 ${module.nameZh}`);
    this.bookPanel.setVisible(false);
    this.refreshVoiceContext();
    this.showMessage(`已翻到 ${module.nameZh} · 请念出 “${module.word}”`, '#bfffee');
  }

  private voiceResult = (result: SpeechResult & { utteranceId?: string }): void => {
    if (this.shopOpen) return;
    this.pendingAI.clear();
    const match = resolveDefenseSpell(result.transcript, this.run.selectedLoadout);
    if (!match) {
      this.showMessage('请只念一个本局物体单词 · 例如 STONE', '#ff91a3');
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: result.utteranceId, reason: 'unknown' });
      return;
    }
    const succeeded = this.executeSpell(match);
    if (succeeded) {
      if (result.utteranceId) this.completedUtterances.add(result.utteranceId);
      if (result.provider !== 'mock' && match.moduleId) {
        const word = DEFENSE_MODULE_BY_ID.get(match.moduleId)?.word;
        if (word) this.save.vocabularyMastery[word] = Math.min(100, (this.save.vocabularyMastery[word] ?? 0) + 3);
      }
      EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId: result.utteranceId });
      this.player.playCast(this.time.now);
    } else {
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: result.utteranceId, reason: 'unknown' });
    }
  };

  private voiceInterpretation = (interpretation: AIInterpretation): void => {
    if (this.shopOpen) return;
    if (this.completedUtterances.has(interpretation.utteranceId)) return;
    const pending = this.pendingAI.get(interpretation.utteranceId);
    this.pendingAI.delete(interpretation.utteranceId);
    if (!pending || pending.revision !== this.selectionRevision || interpretation.confidence < .72) return;
    const actionMap: Partial<Record<AIInterpretation['intent'], DefenseSpellMatch['action']>> = {
      PLACE_MODULE: 'place',
      REPAIR_MODULE: 'repair',
      UPGRADE_MODULE: 'upgrade',
      REMOVE_MODULE: 'remove',
      START_WAVE: 'start-wave',
    };
    const action = actionMap[interpretation.intent];
    if (!action) return;
    if (action !== 'start-wave' && (!interpretation.itemId || interpretation.itemId !== pending.allowedModuleId || !this.run.selectedLoadout.includes(interpretation.itemId))) return;
    const succeeded = this.executeSpell({ action, moduleId: interpretation.itemId, normalizedText: interpretation.naturalText });
    if (succeeded) {
      this.completedUtterances.add(interpretation.utteranceId);
      EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId: interpretation.utteranceId });
      this.player.playCast(this.time.now);
    } else {
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: interpretation.utteranceId, reason: 'unknown' });
    }
  };

  private voiceInterpretationFailed = (data: { utteranceId?: string }): void => {
    if (!data.utteranceId || !this.pendingAI.has(data.utteranceId)) return;
    this.pendingAI.delete(data.utteranceId);
    this.showMessage('未能理解这句表达 · 请按书页句式再说一次', '#ff91a3');
    EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: data.utteranceId, reason: 'unknown' });
  };

  private executeSpell(match: DefenseSpellMatch): boolean {
    if (this.shopOpen) return false;
    if (match.action === 'start-wave') {
      if (this.run.phase !== 'preparation') { this.showMessage('敌袭已经开始', '#ffcf86'); return false; }
      this.startWave();
      return true;
    }
    if (!match.moduleId) return false;
    if (match.action === 'place') return this.armPlacement(match.moduleId);
    if (!this.bookOpen) { this.showMessage('先按 B 打开魔法书，再点击要维护的物体', '#ffcf86'); return false; }
    const selected = this.selectedModuleId ? this.modules.get(this.selectedModuleId) : undefined;
    if (!selected || selected.definition.id !== match.moduleId) {
      this.showMessage(`先点击场上的 ${match.moduleId.toUpperCase()} 再维护`, '#ff91a3');
      return false;
    }
    if (match.action === 'repair') return this.repairModule(selected);
    if (match.action === 'upgrade') return this.upgradeModule(selected);
    return this.removeModule(selected);
  }

  private formulaRune(moduleId: string): FormulaRuneId | undefined {
    return this.run.formulas.find((formula) => formula.moduleId === moduleId)?.runeId;
  }

  private placementCost(definition: DefenseModuleDefinition): number {
    const base = actionCost(definition, 'place', 1, this.run.phase === 'assault');
    return Math.ceil(base * runePlacementCostMultiplier(this.formulaRune(definition.id)));
  }

  private runeName(runeId: FormulaRuneId): string {
    return runeId === 'fortify' ? '坚固' : runeId === 'efficient' ? '节能' : runeId === 'amplify' ? '增幅' : '迅捷';
  }

  private armPlacement(moduleId: string): boolean {
    const definition = DEFENSE_MODULE_BY_ID.get(moduleId);
    if (!definition || !this.run.selectedLoadout.includes(moduleId)) return false;
    const cost = this.placementCost(definition);
    if (this.run.ink < cost) {
      this.showMessage(`魔力不足 · ${definition.word.toUpperCase()} 需要 ${cost}`, '#ff91a3');
      return false;
    }
    this.armedPlacementModuleId = moduleId;
    this.currentPageModuleId = moduleId;
    this.selectedModuleId = undefined;
    this.bookOpen = false;
    this.bookPanel.setVisible(false);
    if (!this.hasCursorPosition) {
      this.cursorWorldX = this.player.x + (this.player.facing < 0 ? -256 : 256);
      this.cursorWorldY = 490;
    }
    this.updateSpellCursor(this.cursorWorldX, this.cursorWorldY);
    this.ghostVisualReady = false;
    this.selectionRevision += 1;
    this.promptText.setText(`${definition.word.toUpperCase()} 已进入游标 · 移动并点击放置`);
    this.refreshVoiceContext();
    this.showMessage(`${definition.word.toUpperCase()} · 言灵已凝聚到游标`, '#90ffe5');
    return true;
  }

  private placeModule(moduleId: string): boolean {
    const definition = DEFENSE_MODULE_BY_ID.get(moduleId);
    if (!definition) return false;
    const result = validatePlacement(definition, this.selectedGridX, this.selectedGridY, this.player.x, this.run.modules);
    if (!result.valid) { this.showMessage(result.reason ?? '无法在这里建造', '#ff91a3'); return false; }
    const runeId = this.formulaRune(moduleId);
    const cost = this.placementCost(definition);
    if (this.run.ink < cost) { this.showMessage(`魔力不足 · 需要 ${cost}`, '#ff91a3'); return false; }
    this.run.ink -= cost;
    const state: DefenseModuleState = {
      instanceId: crypto.randomUUID(), moduleId, gridX: result.gridX, gridY: result.gridY,
      level: 1, health: effectiveMaxHealth(definition, 1, runeId), investedInk: cost, runeId,
    };
    this.run.modules.push(state);
    this.addModuleRuntime(state);
    this.selectedModuleId = undefined;
    this.armedPlacementModuleId = undefined;
    this.promptText.setText('施法完成 · 再念一个物体单词');
    this.showMessage(`${definition.nameZh} 已放置 · -${cost} 魔力`, '#90ffe5');
    this.selectionRevision += 1;
    this.refreshVoiceContext();
    this.persist();
    return true;
  }

  private repairModule(runtime: ModuleRuntime): boolean {
    const maximum = effectiveMaxHealth(runtime.definition, runtime.state.level, runtime.state.runeId);
    if (runtime.state.health >= maximum) { this.showMessage('该模块不需要修复', '#ffcf86'); return false; }
    const cost = actionCost(runtime.definition, 'repair', runtime.state.level, this.run.phase === 'assault');
    if (this.run.ink < cost) { this.showMessage(`魔力不足 · 需要 ${cost}`, '#ff91a3'); return false; }
    this.run.ink -= cost;
    runtime.state.investedInk += cost;
    runtime.state.health = Math.min(maximum, runtime.state.health + maximum * .35);
    this.refreshModule(runtime);
    this.showMessage(`${runtime.definition.nameZh} 已修复 · -${cost}`, '#90ffe5');
    this.persist();
    return true;
  }

  private upgradeModule(runtime: ModuleRuntime): boolean {
    if (runtime.state.level >= 3) { this.showMessage('模块已达到最高等级', '#ffcf86'); return false; }
    const cost = actionCost(runtime.definition, 'upgrade', runtime.state.level, this.run.phase === 'assault');
    if (this.run.ink < cost) { this.showMessage(`魔力不足 · 需要 ${cost}`, '#ff91a3'); return false; }
    const oldMax = effectiveMaxHealth(runtime.definition, runtime.state.level, runtime.state.runeId);
    this.run.ink -= cost;
    runtime.state.investedInk += cost;
    runtime.state.level = (runtime.state.level + 1) as 2 | 3;
    runtime.state.health += effectiveMaxHealth(runtime.definition, runtime.state.level, runtime.state.runeId) - oldMax;
    this.refreshModule(runtime);
    this.showMessage(`${runtime.definition.nameZh} 升至 LV.${runtime.state.level}`, '#ffd77b');
    this.persist();
    return true;
  }

  private removeModule(runtime: ModuleRuntime): boolean {
    const refund = removeRefund(runtime.state, this.run.phase === 'assault');
    this.run.ink = Math.min(maxMana(this.save), this.run.ink + refund);
    this.destroyModule(runtime);
    this.showMessage(`已移除 ${runtime.definition.nameZh} · 返还 ${refund}`, '#ffcf86');
    this.selectedModuleId = undefined;
    this.selectionRevision += 1;
    this.persist();
    return true;
  }

  private restoreModules(): void { this.run.modules.forEach((state) => this.addModuleRuntime(state)); }

  private addModuleRuntime(state: DefenseModuleState): void {
    const definition = DEFENSE_MODULE_BY_ID.get(state.moduleId);
    if (!definition) return;
    const x = gridToWorldX(state.gridX, definition.footprint.width);
    const y = 493 - state.gridY * 82;
    const usesGeneratedSprite = Boolean(definition.textureKey && this.textures.exists(definition.textureKey));
    const base = this.add.rectangle(0, 17, definition.footprint.width * 58, 68, 0x07101d, usesGeneratedSprite ? 0 : .96)
      .setStrokeStyle(usesGeneratedSprite ? 0 : 2, definition.color, usesGeneratedSprite ? 0 : .72);
    const glow = this.add.rectangle(0, 17, definition.footprint.width * 50, 58, definition.color, usesGeneratedSprite ? 0 : .08);
    const icon = usesGeneratedSprite
      ? this.add.image(0, 16, definition.textureKey!).setDisplaySize(88, 88)
      : this.add.text(0, -1, definition.icon, { fontSize: definition.footprint.width > 1 ? '37px' : '32px' }).setOrigin(.5);
    const word = this.add.text(0, 41, definition.word.toUpperCase(), { fontFamily: 'Arial', fontSize: '8px', fontStyle: 'bold', color: '#eaf4ff', letterSpacing: 1.2 }).setOrigin(.5);
    if (usesGeneratedSprite) word.setVisible(false);
    const level = this.add.text(definition.footprint.width * 29 - 5, -14, `Ⅰ`.repeat(state.level), { fontFamily: 'Arial', fontSize: '8px', color: '#ffe394' }).setOrigin(1, .5);
    const barBg = this.add.rectangle(0, 57, definition.footprint.width * 52, 4, 0x02050a, .9);
    const healthBar = this.add.rectangle(-definition.footprint.width * 26, 57, definition.footprint.width * 52, 3, definition.color, .9).setOrigin(0, .5);
    const container = this.add.container(x, y, [base, glow, icon, word, level, barBg, healthBar]).setDepth(12);
    let platform: Phaser.GameObjects.Rectangle | undefined;
    if (definition.stackable || definition.category === 'barrier') {
      platform = this.add.rectangle(x, y - 19, definition.footprint.width * DEFENSE_GRID_SIZE - 8, 12, 0xffffff, 0);
      this.physics.add.existing(platform, true);
      this.modulePlatforms.add(platform);
    }
    const runtime: ModuleRuntime = { state, definition, container, healthBar, cooldownAt: 0, platform };
    this.modules.set(state.instanceId, runtime);
    this.refreshModule(runtime);
    this.tweens.add({ targets: container, scale: { from: .25, to: 1 }, alpha: { from: .1, to: 1 }, duration: 240, ease: 'Back.out' });
  }

  private refreshModule(runtime: ModuleRuntime): void {
    const ratio = Phaser.Math.Clamp(runtime.state.health / effectiveMaxHealth(runtime.definition, runtime.state.level, runtime.state.runeId), 0, 1);
    runtime.healthBar.displayWidth = runtime.definition.footprint.width * 52 * ratio;
    runtime.container.setAlpha(runtime.state.health > 0 ? 1 : .3);
  }

  private destroyModule(runtime: ModuleRuntime): void {
    this.modules.delete(runtime.state.instanceId);
    this.run.modules = this.run.modules.filter((state) => state.instanceId !== runtime.state.instanceId);
    runtime.platform?.destroy();
    runtime.container.destroy();
  }

  private startPreparation(seconds: number): void {
    this.run.phase = 'preparation';
    this.expectedSpawns = 0;
    this.spawned = 0;
    this.phaseEndsAt = this.time.now + seconds * 1000;
    this.showMessage(requiresManualReady(this.run.wave)
      ? '先安心构筑防线 · 只有点击右上角 READY 才会开始第一波'
      : `第 ${this.run.wave} 波准备 · 完成后点击 READY 可提前开战`, '#dffefa');
    this.persist();
  }

  private startWave(): void {
    if (this.run.phase !== 'preparation' || this.shopOpen) return;
    this.run.phase = 'assault';
    const definition = DEFENSE_WAVES[this.run.wave - 1];
    this.expectedSpawns = definition.spawns.length;
    this.spawned = 0;
    this.showMessage(this.run.wave === 8 ? '双侧 Boss 已突破裂隙' : `第 ${this.run.wave} 波敌袭`, '#ff8296');
    definition.spawns.forEach((spawn) => {
      this.time.delayedCall(spawn.delayMs, () => {
        if (this.run.phase !== 'assault' || this.ended) return;
        this.spawnEnemy(spawn.kind, spawn.side);
        this.spawned += 1;
      });
    });
    this.persist();
  }

  private spawnEnemy(kind: DefenseEnemyKind, side: 'left' | 'right'): void {
    if (this.enemies.filter((enemy) => !enemy.dead).length >= 35) {
      this.time.delayedCall(400, () => this.spawnEnemy(kind, side));
      return;
    }
    const stats = ENEMY_STATS[kind];
    const fighter = new Enemy(this, DEFENSE_PORTAL_X[side], 485);
    fighter.stats.maxHealth = stats.hp;
    fighter.stats.health = stats.hp;
    fighter.rig.setVisualScale(stats.scale);
    fighter.rig.setPalette(stats.color, kind === 'boss' ? 0xffd96c : 0x9f6bff);
    fighter.facing = side === 'left' ? 1 : -1;
    this.physics.add.collider(fighter, this.ground);
    this.enemies.push({ fighter, kind, side, reward: stats.reward, goldReward: stats.gold, damage: stats.damage, attackRange: stats.range, attackAt: 0, slowedUntil: 0, stunnedUntil: 0, dead: false });
  }

  private updateEnemies(time: number, delta: number): void {
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const fighter = enemy.fighter;
      if (fighter.stats.health <= 0) { this.killEnemy(enemy); continue; }
      if (time < enemy.stunnedUntil) { fighter.setMovementSmoothed(0, delta); fighter.animate(time, delta); continue; }
      const targetModule = this.enemyTargetModule(enemy);
      const playerDistance = !this.player.defeated ? Math.abs(this.player.x - fighter.x) : Number.POSITIVE_INFINITY;
      if (playerDistance < 70) {
        fighter.setMovementSmoothed(0, delta);
        if (time >= enemy.attackAt) { enemy.attackAt = time + 850; this.damagePlayer(enemy.damage); fighter.beginAttack(time, 500, 1); }
      } else if (targetModule) {
        const targetX = targetModule.container.x;
        const distance = Math.abs(targetX - fighter.x);
        if (distance <= enemy.attackRange) {
          fighter.setMovementSmoothed(0, delta);
          if (time >= enemy.attackAt) {
            enemy.attackAt = time + (enemy.kind === 'boss' ? 700 : 950);
            const multiplier = enemy.kind === 'sapper' ? 1.65 : 1;
            this.damageModule(targetModule, enemy.damage * multiplier);
            fighter.beginAttack(time, 520, enemy.kind === 'boss' ? 2 : 0);
          }
        } else {
          const direction = targetX > fighter.x ? 1 : -1;
          this.moveEnemy(enemy, direction, time);
        }
      } else {
        const distance = Math.abs(DEFENSE_CORE_X - fighter.x);
        if (distance <= enemy.attackRange + 55) {
          fighter.setMovementSmoothed(0, delta);
          if (time >= enemy.attackAt) { enemy.attackAt = time + 900; this.damageCore(enemy.damage); fighter.beginAttack(time, 520, 2); }
        } else {
          const direction = DEFENSE_CORE_X > fighter.x ? 1 : -1;
          this.moveEnemy(enemy, direction, time);
        }
      }
      fighter.animate(time, delta);
    }
  }

  private moveEnemy(enemy: EnemyRuntime, direction: 1 | -1, time: number): void {
    const speed = ENEMY_STATS[enemy.kind].speed * (time < enemy.slowedUntil ? .62 : 1);
    enemy.fighter.facing = direction;
    enemy.fighter.setFlipX(direction < 0);
    enemy.fighter.setVelocityX(direction * speed);
  }

  private enemyTargetModule(enemy: EnemyRuntime): ModuleRuntime | undefined {
    const living = [...this.modules.values()].filter((module) => module.state.health > 0);
    if (!living.length) return undefined;
    if (enemy.kind === 'ranged') {
      const vulnerable = living.filter((module) => module.definition.category === 'support' || module.definition.category === 'economy');
      const inRange = vulnerable.filter((module) => Math.abs(module.container.x - enemy.fighter.x) <= enemy.attackRange);
      if (inRange.length) return inRange.sort((a, b) => Math.abs(a.container.x - enemy.fighter.x) - Math.abs(b.container.x - enemy.fighter.x))[0];
    }
    const blockers = living.filter((module) => module.definition.category === 'barrier'
      && (enemy.side === 'left' ? module.container.x > enemy.fighter.x && module.container.x < DEFENSE_CORE_X : module.container.x < enemy.fighter.x && module.container.x > DEFENSE_CORE_X));
    return blockers.sort((a, b) => Math.abs(a.container.x - enemy.fighter.x) - Math.abs(b.container.x - enemy.fighter.x))[0];
  }

  private updateModules(time: number): void {
    for (const module of this.modules.values()) {
      if (module.state.health <= 0 || time < module.cooldownAt) continue;
      const levelPower = effectMultiplier(module.state.level, module.state.runeId);
      const clockBoost = (this.auraCount(module, 'clock') > 0 ? .8 : 1) * runeCooldownMultiplier(module.state.runeId);
      const lampBoost = this.auraCount(module, 'lamp') > 0 ? 1.25 : 1;
      if (module.definition.id === 'coin') {
        module.cooldownAt = time + 10000 * clockBoost;
        this.run.gold += Math.max(1, Math.round(2 * levelPower));
        this.modulePulse(module, 0xffd34e);
        continue;
      }
      if (module.definition.id === 'apple') {
        module.cooldownAt = time + 2000 * clockBoost;
        if (!this.player.defeated) this.player.stats.health = Math.min(this.player.stats.maxHealth, this.player.stats.health + 3 * levelPower);
        if (Math.abs(module.container.x - DEFENSE_CORE_X) <= 230) {
          this.run.coreHealth = Math.min(1200, this.run.coreHealth + 1.5 * levelPower);
        }
        for (const neighbor of this.modules.values()) {
          if (Math.abs(neighbor.container.x - module.container.x) <= 180) {
            const neighborMaximum = effectiveMaxHealth(neighbor.definition, neighbor.state.level, neighbor.state.runeId);
            neighbor.state.health = Math.min(neighborMaximum, neighbor.state.health + neighborMaximum * .018 * levelPower);
            this.refreshModule(neighbor);
          }
        }
        this.modulePulse(module, 0xff6b7b);
        continue;
      }
      if (module.definition.category === 'barrier' || module.definition.id === 'clock' || module.definition.id === 'lamp') continue;
      const baseRange = module.definition.id === 'bottle' ? 430 : module.definition.id === 'statue' ? 370 : module.definition.id === 'bell' ? 310 : module.definition.id === 'lantern' ? 185 : module.definition.id === 'bamboo' ? 72 : 175;
      const targets = this.enemies.filter((enemy) => !enemy.dead && Math.abs(enemy.fighter.x - module.container.x) <= baseRange * lampBoost);
      if (!targets.length) continue;
      const target = targets.sort((a, b) => Math.abs(a.fighter.x - DEFENSE_CORE_X) - Math.abs(b.fighter.x - DEFENSE_CORE_X))[0];
      if (module.definition.id === 'bell') {
        module.cooldownAt = time + 3100 * clockBoost;
        targets.forEach((enemy) => { enemy.slowedUntil = time + 2200 * levelPower; enemy.stunnedUntil = time + 280; });
        this.modulePulse(module, 0xffe694);
      } else if (module.definition.id === 'bottle') {
        module.cooldownAt = time + 1850 * clockBoost;
        targets.filter((enemy) => Math.abs(enemy.fighter.x - target.fighter.x) < 105).forEach((enemy) => { enemy.fighter.stats.health -= 22 * levelPower; enemy.fighter.playHit(time); });
        this.moduleShot(module, target.fighter.x, 0x7dffb2, true);
      } else if (module.definition.id === 'lantern') {
        module.cooldownAt = time + 780 * clockBoost;
        targets.forEach((enemy) => { enemy.fighter.stats.health -= 7 * levelPower; });
        this.modulePulse(module, 0xff755e);
      } else if (module.definition.id === 'bamboo') {
        module.cooldownAt = time + 1250 * clockBoost;
        target.fighter.stats.health -= 32 * levelPower;
        target.fighter.setVelocityY(-180);
        this.moduleShot(module, target.fighter.x, 0x66e28b, true);
      } else {
        const statue = module.definition.id === 'statue';
        module.cooldownAt = time + (statue ? 1180 : 880) * clockBoost;
        target.fighter.stats.health -= (statue ? 25 : 18) * levelPower;
        target.fighter.playHit(time);
        this.moduleShot(module, target.fighter.x, statue ? 0x90a8ff : 0xffd77b);
      }
    }
  }

  private auraCount(module: ModuleRuntime, id: string): number {
    return [...this.modules.values()].filter((candidate) => candidate.definition.id === id && candidate.state.health > 0 && Math.abs(candidate.container.x - module.container.x) <= 260).length;
  }

  private modulePulse(module: ModuleRuntime, color: number): void {
    const ring = this.add.circle(module.container.x, module.container.y, 24, color, .12).setStrokeStyle(3, color, .7).setDepth(11);
    this.tweens.add({ targets: ring, scale: 3.3, alpha: 0, duration: 420, onComplete: () => ring.destroy() });
  }

  private moduleShot(module: ModuleRuntime, targetX: number, color: number, splash = false): void {
    const shot = this.add.circle(module.container.x, module.container.y - 18, splash ? 7 : 4, color, .96).setDepth(20).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: shot, x: targetX, y: 500, duration: splash ? 260 : 150, ease: 'Sine.in', onComplete: () => {
      if (splash) {
        const burst = this.add.circle(targetX, 500, 12, color, .25).setStrokeStyle(3, color, .8).setDepth(20);
        this.tweens.add({ targets: burst, scale: 4, alpha: 0, duration: 240, onComplete: () => burst.destroy() });
      }
      shot.destroy();
    } });
  }

  private damageModule(module: ModuleRuntime, amount: number): void {
    module.state.health = Math.max(0, module.state.health - amount);
    this.refreshModule(module);
    this.cameras.main.shake(70, .002);
    if (module.state.health <= 0) {
      this.showMessage(`${module.definition.nameZh} 被摧毁`, '#ff8296');
      if (this.selectedModuleId === module.state.instanceId) { this.selectedModuleId = undefined; this.selectionRevision += 1; }
      this.destroyModule(module);
      this.persist();
    }
  }

  private damagePlayer(amount: number): void {
    if (this.player.defeated || this.time.now < this.player.invulnerableUntil) return;
    this.player.stats.health = Math.max(0, this.player.stats.health - amount);
    this.player.playHit(this.time.now);
    if (this.player.stats.health <= 0) {
      if (this.run.reviveReady) {
        this.run.reviveReady = false;
        this.player.stats.health = this.player.stats.maxHealth;
        this.player.invulnerableUntil = this.time.now + 1200;
        this.showMessage('重生卷轴燃烧 · 立即满血复苏', '#e0b5ff');
        this.refreshScrollBar();
        this.persist();
        return;
      }
      this.player.defeat();
      this.playerRespawnsAt = this.time.now + 5000;
      this.run.ink = Math.floor(this.run.ink * .8);
      this.showMessage('施法者倒下 · 5秒后在魔法书匠身边复苏 · 魔力 -20%', '#ff8296');
    }
  }

  private respawnPlayer(): void {
    this.player.destroy();
    this.createPlayer();
    this.player.stats.health = this.player.stats.maxHealth;
    this.run.playerHealth = this.player.stats.health;
    this.showMessage('施法者已复苏', '#90ffe5');
  }

  private damageCore(amount: number): void {
    const wardAbsorbed = Math.min(this.run.merchantWard, amount);
    this.run.merchantWard -= wardAbsorbed;
    const remainingDamage = amount - wardAbsorbed;
    this.run.coreHealth = Math.max(0, this.run.coreHealth - remainingDamage);
    this.cameras.main.shake(120, .005);
    this.coreMerchant.setTintFill(0xff7085).setAlpha(.68);
    this.time.delayedCall(110, () => this.coreMerchant?.clearTint().setAlpha(1));
    this.tweens.add({ targets: this.coreAura, alpha: .95, scaleX: 1.2, scaleY: 1.14, duration: 80, yoyo: true });
    if (wardAbsorbed > 0) this.showMessage(`守护结界吸收 ${Math.round(wardAbsorbed)} 点伤害`, '#ffe18b');
    if (this.run.coreHealth <= 0) this.finishRun(false);
  }

  private killEnemy(enemy: EnemyRuntime): void {
    if (enemy.dead) return;
    enemy.dead = true;
    this.run.ink = Math.min(maxMana(this.save), this.run.ink + enemy.reward);
    this.run.gold += enemy.goldReward;
    this.killed += 1;
    this.totalKillsThisRun += 1;
    enemy.fighter.defeat();
    this.time.delayedCall(420, () => enemy.fighter.destroy());
  }

  private completeWave(): void {
    this.expectedSpawns = 0;
    if (this.run.wave >= 8) { this.finishRun(true); return; }
    const reward = 35 + this.run.wave * 5;
    const goldReward = 8 + this.run.wave * 2;
    this.run.ink = Math.min(maxMana(this.save), this.run.ink + reward);
    this.run.gold += goldReward;
    this.run.wave += 1;
    this.startPreparation(wavePreparationSeconds(this.run.wave));
    this.showMessage(`防线守住 · +${reward} 魔力 · +${goldReward} 金币`, '#90ffe5');
  }

  private finishRun(won: boolean): void {
    if (this.ended) return;
    this.ended = true;
    this.run.phase = won ? 'victory' : 'defeat';
    const permanentReward = (won ? 160 : Math.max(10, this.run.wave * 12)) + this.run.gold;
    this.save.player.coins += permanentReward;
    this.save.defense.bestWave = Math.max(this.save.defense.bestWave, this.run.wave);
    this.save.defense.totalKills += this.totalKillsThisRun;
    if (won) this.save.defense.wins += 1;
    this.save.activeDefenseRun = undefined;
    SaveManager.save(this.save);
    this.cameras.main.fadeOut(420, 2, 3, 10);
    this.time.delayedCall(430, () => this.scene.start('DefenseResultScene', {
      won, wave: this.run.wave, kills: this.totalKillsThisRun, coreHealth: Math.round(this.run.coreHealth), reward: permanentReward,
    }));
  }

  private toggleBook(): void {
    if (this.shopOpen) return;
    this.bookOpen = !this.bookOpen;
    this.bookPanel.setVisible(this.bookOpen);
    this.armedPlacementModuleId = undefined;
    if (!this.bookOpen) {
      this.selectedModuleId = undefined;
      this.promptText.setText('念出物体单词 · 例如 STONE');
    } else {
      const definition = this.currentBookDefinition();
      this.promptText.setText(definition ? `念出 ${definition.word.toUpperCase()}` : '选择一本魔法书页');
    }
    this.selectionRevision += 1;
    this.refreshVoiceContext();
  }

  private closeBook(): void {
    if (!this.bookOpen) return;
    this.bookOpen = false;
    this.bookPanel.setVisible(false);
    this.selectedModuleId = undefined;
    this.armedPlacementModuleId = undefined;
    this.promptText.setText('念出物体单词 · 例如 STONE');
    this.selectionRevision += 1;
    this.refreshVoiceContext();
  }

  private currentBookDefinition(): DefenseModuleDefinition | undefined {
    return DEFENSE_MODULE_BY_ID.get(this.armedPlacementModuleId ?? this.currentPageModuleId ?? this.run.selectedLoadout[0]);
  }

  private updateHud(): void {
    const manaMaximum = maxMana(this.save);
    this.hudWave.setText(`WAVE ${this.run.wave}/8 · ${this.run.phase === 'preparation' ? '准备' : '敌袭'}`);
    this.hudInk.setText(`${Math.floor(this.run.ink)}/${manaMaximum}`);
    this.hudGold.setText(`◆ ${Math.floor(this.run.gold)}`);
    this.hudCore.setText(`魔法师 ${Math.ceil(this.run.coreHealth)}/1200${this.run.merchantWard > 0 ? ` · ◈${Math.ceil(this.run.merchantWard)}` : ''}`);
    this.hudPlayer.setText(this.player?.defeated
      ? `复苏 ${Math.max(0, Math.ceil((this.playerRespawnsAt - this.time.now) / 1000))}s`
      : `${Math.ceil(this.player?.stats.health ?? 0)}/${this.player?.stats.maxHealth ?? 100}`);
    const healthRatio = this.player?.defeated ? 0 : Phaser.Math.Clamp((this.player?.stats.health ?? 0) / (this.player?.stats.maxHealth ?? 100), 0, 1);
    this.hudHealthFill.displayWidth = 172 * healthRatio;
    this.hudManaFill.displayWidth = 172 * Phaser.Math.Clamp(this.run.ink / manaMaximum, 0, 1);
    this.waveButtonLabel.setText('READY');
    this.waveButton.setVisible(this.run.phase === 'preparation' && !this.shopOpen);
  }

  private showMessage(value: string, color = '#ffffff'): void {
    this.messageText.setText(value).setColor(color).setAlpha(1);
    this.tweens.killTweensOf(this.messageText);
    this.tweens.add({ targets: this.messageText, alpha: .25, delay: 1600, duration: 500 });
  }

  private persist(): void {
    this.run.playerHealth = this.player?.stats.health ?? this.run.playerHealth;
    this.save.activeDefenseRun = structuredClone(this.run);
    SaveManager.save(this.save);
  }

  private refreshVoiceContext(): void {
    const selected = this.selectedModuleId ? this.modules.get(this.selectedModuleId) : undefined;
    this.voice?.setInterpretationContext({
      mode: 'tower-defense',
      phase: this.run.phase,
      bookOpen: this.bookOpen || Boolean(this.armedPlacementModuleId),
      allowedActions: selected ? ['REPAIR_MODULE', 'UPGRADE_MODULE', 'REMOVE_MODULE'] : ['PLACE_MODULE', 'START_WAVE'],
      allowedModuleIds: this.run.selectedLoadout,
      selectedModuleId: selected?.definition.id ?? null,
      armedModuleId: this.armedPlacementModuleId ?? null,
      selectionRevision: this.selectionRevision,
    });
  }

  private textFocus = (value: boolean): void => { this.inputFocused = value; };

  private shutdown(): void {
    if (!this.ended) this.persist();
    this.voice?.destroy();
    this.voice = undefined;
    this.booksmithOverlay?.destroy();
    this.booksmithOverlay = undefined;
    this.touch?.destroy();
    this.touch = undefined;
    EventBus.off(GameEvents.VOICE_RESULT, this.voiceResult);
    EventBus.off(GameEvents.VOICE_INTERPRETATION, this.voiceInterpretation);
    EventBus.off(GameEvents.VOICE_INTERPRETATION_FAILED, this.voiceInterpretationFailed);
    EventBus.off(GameEvents.TEXT_INPUT_FOCUS, this.textFocus);
    this.input.off('pointerdown', this.pointerDown);
    this.input.off('pointermove', this.pointerMove);
    window.removeEventListener('pointermove', this.windowPointerMove);
    document.querySelector('#dom-overlay')?.replaceChildren();
  }
}
