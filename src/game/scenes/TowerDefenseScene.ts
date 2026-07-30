import Phaser from 'phaser';
import { AudioManager } from '../../audio/AudioManager';
import { VocabularyProgress } from '../../language/VocabularyProgress';
import type { GameplayCommand } from '../../language/GameplayCommand';
import { SaveManager } from '../../storage/SaveManager';
import type { SpeechResult } from '../../voice/SpeechProvider';
import { contributesToOralMastery } from '../../voice/VoiceFeedback';
import type { AIInterpretation } from '../../voice/VoiceTypes';
import { getArena, type ArenaDefinition } from '../arena/BattleContent';
import { Enemy } from '../entities/Enemy';
import { Player } from '../entities/Player';
import { EventBus } from '../events/EventBus';
import { GameEvents } from '../events/GameEvents';
import { KeyboardControls } from '../input/KeyboardControls';
import { CommandBlockTouchControls } from '../input/CommandBlockTouchControls';
import {
  getResourceDefinition, getStructureDefinition, getTowerDefenseArena,
  isResourceKind, isStructureKind, type ResourceKind, type StructureKind,
} from '../tower-defense/TowerDefenseContent';
import { ResourceEconomy } from '../tower-defense/ResourceEconomy';
import { StructurePlacementSystem } from '../tower-defense/StructurePlacementSystem';
import { TowerDefenseIntentResolver } from '../tower-defense/TowerDefenseIntentResolver';
import { WaveController, type WaveDefinition } from '../tower-defense/WaveController';
import { VoiceOverlay } from '../ui/VoiceOverlay';

export interface TowerDefenseRunStats {
  won: boolean;
  wavesCleared: number;
  totalWaves: number;
  structuresBuilt: number;
  resourcesGathered: number;
  rewardCoins: number;
  rewardXp: number;
}

// Phase 1 scope: exactly one wave, one stationary enemy (same "doesn't move,
// just fires timed projectiles" behavior CommandBlockScene.ts already uses —
// real multi-enemy movement/aggro AI is explicitly Phase 2 work, see plan).
// The point of this slice is proving voice -> gather/build -> matters, not
// combat depth: the watchtower structure is the player's actual offense here,
// on theme for "tower defense" (you place towers, you don't just punch).
const PHASE_1_WAVES: readonly WaveDefinition[] = [
  { index: 0, enemyCount: 1, prepMs: 6000 },
];

export class TowerDefenseScene extends Phaser.Scene {
  private arena!: ArenaDefinition;
  private player!: Player;
  private enemy!: Enemy;
  private keyboard!: KeyboardControls;
  private touch?: CommandBlockTouchControls;
  private voiceOverlay!: VoiceOverlay;
  private waves!: WaveController;
  private economy!: ResourceEconomy;
  private structures!: StructurePlacementSystem;
  private readonly resolver = new TowerDefenseIntentResolver();
  private readonly audio = new AudioManager();
  private readonly vocabulary = new VocabularyProgress();
  private readonly pendingAI = new Map<string, string>();
  private basePlatforms!: Phaser.Physics.Arcade.StaticGroup;
  private projectiles: Phaser.Physics.Arcade.Image[] = [];
  private lastProjectileAt = 0;
  private structuresBuilt = 0;
  private resourcesGathered = 0;
  private statusText!: Phaser.GameObjects.Text;
  private phaseText!: Phaser.GameObjects.Text;
  private resourceText!: Phaser.GameObjects.Text;
  private playerHealthBar!: Phaser.GameObjects.Rectangle;
  private enemyHealthBar!: Phaser.GameObjects.Rectangle;
  private textInputFocused = false;
  private runEnded = false;
  private reducedMotion = false;

  constructor() { super('TowerDefenseScene'); }

  create(): void {
    document.querySelector('#dom-overlay')?.replaceChildren();
    const save = SaveManager.load();
    this.arena = getArena(save.selectedArenaId);
    const tdArena = getTowerDefenseArena('workshop');
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.physics.world.setBounds(0, 0, 1280, 760);
    this.createTextures();
    this.createArena();

    this.player = new Player(this, 200, 470, save.player.maxHealth, save.player.maxStamina);
    this.enemy = new Enemy(this, 1080, 450);
    this.enemy.setTint(0x9aa4b8); // dimmed until combat begins
    this.physics.add.collider(this.player, this.basePlatforms);
    this.physics.add.collider(this.enemy, this.basePlatforms);
    this.keyboard = new KeyboardControls(this);
    if (window.innerWidth <= 1000 || window.innerHeight <= 520) {
      this.touch = new CommandBlockTouchControls(this, this.arena.accent);
    }

    this.waves = new WaveController(PHASE_1_WAVES);
    this.economy = new ResourceEconomy(tdArena.startingResources);
    this.structures = new StructurePlacementSystem(this, () => [this.enemy]);
    this.physics.add.collider(this.player, this.structures.blockingColliders);
    this.physics.add.collider(this.enemy, this.structures.blockingColliders);

    this.createHud();
    this.voiceOverlay = new VoiceOverlay('tower-defense', {
      title: '塔防指令',
      dictionary: [
        { word: 'wood', chinese: '木材', effect: '采集资源' },
        { word: 'wall', chinese: '城墙', effect: '建造 · 挡住敌人' },
        { word: 'watchtower', chinese: '哨塔', effect: '建造 · 持续攻击' },
      ],
      patterns: ['I need more wood.', 'Build a wall here.', 'I need a tower.'],
      placeholder: '写下你想做的事，例如 I need more wood',
    });
    EventBus.on(GameEvents.VOICE_RESULT, this.handleVoiceResult, this);
    EventBus.on(GameEvents.VOICE_INTERPRETATION, this.handleVoiceInterpretation, this);
    EventBus.on(GameEvents.TEXT_INPUT_FOCUS, this.handleTextFocus, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    this.cameras.main.fadeIn(this.reducedMotion ? 100 : 380, 3, 5, 13);

    this.time.delayedCall(400, () => {
      this.waves.startPrep(Date.now());
      this.refreshHud();
    });
  }

  update(time: number, delta: number): void {
    if (this.runEnded) {
      this.player.animate(time, delta);
      this.enemy.animate(time, delta);
      return;
    }
    const now = Date.now();
    const movement = this.textInputFocused ? 0 : this.keyboard.movement || this.touch?.movement || 0;
    this.player.setMovement(movement);
    if (!this.textInputFocused && (this.keyboard.jumpPressed || this.touch?.consumeJump())) {
      this.player.jump();
      this.audio.play('jump');
    }
    this.enemy.setMovement(0); // Phase 1: stationary target, see class comment
    this.player.animate(time, delta);
    this.enemy.animate(time, delta);

    const waveEvent = this.waves.tick(now);
    if (waveEvent === 'wave-started') this.onWaveStarted();

    this.structures.update(delta);
    if (this.waves.isCombat) {
      if (this.enemy.stats.health <= 0 && this.enemy.active) this.onEnemyDefeated(now);
      if (now - this.lastProjectileAt >= 2600) {
        this.lastProjectileAt = now;
        this.fireProjectile();
      }
    }
    this.projectiles = this.projectiles.filter((projectile) => {
      if (!projectile.active) return false;
      if (projectile.x < -100 || projectile.x > 1380 || projectile.y < -100 || projectile.y > 800) {
        projectile.destroy();
        return false;
      }
      return true;
    });

    if (this.player.y > 748) this.handleFall();
    if (this.player.stats.health <= 0) this.finishRun(false);

    this.refreshHud();
  }

  private onWaveStarted(): void {
    this.enemy.clearTint();
    this.statusText.setText('战斗开始 · 敌人苏醒了').setColor('#ff7890');
    this.cameras.main.flash(this.reducedMotion ? 80 : 170, 28, 52, 72, false);
  }

  private onEnemyDefeated(now: number): void {
    this.enemy.active = false; // guard against double-trigger before it's visually removed
    this.enemy.setAlpha(0.001);
    const outcome = this.waves.enemyDefeated(now);
    if (outcome === 'run-won') {
      this.finishRun(true);
    } else if (outcome === 'wave-cleared') {
      this.enemy.setTint(0x9aa4b8);
      this.statusText.setText('这一波清空了 · 准备下一波').setColor(this.arena.accentCss);
    }
  }

  private createTextures(): void {
    if (!this.textures.exists('fighter-player')) this.drawFighterTexture('fighter-player', 0x4de6c8);
    if (!this.textures.exists('fighter-enemy')) this.drawFighterTexture('fighter-enemy', 0xff6279);
    if (!this.textures.exists('td-projectile')) {
      const graphics = this.make.graphics({ x: 0, y: 0 }, false);
      graphics.fillStyle(0xffffff, .18).fillCircle(18, 18, 17);
      graphics.fillStyle(this.arena.accent, .85).fillCircle(18, 18, 9);
      graphics.lineStyle(2, 0xffffff, .88).strokeCircle(18, 18, 13);
      graphics.generateTexture('td-projectile', 36, 36);
      graphics.destroy();
    }
  }

  private drawFighterTexture(key: string, color: number): void {
    const graphics = this.make.graphics({ x: 0, y: 0 }, false);
    graphics.lineStyle(10, color, 1).strokeCircle(48, 30, 22);
    graphics.lineBetween(48, 53, 48, 92);
    graphics.lineBetween(48, 63, 17, 82);
    graphics.lineBetween(48, 63, 78, 47);
    graphics.lineBetween(48, 91, 23, 126);
    graphics.lineBetween(48, 91, 76, 126);
    graphics.generateTexture(key, 96, 136);
    graphics.destroy();
  }

  private createArena(): void {
    this.cameras.main.setBackgroundColor('#050814');
    const backdrop = this.add.image(640, 360, this.arena.textureKey).setDisplaySize(1304, 734).setDepth(-20);
    if (!this.reducedMotion) {
      this.tweens.add({ targets: backdrop, x: 647, y: 356, duration: 13000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    this.add.rectangle(640, 360, 1280, 720, 0x030611, .28).setDepth(-19);
    this.basePlatforms = this.physics.add.staticGroup();
    // A single flat defense line — tower defense is about the ground you hold, not platforming.
    this.add.rectangle(640, 590, 1220, 20, this.arena.accent, .12).setDepth(2);
    const collider = this.add.rectangle(640, 590, 1280, 40, 0xffffff, .001);
    this.basePlatforms.add(collider);
    (collider.body as Phaser.Physics.Arcade.StaticBody).updateFromGameObject();
  }

  private createHud(): void {
    this.add.text(42, 20, 'PLAYER', {
      fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: this.arena.accentCss, letterSpacing: 3,
    }).setDepth(40);
    this.add.rectangle(42, 48, 286, 12, 0x07101f, .9).setOrigin(0, .5).setDepth(40);
    this.playerHealthBar = this.add.rectangle(42, 48, 286, 8, this.arena.accent, .96).setOrigin(0, .5).setDepth(41);
    this.add.text(1238, 20, 'ENEMY', {
      fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#ff7890', letterSpacing: 3,
    }).setOrigin(1, 0).setDepth(40);
    this.add.rectangle(952, 48, 286, 12, 0x07101f, .9).setOrigin(0, .5).setDepth(40);
    this.enemyHealthBar = this.add.rectangle(1238, 48, 286, 8, 0xff657d, .9).setOrigin(1, .5).setDepth(41);

    this.phaseText = this.add.text(640, 20, '', {
      fontFamily: 'Arial', fontSize: '9px', fontStyle: 'bold', color: '#8b9bb4', letterSpacing: 3,
    }).setOrigin(.5).setDepth(40);
    this.resourceText = this.add.text(640, 46, '', {
      fontFamily: 'Arial Black, Arial', fontSize: '18px', color: '#f8fbff', letterSpacing: 1,
    }).setOrigin(.5).setDepth(40);
    this.statusText = this.add.text(640, 200, '说出你想做的事 · 例如 "I need more wood"', {
      fontFamily: 'Arial Black, Arial', fontSize: '17px', color: '#f7faff',
      fixedWidth: 900, align: 'center',
    }).setOrigin(.5, 0).setDepth(32).setShadow(0, 4, '#000000', 9);

    this.add.text(640, 696, 'A / D 移动  ·  W 跳跃  ·  L 言灵  ·  N 念写', {
      fontFamily: 'Arial', fontSize: '8px', color: '#71819b', letterSpacing: 2,
    }).setOrigin(.5).setDepth(45);
  }

  // ============ Voice handling (local resolver first, AI fallback for UNKNOWN — same pattern as BattleScene.ts) ============
  private handleVoiceResult(result: SpeechResult): void {
    if (this.runEnded) return;
    const command = this.resolver.resolve(result, 0);
    if (command.intent === 'UNKNOWN') {
      if (result.utteranceId) this.pendingAI.set(result.utteranceId, result.transcript);
      this.statusText.setText('AI 正在理解自由表达 …').setColor('#ffcf5c');
      return;
    }
    this.executeCommand(command, result.provider, result.utteranceId);
  }

  private handleVoiceInterpretation(result: AIInterpretation): void {
    const raw = this.pendingAI.get(result.utteranceId);
    if (!raw) return;
    this.pendingAI.delete(result.utteranceId);
    if (result.confidence < 0.65 || result.intent === 'UNKNOWN') {
      this.statusText.setText(`系统理解：${result.naturalText} · 暂无可执行动作`).setColor('#ffcf5c');
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: result.utteranceId, reason: 'unknown' });
      return;
    }
    const command: GameplayCommand = {
      intent: result.intent, itemId: result.itemId, rawTranscript: raw,
      normalizedTranscript: raw.toLowerCase(), confidence: result.confidence, languageScore: 0,
    };
    this.executeCommand(command, 'ai', result.utteranceId);
  }

  private executeCommand(command: GameplayCommand, provider: string, utteranceId?: string): void {
    if (command.intent === 'BUILD_STRUCTURE' && command.itemId && isStructureKind(command.itemId)) {
      this.attemptBuild(command.itemId, command.languageScore, provider, utteranceId);
      return;
    }
    if (command.intent === 'GATHER_RESOURCE' && command.itemId && isResourceKind(command.itemId)) {
      this.attemptGather(command.itemId, command.languageScore, provider, utteranceId);
      return;
    }
    this.statusText.setText('这句话本局用不上 · 试试建造或采集').setColor('#ffcf5c');
    EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId, reason: 'not-in-lesson' });
  }

  private attemptBuild(kind: StructureKind, languageScore: number, provider: string, utteranceId?: string): void {
    const spend = this.economy.spendOnStructure(kind, languageScore);
    if (!spend.affordable) {
      this.statusText.setText(`木材不够 · 还需要更多才能建造 ${getStructureDefinition(kind).labelZh}`).setColor('#ff7890');
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId, reason: 'confusable' });
      return;
    }
    const x = Phaser.Math.Clamp(this.player.x + this.player.facing * 130, 120, 1160);
    this.structures.build(kind, x, 540);
    this.structuresBuilt += 1;
    if (contributesToOralMastery(provider)) this.vocabulary.recordVocabulary(kind, languageScore, true);
    this.audio.play('success');
    this.player.playCast(this.time.now);
    this.statusText
      .setText(`已建造 ${getStructureDefinition(kind).labelZh} · +${commandScoreLabel(languageScore)}`)
      .setColor(this.arena.accentCss);
    EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId, challenge: false });
  }

  private attemptGather(kind: ResourceKind, languageScore: number, provider: string, utteranceId?: string): void {
    const result = this.economy.gather(kind, languageScore);
    this.resourcesGathered += result.amount;
    if (contributesToOralMastery(provider)) this.vocabulary.recordVocabulary(kind, languageScore, true);
    this.audio.play('success');
    this.player.playCast(this.time.now);
    this.statusText
      .setText(`采集到 ${result.amount} ${getResourceDefinition(kind).labelZh} · 共 ${result.total} · ${commandScoreLabel(languageScore)}`)
      .setColor(this.arena.accentCss);
    EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId, challenge: false });
  }

  private fireProjectile(): void {
    if (this.runEnded || !this.player.active || !this.enemy.active) return;
    const projectile = this.physics.add.image(this.enemy.x - 42, this.enemy.y - 62, 'td-projectile')
      .setDepth(20).setCircle(14, 4, 4).setBlendMode(Phaser.BlendModes.ADD);
    const angle = Phaser.Math.Angle.Between(projectile.x, projectile.y, this.player.x, this.player.y - 48);
    projectile.setVelocity(Math.cos(angle) * 255, Math.sin(angle) * 255);
    (projectile.body as Phaser.Physics.Arcade.Body).allowGravity = false;
    projectile.setAngularVelocity(220);
    this.projectiles.push(projectile);
    this.physics.add.overlap(projectile, this.player, () => this.hitByProjectile(projectile));
    this.physics.add.collider(projectile, this.basePlatforms, () => projectile.destroy());
    this.physics.add.collider(projectile, this.structures.blockingColliders, () => projectile.destroy());
    this.enemy.playCast(this.time.now);
  }

  private hitByProjectile(projectile: Phaser.Physics.Arcade.Image): void {
    if (!projectile.active) return;
    projectile.destroy();
    if (Date.now() < this.player.invulnerableUntil) return;
    this.player.stats.health = Math.max(0, this.player.stats.health - 8);
    this.player.playHit(this.time.now);
    this.audio.play('hit');
  }

  private handleFall(): void {
    if (this.runEnded) return;
    this.player.stats.health = Math.max(0, this.player.stats.health - 15);
    this.player.setPosition(200, 450).setVelocity(0, 0);
    this.player.playHit(this.time.now);
    this.audio.play('hit');
  }

  private refreshHud(): void {
    this.playerHealthBar.width = 286 * Math.max(0, this.player.stats.health / this.player.stats.maxHealth);
    this.enemyHealthBar.width = 286 * Math.max(0, this.enemy.stats.health / this.enemy.stats.maxHealth);
    const snapshot = this.waves.snapshot;
    this.phaseText.setText(
      snapshot.phase === 'prep' ? `PREP ${Math.ceil(this.waves.prepRemainingMs(Date.now()) / 1000)}s`
        : snapshot.phase === 'combat' ? `WAVE ${snapshot.waveIndex + 1} / ${snapshot.totalWaves}`
        : snapshot.phase.toUpperCase(),
    );
    this.resourceText.setText(`WOOD ${this.economy.amountOf('wood')}`);
  }

  private finishRun(won: boolean): void {
    if (this.runEnded) return;
    this.runEnded = true;
    this.player.setMovement(0);
    this.enemy.setMovement(0);
    this.projectiles.forEach((projectile) => projectile.destroy());
    const stats: TowerDefenseRunStats = {
      won,
      wavesCleared: won ? this.waves.snapshot.totalWaves : this.waves.snapshot.waveIndex,
      totalWaves: this.waves.snapshot.totalWaves,
      structuresBuilt: this.structuresBuilt,
      resourcesGathered: this.resourcesGathered,
      rewardCoins: won ? 40 + this.structuresBuilt * 6 : 10,
      rewardXp: this.vocabulary ? 0 : 0, // xp already recorded per-command via vocabulary.recordVocabulary
    };
    this.persistResult(stats);
    this.time.delayedCall(550, () => this.scene.start('TowerDefenseResultScene', stats));
  }

  private persistResult(stats: TowerDefenseRunStats): void {
    const save = SaveManager.load();
    save.towerDefense.bestWavesCleared = Math.max(save.towerDefense.bestWavesCleared, stats.wavesCleared);
    save.towerDefense.runsWon += stats.won ? 1 : 0;
    save.towerDefense.totalStructuresBuilt += stats.structuresBuilt;
    save.player.coins += stats.rewardCoins;
    SaveManager.save(save);
  }

  private handleTextFocus(focused: boolean): void { this.textInputFocused = focused; }

  private cleanup(): void {
    this.voiceOverlay?.destroy();
    this.touch?.destroy();
    this.projectiles.forEach((projectile) => projectile.destroy());
    this.projectiles = [];
    this.structures?.destroy();
    this.audio.close();
    EventBus.off(GameEvents.VOICE_RESULT, this.handleVoiceResult, this);
    EventBus.off(GameEvents.VOICE_INTERPRETATION, this.handleVoiceInterpretation, this);
    EventBus.off(GameEvents.TEXT_INPUT_FOCUS, this.handleTextFocus, this);
    document.querySelector('#dom-overlay')?.replaceChildren();
  }
}

function commandScoreLabel(languageScore: number): string {
  return languageScore >= 70 ? '完整表达加成' : `${languageScore}分`;
}
