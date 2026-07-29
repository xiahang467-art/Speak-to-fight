import Phaser from 'phaser';
import { AudioManager } from '../../audio/AudioManager';
import { IntentResolver } from '../../language/IntentResolver';
import { VocabularyProgress } from '../../language/VocabularyProgress';
import type { GameplayCommand } from '../../language/GameplayCommand';
import { contributesToOralMastery } from '../../voice/VoiceFeedback';
import type { SpeechResult } from '../../voice/SpeechProvider';
import type { AIInterpretation, VoiceChannelState } from '../../voice/VoiceTypes';
import { SaveManager, type GameSave } from '../../storage/SaveManager';
import { EnemyAI } from '../ai/EnemyAI';
import { getArena, type ArenaDefinition } from '../arena/BattleContent';
import { BulletTimeSystem } from '../combat/BulletTimeSystem';
import { CombatSystem } from '../combat/CombatSystem';
import { CombatVfxDirector } from '../combat/CombatVfxDirector';
import { EquipmentSystem } from '../combat/EquipmentSystem';
import { Enemy } from '../entities/Enemy';
import { Player } from '../entities/Player';
import { RogueBoss } from '../entities/RogueBoss';
import { EventBus } from '../events/EventBus';
import { GameEvents } from '../events/GameEvents';
import { KeyboardControls } from '../input/KeyboardControls';
import { TouchControls } from '../input/TouchControls';
import { WrongSummonFactory } from '../objects/WrongSummonFactory';
import { bankRunGold, settleRunDeath, settleRunVictory, spendRunGold } from '../rogue/RunEconomy';
import { RogueCameraController } from '../rogue/RogueCameraController';
import { RogueInteractionOverlay, type RogueOverlayOption } from '../rogue/RogueInteractionOverlay';
import { resolveNpcAction } from '../rogue/NpcActionResolver';
import { REGION_ONE_IMAGE_CROPS, REGION_ONE_ROOM_DECOR } from '../rogue/RegionOneContent';
import { createRunSeed, generateRun, roomAtX } from '../rogue/RunGenerator';
import { resolveCommandRoomWord } from '../rogue/RoomChallengeResolver';
import type {
  ActiveRunState,
  GeneratedRoom,
  RogueInteractableKind,
  RunDefinition,
  WorldInteractableDefinition,
} from '../rogue/RogueTypes';
import { VoiceContextRouter } from '../rogue/VoiceContextRouter';
import { VoiceOverlay } from '../ui/VoiceOverlay';

interface RoomRuntime {
  room: GeneratedRoom;
  gate?: Phaser.GameObjects.Rectangle;
  gateGlow?: Phaser.GameObjects.Rectangle;
  spawned: boolean;
  cleared: boolean;
  challengeSolved: boolean;
  challengeVisuals: Map<string, Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text>>;
}

interface EnemyRuntime {
  fighter: Enemy;
  ai: EnemyAI;
  roomIndex: number;
  kind: 'grunt' | 'ranged' | 'elite' | 'boss';
}

interface InteractableRuntime {
  definition: WorldInteractableDefinition;
  roomIndex: number;
  x: number;
  y: number;
  container: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Arc;
}

const ROOM_REWARDS: Record<GeneratedRoom['type'], number> = {
  start: 0,
  language: 20,
  combat: 24,
  command: 26,
  safe: 0,
  elite: 42,
  boss: 90,
};

// Region-one PNGs include a small transparent safety margin. Sink their
// visible feet into the painted platform lip so props feel planted, not afloat.
const PLATFORM_DECOR_EMBED = 14;
const SMALL_DECOR_EMBED = 9;

export class RogueRunScene extends Phaser.Scene {
  private save!: GameSave;
  private runState!: ActiveRunState;
  private run!: RunDefinition;
  private arena!: ArenaDefinition;
  private player!: Player;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private keyboard!: KeyboardControls;
  private touch?: TouchControls;
  private interactKey!: Phaser.Input.Keyboard.Key;
  private escapeKey!: Phaser.Input.Keyboard.Key;
  private cameraController!: RogueCameraController;
  private bulletTime!: BulletTimeSystem;
  private equipment!: EquipmentSystem;
  private wrongSummons!: WrongSummonFactory;
  private combatVfx!: CombatVfxDirector;
  private voiceOverlay!: VoiceOverlay;
  private interactionOverlay!: RogueInteractionOverlay;
  private readonly intentResolver = new IntentResolver();
  private readonly vocabulary = new VocabularyProgress();
  private readonly voiceRouter = new VoiceContextRouter();
  private readonly audio = new AudioManager();
  private readonly rooms = new Map<number, RoomRuntime>();
  private readonly enemies: EnemyRuntime[] = [];
  private readonly interactables: InteractableRuntime[] = [];
  private readonly pendingAI = new Map<string, { raw: string; contextKey: string }>();
  private latestVoiceResultId = '';
  private activeRoomIndex = -1;
  private nearestInteractable?: InteractableRuntime;
  private activeInteractable?: InteractableRuntime;
  private boss?: RogueBoss;
  private bossShielded = false;
  private bossChallengePhase?: 2 | 3;
  private readonly triggeredBossPhases = new Set<number>();
  private challengePrompt!: Phaser.GameObjects.Text;
  private roomLabel!: Phaser.GameObjects.Text;
  private interactionPrompt!: Phaser.GameObjects.Text;
  private voiceText!: Phaser.GameObjects.Text;
  private healthBar!: Phaser.GameObjects.Rectangle;
  private staminaBar!: Phaser.GameObjects.Rectangle;
  private bossBar!: Phaser.GameObjects.Rectangle;
  private bossHud!: Phaser.GameObjects.Container;
  private goldText!: Phaser.GameObjects.Text;
  private progressText!: Phaser.GameObjects.Text;
  private pausedByOverlay = false;
  private runEnded = false;
  private textInputFocused = false;
  private wasJumpHeld = false;
  private comboIndex = -1;
  private comboExpiresAt = 0;
  private voiceGateCount = 0;
  private readonly stats = {
    damageDealt: 0,
    damageTaken: 0,
    voiceUses: 0,
    correctExpressions: 0,
    independentExpressions: 0,
    wrongSummons: 0,
    roomsCleared: 0,
  };
  private reducedMotion = false;
  private effectsQuality: 'high' | 'low' = 'high';

  constructor() { super('RogueRunScene'); }

  create(data?: { newRun?: boolean }): void {
    document.querySelector('#dom-overlay')?.replaceChildren();
    this.save = SaveManager.load();
    if (data?.newRun || !this.save.activeRun) this.save.activeRun = this.createActiveRun();
    this.runState = this.save.activeRun;
    this.stats.roomsCleared = Math.max(0, this.runState.lastClearedRoomIndex + 1);
    this.arena = getArena(this.runState.biomeId);
    this.run = generateRun(this.runState.seed, this.runState.biomeId);
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.effectsQuality = this.save.settings.effectsQuality ?? 'high';
    this.physics.world.setBounds(0, 0, this.run.worldWidth, 720);
    this.createWorld();
    const spawnRoomIndex = Math.min(6, Math.max(0, this.runState.lastClearedRoomIndex + 1));
    const spawnRoom = this.run.rooms[spawnRoomIndex];
    this.player = new Player(
      this,
      Math.min(spawnRoom.endX - 170, spawnRoom.startX + 170),
      470,
      this.save.player.maxHealth,
      this.save.player.maxStamina,
    );
    this.player.stats.health = Math.min(this.player.stats.maxHealth, this.runState.health);
    this.player.stats.stamina = Math.min(this.player.stats.maxStamina, this.runState.stamina);
    this.physics.add.collider(this.player, this.platforms);
    this.rooms.forEach((runtime) => {
      if (runtime.gate) this.physics.add.collider(this.player, runtime.gate);
    });
    this.keyboard = new KeyboardControls(this);
    if (window.innerWidth <= 1000 || window.innerHeight <= 520 || navigator.maxTouchPoints > 0) {
      this.touch = new TouchControls(this);
    }
    if (!this.input.keyboard) throw new Error('键盘输入不可用');
    this.interactKey = this.input.keyboard.addKey('E');
    this.escapeKey = this.input.keyboard.addKey('ESC');
    this.cameraController = new RogueCameraController(this.cameras.main, this.run.worldWidth);
    this.cameraController.snapTo(this.player.x);
    this.bulletTime = new BulletTimeSystem(this);
    this.equipment = new EquipmentSystem(this, this.player);
    this.wrongSummons = new WrongSummonFactory(this, this.platforms);
    this.combatVfx = new CombatVfxDirector(this, this.effectsQuality, this.reducedMotion);
    this.interactionOverlay = new RogueInteractionOverlay(this, () => this.closeInteraction());
    this.createHud();
    this.refreshFreeCombatAllowlist();
    this.voiceOverlay = new VoiceOverlay('battle', {
      arenaId: this.arena.id,
      title: '远征言灵',
      dictionary: this.arena.lesson.words.map((word) => ({ word: word.english, chinese: word.chinese, effect: word.gameEffect })),
      patterns: this.arena.lesson.patterns.map((pattern) => pattern.example),
    });
    this.bindEvents();
    this.applyRunBuffs();
    this.enterRoom(roomAtX(this.run, this.player.x).index);
    this.cameras.main.fadeIn(this.reducedMotion ? 80 : 420, 3, 6, 14);
  }

  update(time: number, delta: number): void {
    if (this.runEnded) {
      this.player?.animate(time, delta);
      this.enemies.forEach((enemy) => enemy.fighter.animate(time, delta));
      return;
    }
    if (this.pausedByOverlay) {
      if (Phaser.Input.Keyboard.JustDown(this.escapeKey) || Phaser.Input.Keyboard.JustDown(this.interactKey)) {
        this.interactionOverlay.close();
      }
      return;
    }

    const movement = this.textInputFocused ? 0 : this.keyboard.movement || this.touch?.movement || 0;
    this.player.setMovementSmoothed(movement, delta);
    const jumpPressed = !this.textInputFocused && (this.keyboard.jumpPressed || Boolean(this.touch?.consumeJump()));
    if (jumpPressed) {
      this.player.queueJump(time);
      this.audio.play('jump');
    }
    const jumpHeld = this.keyboard.jumpHeld || Boolean(this.touch?.jumpHeld);
    if (this.wasJumpHeld && !jumpHeld) this.player.releaseJump();
    this.wasJumpHeld = jumpHeld;
    if (!this.textInputFocused && (this.keyboard.rollPressed || this.touch?.consumeRoll())) {
      if (this.player.roll(time, movement)) {
        this.combatVfx.dashDust(this.player.x, this.player.y, this.player.facing, this.arena.accent);
      }
    }
    this.player.setBlocking(this.keyboard.blocking || Boolean(this.touch?.blocking));
    if (!this.textInputFocused && (this.keyboard.attackPressed || this.touch?.consumeAttack())) this.tryPlayerAttack(time);

    this.cameraController.update(this.player.x, this.player.body?.velocity.x ?? 0, delta);
    const room = roomAtX(this.run, this.player.x);
    if (room.index !== this.activeRoomIndex) this.enterRoom(room.index);
    this.updateInteractionTarget();
    if ((Phaser.Input.Keyboard.JustDown(this.interactKey) || this.touch?.consumeInteract()) && this.nearestInteractable) {
      this.openInteraction(this.nearestInteractable);
    }
    this.updateEnemies(time, delta);
    this.updateBoss(time);
    this.player.animate(time, delta);
    this.equipment.update();
    CombatSystem.regenerateStamina(this.player.stats, delta / 1000);
    this.checkRoomCompletion();
    this.refreshHud();
    if (this.player.stats.health <= 0) this.finishRun(false);
  }

  private createActiveRun(): ActiveRunState {
    return {
      schemaVersion: 1,
      seed: createRunSeed(),
      biomeId: 'neon-shrine',
      lastClearedRoomIndex: -1,
      health: this.save.player.maxHealth,
      stamina: this.save.player.maxStamina,
      runGold: 0,
      equippedSkills: [...this.save.equippedSkills],
      temporaryBuffs: [],
      purchasedOfferIds: [],
      startedAt: Date.now(),
    };
  }

  private createWorld(): void {
    this.cameras.main.setBackgroundColor('#87cfff');
    const sky = this.add.image(640, 360, this.arena.textureKey)
      .setDisplaySize(1280, 720)
      .setScrollFactor(0)
      .setDepth(-40);
    if (!this.reducedMotion) {
      this.tweens.add({
        targets: sky,
        scaleX: 1.025,
        scaleY: 1.025,
        x: 632,
        duration: 14000,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      });
    }
    const skyGrade = this.add.graphics().setScrollFactor(0).setDepth(-39);
    skyGrade.fillGradientStyle(0x123b68, 0x123b68, 0x07192c, 0x07192c, .08, .08, .44, .44);
    skyGrade.fillRect(0, 0, 1280, 720);
    skyGrade.fillStyle(0xffffff, .055).fillRect(0, 80, 1280, 230);
    this.platforms = this.physics.add.staticGroup();

    this.run.rooms.forEach((room) => {
      const cleared = room.index <= this.runState.lastClearedRoomIndex;
      const runtime: RoomRuntime = {
        room,
        spawned: false,
        cleared,
        challengeSolved: cleared || !room.challenge,
        challengeVisuals: new Map(),
      };
      room.platforms.forEach((platform) => this.addPlatform(room.startX + platform.x, platform.y, platform.width, platform.height));
      this.addRoomArt(runtime);
      room.interactables.forEach((definition) => this.createInteractable(room, definition));
      if (room.index < this.run.rooms.length - 1) this.createRoomGate(runtime);
      this.rooms.set(room.index, runtime);
    });
    this.createAtmosphere();
  }

  private addPlatform(x: number, y: number, width: number, height: number): void {
    const top = y - height / 2;
    const isGround = width >= 650 || height >= 40;
    this.add.ellipse(x + 10, top + 58, width * .92, Math.min(94, width * .16), 0x16314a, isGround ? .18 : .12)
      .setDepth(0);
    if (isGround) {
      const count = Math.max(2, Math.ceil(width / 310));
      const segmentWidth = width / count;
      for (let index = 0; index < count; index += 1) {
        const key = index === 0
          ? 'region-platform-left'
          : index === count - 1
            ? 'region-platform-right'
            : 'region-platform-middle';
        this.add.image(x - width / 2 + segmentWidth * (index + .5), top - 9, key)
          .setOrigin(.5, 0)
          .setDisplaySize(segmentWidth + 28, 142 + (index % 2) * 6)
          .setDepth(2);
      }
    } else {
      const key = width >= 300
        ? 'region-platform-medium-b'
        : Math.round(x / 100) % 3 === 0
          ? 'region-platform-stone'
          : 'region-platform-medium-a';
      this.add.image(x, top - 8, key)
        .setOrigin(.5, 0)
        .setDisplaySize(width + 30, Phaser.Math.Clamp(width * .5, 108, 156))
        .setDepth(2);
      const decorKey = Math.round(x / 100) % 2 === 0 ? 'region-decor-grass' : 'region-decor-flower';
      this.add.image(x + width * .27, top + SMALL_DECOR_EMBED, decorKey)
        .setOrigin(.5, 1)
        .setScale(.34)
        .setDepth(3)
        .setAlpha(.92);
    }
    this.add.rectangle(x, top + 1, width * .94, 2, 0xbef3ff, .34)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(3);
    const collider = this.add.rectangle(x, y, width, height, 0xffffff, .001);
    this.platforms.add(collider);
    (collider.body as Phaser.Physics.Arcade.StaticBody).updateFromGameObject();
  }

  private addRoomArt(runtime: RoomRuntime): void {
    const room = runtime.room;
    const center = room.startX + room.width / 2;
    this.add.rectangle(room.startX + 2, 360, 4, 720, this.arena.accent, .08).setDepth(-8);
    this.add.text(room.startX + 54, 146, `${String(room.index + 1).padStart(2, '0')} / ${room.type.toUpperCase()}`, {
      fontFamily: 'Arial',
      fontSize: '10px',
      fontStyle: 'bold',
      color: this.arena.accentCss,
      letterSpacing: 3,
    }).setDepth(4).setAlpha(.62).setShadow(0, 3, '#153252', 7);
    this.add.rectangle(center, 552, Math.min(430, room.width * .5), 1, this.arena.accent, .13).setDepth(4);
    if (room.type === 'safe' || room.type === 'start') {
      this.add.ellipse(center, 530, Math.min(880, room.width * .8), 64, 0x63f0d4, .035)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(1);
    }
    if (room.type === 'boss') {
      this.add.circle(center + 350, 240, 260, 0xff6279, .035).setBlendMode(Phaser.BlendModes.ADD).setDepth(-5);
      for (const offset of [-460, 460]) {
        this.add.rectangle(center + offset, 330, 32, 510, 0x120b1c, .9)
          .setStrokeStyle(2, 0xff6279, .28).setDepth(5);
      }
    }
    REGION_ONE_ROOM_DECOR[room.type].forEach((definition) => {
      if (
        (room.type === 'command' || room.type === 'elite')
        && definition.challengeItemId
        && definition.challengeItemId !== room.challenge?.itemId
      ) return;
      const frame = REGION_ONE_IMAGE_CROPS[definition.key] ? 'clean' : undefined;
      const image = this.add.image(
        room.startX + definition.x,
        definition.y + PLATFORM_DECOR_EMBED,
        definition.key,
        frame,
      )
        .setOrigin(.5, 1)
        .setScale((definition.flipX ? -1 : 1) * (definition.scale ?? 1), definition.scale ?? 1)
        .setDepth(definition.depth ?? 5)
        .setAlpha(definition.alpha ?? 1);
      if (definition.challengeItemId) {
        const visuals = runtime.challengeVisuals.get(definition.challengeItemId) ?? [];
        visuals.push(image);
        runtime.challengeVisuals.set(definition.challengeItemId, visuals);
      }
    });
    if (room.type === 'command' && room.challenge?.itemId === 'shield') {
      const shield = this.add.text(center, 500 + PLATFORM_DECOR_EMBED, '🛡️', {
        fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", sans-serif',
        fontSize: '76px',
      }).setOrigin(.5, 1).setDepth(8).setShadow(0, 0, this.arena.accentCss, 18);
      const word = this.add.text(center, 518 + PLATFORM_DECOR_EMBED, 'SHIELD', {
        fontFamily: 'Arial Black, Arial',
        fontSize: '17px',
        color: '#f4fbff',
        letterSpacing: 4,
      }).setOrigin(.5, 0).setDepth(8).setShadow(0, 3, '#06101d', 6);
      runtime.challengeVisuals.set('shield', [shield, word]);
    }
    const groundDecor = [
      { key: 'region-decor-bush', x: room.startX + 70 + room.index * 31 % 180 },
      { key: 'region-decor-rock', x: room.endX - 110 - room.index * 29 % 130 },
      { key: 'region-decor-stones', x: center + (room.index % 2 ? 210 : -210) },
    ];
    groundDecor.forEach((definition, index) => {
      this.add.image(definition.x, 558 + SMALL_DECOR_EMBED, definition.key)
        .setOrigin(.5, 1)
        .setScale(.38 + index * .04)
        .setDepth(6)
        .setAlpha(.88);
    });
  }

  private createRoomGate(runtime: RoomRuntime): void {
    const x = runtime.room.endX - 18;
    const glow = this.add.rectangle(x, 376, 18, 360, this.arena.accent, runtime.cleared ? .02 : .12)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(8);
    const gate = this.add.rectangle(x, 376, 28, 360, 0x07111f, runtime.cleared ? .03 : .88)
      .setStrokeStyle(2, this.arena.accent, runtime.cleared ? .08 : .72).setDepth(9);
    this.physics.add.existing(gate, true);
    const body = gate.body as Phaser.Physics.Arcade.StaticBody;
    body.enable = !runtime.cleared;
    gate.setVisible(!runtime.cleared);
    glow.setVisible(!runtime.cleared);
    runtime.gate = gate;
    runtime.gateGlow = glow;
  }

  private createInteractable(room: GeneratedRoom, definition: WorldInteractableDefinition): void {
    const x = room.startX + definition.x;
    const y = definition.y + PLATFORM_DECOR_EMBED;
    const colors: Record<RogueInteractableKind, number> = {
      booksmith: 0xb38cff,
      archive: 0x72ddff,
      doctor: 0x63f0d4,
      merchant: 0xffb45e,
      bank: 0xffd46e,
    };
    const symbols: Record<RogueInteractableKind, string> = {
      booksmith: '书',
      archive: '忆',
      doctor: '医',
      merchant: '商',
      bank: '币',
    };
    const color = colors[definition.kind];
    const ring = this.add.circle(0, -16, 48, color, .045).setStrokeStyle(2, color, .55);
    const body = this.add.circle(0, -14, 26, 0x07111f, .96).setStrokeStyle(2, color, .82);
    const symbol = this.add.text(0, -17, symbols[definition.kind], {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#f7fbff',
    }).setOrigin(.5);
    const label = this.add.text(0, 35, definition.label, {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#e9f1ff',
    }).setOrigin(.5).setShadow(0, 3, '#000000', 6);
    const container = this.add.container(x, y, [ring, body, symbol, label]).setDepth(11);
    if (!this.reducedMotion) this.tweens.add({ targets: ring, scale: 1.12, alpha: .72, duration: 1150, yoyo: true, repeat: -1 });
    this.interactables.push({ definition, roomIndex: room.index, x, y, container, ring });
  }

  private createAtmosphere(): void {
    this.run.rooms.forEach((room, roomIndex) => {
      const center = room.startX + room.width / 2;
      for (let index = 0; index < 5; index += 1) {
        this.add.ellipse(
          center - room.width * .42 + index * room.width * .21,
          650 + (index % 2) * 24,
          310 + (index % 3) * 90,
          86 + (index % 2) * 28,
          0xeaf9ff,
          .08 + (roomIndex % 2) * .015,
        ).setDepth(-1);
      }
    });
    const count = this.effectsQuality === 'high' ? 68 : 28;
    for (let index = 0; index < count; index += 1) {
      const x = 120 + index * 619 % Math.max(200, this.run.worldWidth - 240);
      const y = 130 + index * 173 % 410;
      const mote = this.add.circle(x, y, 1 + index % 3, index % 5 === 0 ? 0xffefb0 : 0xeaffff, .2)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(-2);
      if (!this.reducedMotion) {
        this.tweens.add({
          targets: mote,
          x: x + 80 + index % 4 * 25,
          y: y - 90 - index % 5 * 16,
          alpha: 0,
          duration: 3600 + index % 7 * 480,
          delay: index * 55,
          repeat: -1,
          onRepeat: () => mote.setPosition(x, y).setAlpha(.2),
        });
      }
    }
  }

  private createHud(): void {
    this.add.rectangle(640, 43, 1190, 68, 0x020711, .82).setStrokeStyle(1, 0x667b99, .28).setScrollFactor(0).setDepth(80);
    this.add.text(62, 18, 'ROGUE EXPEDITION / 言灵远征', {
      fontFamily: 'Arial',
      fontSize: '10px',
      fontStyle: 'bold',
      color: this.arena.accentCss,
      letterSpacing: 3,
    }).setScrollFactor(0).setDepth(82);
    this.add.rectangle(62, 48, 300, 13, 0x101a2a, .96).setOrigin(0, .5).setScrollFactor(0).setDepth(81);
    this.healthBar = this.add.rectangle(62, 48, 300, 9, 0x57e6ca).setOrigin(0, .5).setScrollFactor(0).setDepth(82);
    this.add.rectangle(62, 67, 210, 6, 0x101a2a, .96).setOrigin(0, .5).setScrollFactor(0).setDepth(81);
    this.staminaBar = this.add.rectangle(62, 67, 210, 4, 0xffd46e).setOrigin(0, .5).setScrollFactor(0).setDepth(82);
    this.roomLabel = this.add.text(640, 26, '', {
      fontFamily: 'Arial Black, Arial',
      fontSize: '15px',
      color: '#f5f9ff',
      letterSpacing: 2,
    }).setOrigin(.5).setScrollFactor(0).setDepth(82);
    this.progressText = this.add.text(640, 53, '', {
      fontFamily: 'Arial',
      fontSize: '9px',
      color: '#8292aa',
      letterSpacing: 2,
    }).setOrigin(.5).setScrollFactor(0).setDepth(82);
    this.goldText = this.add.text(1210, 27, '', {
      fontFamily: 'Arial Black, Arial',
      fontSize: '13px',
      color: '#ffda7b',
      letterSpacing: 2,
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(82);
    this.add.text(1210, 54, this.touch ? '触控作战 · 言灵与念写位于下方' : 'SHIFT 闪避 · E 交互 · L 言灵 · N 念写', {
      fontFamily: 'Arial',
      fontSize: '8px',
      color: '#75859e',
      letterSpacing: 1,
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(82);
    this.challengePrompt = this.add.text(640, 214, '', {
      fontFamily: 'Arial Black, Arial',
      fontSize: '20px',
      color: '#ffda75',
      align: 'center',
    }).setOrigin(.5).setScrollFactor(0).setDepth(84).setShadow(0, 4, '#000000', 8);
    this.voiceText = this.add.text(640, 246, '', {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '12px',
      color: '#79efd8',
    }).setOrigin(.5).setScrollFactor(0).setDepth(84).setShadow(0, 3, '#000000', 6);
    this.interactionPrompt = this.add.text(640, 482, '', {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#f7fbff',
    }).setOrigin(.5).setScrollFactor(0).setDepth(84).setShadow(0, 4, '#000000', 9);

    const track = this.add.rectangle(640, 90, 360, 11, 0x17101c, .92).setStrokeStyle(1, 0xff6279, .38);
    this.bossBar = this.add.rectangle(460, 90, 360, 7, 0xff6279).setOrigin(0, .5);
    const name = this.add.text(640, 78, 'THE WORDLESS WARDEN', {
      fontFamily: 'Arial',
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#ff8798',
      letterSpacing: 3,
    }).setOrigin(.5);
    this.bossHud = this.add.container(0, 0, [track, this.bossBar, name]).setScrollFactor(0).setDepth(83).setVisible(false);
  }

  private bindEvents(): void {
    EventBus.on(GameEvents.VOICE_RESULT, this.handleVoiceResult, this);
    EventBus.on(GameEvents.VOICE_INTERPRETATION, this.handleVoiceInterpretation, this);
    EventBus.on(GameEvents.VOICE_INTERPRETATION_FAILED, this.handleVoiceInterpretationFailed, this);
    EventBus.on(GameEvents.VOICE_CHANNEL, this.handleVoiceChannel, this);
    EventBus.on(GameEvents.VOICE_ERROR, this.handleVoiceError, this);
    EventBus.on(GameEvents.TEXT_INPUT_FOCUS, this.handleTextFocus, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private enterRoom(index: number): void {
    this.activeRoomIndex = index;
    const runtime = this.rooms.get(index);
    if (!runtime) return;
    this.roomLabel.setText(`${String(index + 1).padStart(2, '0')} / ${runtime.room.type.toUpperCase()} · ${this.roomName(runtime.room.type)}`);
    this.spawnRoomEnemies(runtime);
    this.configureRoomVoiceContext(runtime);
    this.showRoomBanner(runtime.room);
    if (runtime.room.type === 'start' || runtime.room.type === 'safe') this.clearRoom(index);
    if (runtime.room.type === 'elite' && !runtime.challengeSolved) this.bulletTime.enter();
  }

  private spawnRoomEnemies(runtime: RoomRuntime): void {
    if (runtime.spawned || runtime.cleared) return;
    runtime.spawned = true;
    runtime.room.enemies.forEach((spawn) => {
      const x = runtime.room.startX + spawn.x;
      const fighter = spawn.kind === 'boss'
        ? new RogueBoss(this, x, spawn.y)
        : new Enemy(this, x, spawn.y);
      if (spawn.kind === 'elite') {
        fighter.stats.maxHealth = 165;
        fighter.stats.health = 165;
        fighter.rig.setVisualScale(1.18);
        fighter.rig.setPalette(0xffa85c, 0xfff0a8);
      } else if (spawn.kind === 'ranged') {
        fighter.stats.maxHealth = 72;
        fighter.stats.health = 72;
        fighter.rig.setPalette(0x8a78ff, 0x79e6ff);
      }
      this.physics.add.collider(fighter, this.platforms);
      this.physics.add.collider(fighter, this.player);
      this.rooms.forEach((roomRuntime) => {
        if (roomRuntime.gate) this.physics.add.collider(fighter, roomRuntime.gate);
      });
      const entry: EnemyRuntime = { fighter, ai: new EnemyAI(fighter, this.player), roomIndex: runtime.room.index, kind: spawn.kind };
      this.enemies.push(entry);
      if (fighter instanceof RogueBoss) {
        this.boss = fighter;
        this.bossHud.setVisible(true);
      }
    });
  }

  private updateEnemies(time: number, delta: number): void {
    this.enemies.forEach((entry) => {
      const enemy = entry.fighter;
      if (enemy.defeated) {
        enemy.animate(time, delta);
        return;
      }
      const nearby = Math.abs(entry.roomIndex - this.activeRoomIndex) <= 1;
      enemy.setActive(nearby).setVisible(nearby);
      if (enemy.body) enemy.body.enable = nearby;
      enemy.rig.setVisualScale(entry.kind === 'boss' ? 1.58 : entry.kind === 'elite' ? 1.18 : 1);
      if (!nearby) return;
      const runtime = this.rooms.get(entry.roomIndex);
      if (runtime?.room.challenge && !runtime.challengeSolved) {
        enemy.setMovement(0);
        enemy.animate(time, delta);
        return;
      }
      if (entry.kind === 'boss' && this.bossShielded) {
        enemy.setMovement(0);
        enemy.animate(time, delta);
        return;
      }
      if (entry.kind === 'ranged') {
        const offset = this.player.x - enemy.x;
        const distance = Math.abs(offset);
        enemy.setMovement(distance < 185 ? (offset > 0 ? -1 : 1) : distance > 390 ? (offset > 0 ? 1 : -1) : 0);
        if (distance <= 430 && enemy.canAttack(time)) this.tryEnemyAttack(entry, time);
        CombatSystem.regenerateStamina(enemy.stats, delta / 1000);
        enemy.animate(time, delta);
        return;
      }
      const decision = entry.ai.update(time);
      if (decision === 'attack' && enemy.canAttack(time)) this.tryEnemyAttack(entry, time);
      CombatSystem.regenerateStamina(enemy.stats, delta / 1000);
      enemy.animate(time, delta);
    });
  }

  private tryPlayerAttack(now: number): void {
    if (!this.player.canAttack(now)) return;
    this.comboIndex = now <= this.comboExpiresAt ? (this.comboIndex + 1) % 3 : 0;
    this.comboExpiresAt = now + 680;
    const variant = this.comboIndex;
    this.player.beginAttack(now, [360, 410, 540][variant], variant);
    this.combatVfx.attackArc(this.player.x, this.player.y - 18, this.player.facing, this.arena.accent, variant);
    this.time.delayedCall([105, 130, 180][variant], () => {
      const targets = this.enemies.filter((entry) => (
        entry.roomIndex === this.activeRoomIndex
        && !entry.fighter.defeated
        && Math.abs(entry.fighter.y - this.player.y) < 115
        && (entry.fighter.x - this.player.x) * this.player.facing > -18
        && Math.abs(entry.fighter.x - this.player.x) < 132 + variant * 22
      ));
      targets.forEach((entry) => this.damageEnemy(entry.fighter, Math.round((17 + variant * 6) * this.equipment.damageMultiplier)));
    });
  }

  private tryEnemyAttack(entry: EnemyRuntime, now: number): void {
    const cooldown = entry.kind === 'boss' ? (this.boss?.phase === 3 ? 460 : 620) : entry.kind === 'elite' ? 650 : 820;
    entry.fighter.beginAttack(now, cooldown, entry.kind === 'boss' ? this.boss?.phase === 3 ? 2 : 1 : 0);
    if (entry.kind === 'ranged') {
      this.time.delayedCall(190, () => {
        if (entry.fighter.defeated || this.runEnded || this.pausedByOverlay || entry.roomIndex !== this.activeRoomIndex) return;
        this.spawnRangedBolt(entry);
      });
      return;
    }
    this.time.delayedCall(entry.kind === 'boss' ? 170 : 210, () => {
      if (
        entry.fighter.defeated
        || this.runEnded
        || this.pausedByOverlay
        || entry.roomIndex !== this.activeRoomIndex
        || (entry.kind === 'boss' && this.bossShielded)
      ) return;
      const range = entry.kind === 'boss' ? 185 : 110;
      if (Math.abs(entry.fighter.x - this.player.x) <= range && Math.abs(entry.fighter.y - this.player.y) < 120) {
        this.damagePlayer(entry.kind === 'boss' ? 19 + (this.boss?.phase ?? 1) * 3 : entry.kind === 'elite' ? 18 : 12);
      }
    });
  }

  private spawnRangedBolt(entry: EnemyRuntime): void {
    const direction: 1 | -1 = this.player.x >= entry.fighter.x ? 1 : -1;
    const bolt = this.add.circle(entry.fighter.x + direction * 34, entry.fighter.y - 28, 9, 0x8878ff, .82)
      .setStrokeStyle(2, 0xbff7ff, .9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(18);
    this.physics.add.existing(bolt);
    const body = bolt.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false).setVelocityX(direction * 360);
    const collider = this.physics.add.overlap(bolt, this.player, () => {
      this.damagePlayer(11);
      collider.destroy();
      bolt.destroy();
    });
    this.time.delayedCall(1800, () => {
      collider.destroy();
      bolt.destroy();
    });
  }

  private damageEnemy(enemy: Enemy, amount: number): void {
    if (enemy.defeated) return;
    if (enemy === this.boss) {
      if (this.bossShielded) {
        this.voiceText.setText('Boss 的无言护盾正在生效 · 回答提示才能破盾').setColor('#ffcf70');
        return;
      }
      const next = Math.max(0, enemy.stats.health - amount);
      if (!this.triggeredBossPhases.has(2) && next <= enemy.stats.maxHealth * .7) {
        enemy.stats.health = Math.ceil(enemy.stats.maxHealth * .7);
        this.startBossChallenge(2);
        return;
      }
      if (!this.triggeredBossPhases.has(3) && next <= enemy.stats.maxHealth * .35) {
        enemy.stats.health = Math.ceil(enemy.stats.maxHealth * .35);
        this.startBossChallenge(3);
        return;
      }
    }
    const vulnerabilityMultiplier = enemy === this.boss && this.time.now < (this.boss?.invulnerableUntil ?? 0) ? 1.35 : 1;
    const result = CombatSystem.applyDamage(enemy.stats, amount * vulnerabilityMultiplier);
    this.stats.damageDealt += result.damage;
    enemy.playHit(this.time.now);
    enemy.setVelocityX(this.player.facing * 220);
    this.combatVfx.impact(enemy.x, enemy.y - 20, this.arena.accent, result.damage > 24 ? 2 : 1);
    this.audio.play('hit');
    if (result.defeated) {
      enemy.defeat();
      this.time.delayedCall(620, () => {
        enemy.setVisible(false).setActive(false);
        if (enemy.body) enemy.body.enable = false;
      });
      if (enemy === this.boss) this.completeBossRoom();
    }
  }

  private completeBossRoom(): void {
    const runtime = this.rooms.get(6);
    if (runtime && !runtime.cleared) {
      runtime.cleared = true;
      runtime.challengeSolved = true;
      this.runState.runGold += ROOM_REWARDS.boss;
      this.runState.lastClearedRoomIndex = 6;
      this.stats.roomsCleared = 7;
    }
    this.finishRun(true);
  }

  private damagePlayer(amount: number): void {
    const now = this.time.now;
    if (now < this.player.invulnerableUntil || this.player.defeated) return;
    const result = CombatSystem.applyDamage(this.player.stats, amount);
    this.stats.damageTaken += result.damage;
    this.player.invulnerableUntil = now + 260;
    this.player.playHit(now);
    this.player.setVelocityX(-this.player.facing * 250);
    this.combatVfx.impact(this.player.x, this.player.y - 20, result.blocked ? 0x72ddff : 0xff6279, result.blocked ? 0 : 1);
    this.audio.play(result.blocked ? 'block' : 'hit');
    this.cameras.main.shake(this.reducedMotion ? 50 : 100, this.reducedMotion ? .002 : .006);
    if (result.defeated) this.player.defeat();
  }

  private updateBoss(time: number): void {
    if (!this.boss || this.boss.defeated) return;
    this.boss.updatePhase();
    if (this.bossShielded) {
      this.boss.rig.setPalette(
        this.bossChallengePhase === 2 ? 0x9f80ff : 0xff668c,
        this.bossChallengePhase === 2 ? 0x70e8ff : 0xffd071,
      );
      this.boss.setTint(this.bossChallengePhase === 2 ? 0xa88cff : 0xff6f91);
      return;
    }
    this.boss.clearTint();
    if (this.boss.phase === 1) this.boss.rig.setPalette(0xff647f, 0xb58aff);
    else if (this.boss.phase === 2) this.boss.rig.setPalette(0xff8a5f, 0xffda72);
    else this.boss.rig.setPalette(0xff315c, 0xffffff);
    if (this.boss.phase >= 2 && time >= this.boss.nextSpecialAt) {
      this.boss.nextSpecialAt = time + (this.boss.phase === 3 ? 2100 : 3200);
      this.spawnBossSlash();
    }
  }

  private spawnBossSlash(): void {
    if (!this.boss) return;
    const direction: 1 | -1 = this.player.x >= this.boss.x ? 1 : -1;
    const slash = this.add.rectangle(this.boss.x + direction * 80, this.boss.y - 25, 94, 14, 0xff6f91, .72)
      .setStrokeStyle(2, 0xffffff, .7).setBlendMode(Phaser.BlendModes.ADD).setDepth(18);
    this.physics.add.existing(slash);
    const body = slash.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false).setVelocityX(direction * (this.boss.phase === 3 ? 520 : 410));
    const collider = this.physics.add.overlap(slash, this.player, () => {
      this.damagePlayer(this.boss?.phase === 3 ? 22 : 16);
      collider.destroy();
      slash.destroy();
    });
    this.time.delayedCall(1800, () => {
      collider.destroy();
      slash.destroy();
    });
  }

  private startBossChallenge(phase: 2 | 3): void {
    if (!this.boss) return;
    this.triggeredBossPhases.add(phase);
    this.bossShielded = true;
    this.bossChallengePhase = phase;
    this.boss.setVelocity(0, 0);
    const challenge = phase === 2
      ? { promptId: 'boss-shield', prompt: 'WARDEN / “I need a shield.”', intent: 'SUMMON_EQUIPMENT' as const, item: 'shield' }
      : { promptId: 'boss-tablet', prompt: 'WARDEN / “Read the tablet.”', intent: 'USE_OBJECT' as const, item: 'tablet' };
    this.voiceRouter.setBoss({
      type: 'boss-challenge',
      phase,
      promptId: challenge.promptId,
      allowedIntents: [challenge.intent],
      allowedItems: [challenge.item],
    });
    this.syncVoiceInterpretationContext();
    this.challengePrompt.setText(challenge.prompt);
    this.voiceText.setText('Boss 进入无言护盾 · 言灵或念写均可破盾').setColor('#ffcf70');
    this.bulletTime.enter();
    this.cameraController.pulse(this, 1.035, 120);
  }

  private resolveBossChallenge(): void {
    if (!this.boss || !this.bossChallengePhase) return;
    this.bossShielded = false;
    this.boss.invulnerableUntil = this.time.now + 4000;
    this.boss.setTint(0x9e89ff);
    this.boss.setVelocityX(this.boss.x > this.player.x ? 380 : -380);
    this.voiceRouter.setBoss(undefined);
    this.syncVoiceInterpretationContext();
    this.bulletTime.exit();
    this.challengePrompt.setText('SHIELD BROKEN · 4 秒输出窗口');
    this.time.delayedCall(1100, () => this.challengePrompt.setText(''));
    this.bossChallengePhase = undefined;
  }

  private failBossChallenge(): void {
    if (!this.bossShielded) return;
    this.bulletTime.exit();
    this.spawnBossHazard();
    this.time.delayedCall(1400, () => {
      if (!this.bossShielded || this.runEnded) return;
      this.bulletTime.enter();
      this.voiceText.setText('护盾仍在 · 再说一次提示句').setColor('#ffcf70');
    });
  }

  private spawnBossHazard(): void {
    const x = Phaser.Math.Clamp(this.player.x, this.run.rooms[6].startX + 120, this.run.rooms[6].endX - 120);
    const warning = this.add.rectangle(x, 555, 150, 8, 0xff6279, .5).setDepth(15);
    this.tweens.add({ targets: warning, alpha: 1, scaleX: 1.5, duration: 360, yoyo: true });
    this.time.delayedCall(420, () => {
      if (Math.abs(this.player.x - x) < 105) this.damagePlayer(22);
      this.combatVfx.impact(x, 520, 0xff6279, 2);
      warning.destroy();
    });
  }

  private checkRoomCompletion(): void {
    const runtime = this.rooms.get(this.activeRoomIndex);
    if (!runtime || runtime.cleared) return;
    const alive = this.enemies.some((entry) => entry.roomIndex === runtime.room.index && !entry.fighter.defeated);
    if ((runtime.room.type === 'combat' || runtime.room.type === 'elite' || runtime.room.type === 'command') && alive) return;
    if (runtime.room.challenge && !runtime.challengeSolved) return;
    if (runtime.room.type === 'boss') return;
    this.clearRoom(runtime.room.index);
  }

  private clearRoom(index: number): void {
    const runtime = this.rooms.get(index);
    if (!runtime || runtime.cleared) return;
    runtime.cleared = true;
    runtime.challengeSolved = true;
    if (runtime.gate) {
      (runtime.gate.body as Phaser.Physics.Arcade.StaticBody).enable = false;
      this.tweens.add({ targets: [runtime.gate, runtime.gateGlow], alpha: 0, scaleY: 1.2, duration: 260, onComplete: () => {
        runtime.gate?.setVisible(false);
        runtime.gateGlow?.setVisible(false);
      } });
    }
    this.runState.runGold += ROOM_REWARDS[runtime.room.type];
    this.stats.roomsCleared = Math.max(this.stats.roomsCleared, index + 1);
    if (index > this.runState.lastClearedRoomIndex) this.runState.lastClearedRoomIndex = index;
    this.challengePrompt.setText('');
    this.voiceRouter.setRoomGate(undefined);
    this.syncVoiceInterpretationContext();
    this.bulletTime.exit();
    this.voiceText.setText(`ROOM CLEARED · +${ROOM_REWARDS[runtime.room.type]} 局内金币`).setColor('#75f4d9');
    if (!this.runEnded) this.checkpoint();
  }

  private configureRoomVoiceContext(runtime: RoomRuntime): void {
    this.voiceRouter.setRoomGate(undefined);
    this.challengePrompt.setText('');
    if (!runtime.cleared && !runtime.challengeSolved && runtime.room.challenge) {
      this.voiceRouter.setRoomGate({
        type: 'room-gate',
        gateId: runtime.room.challenge.id,
        allowedIntents: [runtime.room.challenge.intent],
        allowedItems: runtime.room.challenge.itemId ? [runtime.room.challenge.itemId] : [runtime.room.challenge.targetWord],
      });
      this.challengePrompt.setText(runtime.room.challenge.prompt);
      this.voiceText.setText('说出目标句或使用念写，解除前方封锁').setColor('#ffcf70');
    }
    this.syncVoiceInterpretationContext();
  }

  private handleVoiceResult(result: SpeechResult): void {
    if (this.runEnded) return;
    this.stats.voiceUses += 1;
    this.pendingAI.clear();
    this.latestVoiceResultId = result.utteranceId ?? '';
    if (this.activeInteractable) {
      const actionId = resolveNpcAction(result.transcript, this.activeInteractable.definition.kind, this.save.unlockedSkills);
      if (!actionId || !this.executeNpcVoice(actionId)) {
        this.voiceText.setText('请说清具体服务或物品，例如 “recover stamina”').setColor('#ff8f91');
        EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: result.utteranceId, reason: 'npc-action-not-executed' });
        return;
      }
      EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId: result.utteranceId, challenge: false });
      return;
    }
    const activeRoom = this.rooms.get(this.activeRoomIndex)?.room;
    const commandRoomCommand = resolveCommandRoomWord(result, activeRoom);
    if (activeRoom?.type === 'command' && activeRoom.challenge && !commandRoomCommand) {
      this.voiceText.setText(`请直接朗读完整单词：${activeRoom.challenge.targetWord.toUpperCase()}`).setColor('#ffcf70');
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: result.utteranceId, reason: 'word-not-visible' });
      return;
    }
    const command = commandRoomCommand ?? this.intentResolver.resolve(result, 0);
    if (command.intent === 'UNKNOWN') {
      if (result.utteranceId) {
        this.pendingAI.set(result.utteranceId, {
          raw: result.transcript,
          contextKey: this.voiceContextKey(),
        });
      }
      this.voiceText.setText('AI 正在理解自由表达…').setColor('#ffcf70');
      return;
    }
    this.executeVoiceCommand(command, result.provider, result.utteranceId);
  }

  private executeVoiceCommand(command: GameplayCommand, provider: string, utteranceId?: string): void {
    const route = this.voiceRouter.route(command);
    if (!route.accepted) {
      if (route.context.type === 'boss-challenge') this.failBossChallenge();
      this.voiceText.setText('这句言灵与当前目标不匹配').setColor('#ff8f91');
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId, reason: route.reason ?? 'unknown' });
      return;
    }
    if (route.context.type === 'npc') {
      const actionId = this.activeInteractable
        ? resolveNpcAction(command.normalizedTranscript, this.activeInteractable.definition.kind, this.save.unlockedSkills)
        : undefined;
      if (!actionId || !this.executeNpcVoice(actionId)) {
        EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId, reason: 'npc-action-not-executed' });
        return;
      }
      EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId, challenge: false });
      return;
    }
    if (route.context.type === 'boss-challenge') {
      this.resolveBossChallenge();
      this.completeVoiceSuccess(command, provider, utteranceId, true);
      return;
    }
    if (route.context.type === 'room-gate') {
      const runtime = this.rooms.get(this.activeRoomIndex);
      if (runtime) {
        runtime.challengeSolved = true;
        this.voiceRouter.setRoomGate(undefined);
        this.syncVoiceInterpretationContext();
        if (runtime.room.type === 'elite') this.bulletTime.exit();
        this.voiceGateCount += contributesToOralMastery(provider) ? 1 : 0;
        this.playRoomChallengeEffect(runtime, command.itemId);
        this.combatVfx.castBurst(this.player.x, this.player.y - 20, this.arena.accent);
        const guardAlive = this.enemies.some((entry) => entry.roomIndex === runtime.room.index && !entry.fighter.defeated);
        if (guardAlive) this.voiceText.setText('机关已响应 · 击败守卫后出口开启').setColor('#75f4d9');
        this.checkRoomCompletion();
      }
      this.completeVoiceSuccess(command, provider, utteranceId, runtime?.room.type === 'elite');
      return;
    }
    if (!this.executeFreeVoiceCommand(command)) {
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId, reason: 'command-not-executed' });
      return;
    }
    this.completeVoiceSuccess(command, provider, utteranceId, false);
  }

  private executeFreeVoiceCommand(command: GameplayCommand): boolean {
    if (command.intent === 'SUMMON_WRONG_ITEM' && command.itemId) {
      this.stats.wrongSummons += 1;
      const item = this.wrongSummons.spawn(command.itemId, this.player.x + this.player.facing * 150);
      this.physics.add.collider(item, this.player);
      this.voiceText.setText(`错误召唤：${command.itemId.toUpperCase()}`).setColor('#ff8f91');
      return false;
    }
    if (command.intent === 'SUMMON_EQUIPMENT' && command.itemId) {
      if (!this.runState.equippedSkills.includes(command.itemId)) {
        this.voiceText.setText(`${command.itemId.toUpperCase()} 尚未在书匠处装备`).setColor('#ffcf70');
        return false;
      }
      this.voiceText.setText(this.equipment.equip(command.itemId)).setColor('#75f4d9');
      return true;
    }
    if (command.intent === 'CAST_SKILL') {
      if (!command.itemId || !this.runState.equippedSkills.includes(command.itemId)) {
        this.voiceText.setText(`${command.itemId?.toUpperCase() ?? 'SKILL'} 尚未在书匠处装备`).setColor('#ffcf70');
        return false;
      }
      if (command.itemId === 'heal') {
        this.player.stats.health = Math.min(this.player.stats.maxHealth, this.player.stats.health + 26);
        this.voiceText.setText('HEAL · 生命恢复').setColor('#75f4d9');
      } else if (command.itemId === 'push') {
        this.enemies.filter((entry) => entry.roomIndex === this.activeRoomIndex && !entry.fighter.defeated)
          .forEach((entry) => entry.fighter.setVelocityX(entry.fighter.x > this.player.x ? 430 : -430));
        this.voiceText.setText('STAY AWAY · 敌人被击退').setColor('#75f4d9');
      } else {
        this.enemies.filter((entry) => entry.roomIndex === this.activeRoomIndex && !entry.fighter.defeated)
          .forEach((entry) => this.damageEnemy(entry.fighter, 16));
        this.voiceText.setText('支援言灵已生效').setColor('#75f4d9');
      }
      return true;
    }
    this.voiceText.setText('当前房间没有可响应这句言灵的物件').setColor('#ffcf70');
    return false;
  }

  private completeVoiceSuccess(command: GameplayCommand, provider: string, utteranceId: string | undefined, challenge: boolean): void {
    this.player.playCast(this.time.now);
    this.combatVfx.castBurst(this.player.x, this.player.y - 20, challenge ? 0xffd46e : this.arena.accent);
    if (contributesToOralMastery(provider)) {
      this.stats.correctExpressions += 1;
      this.stats.independentExpressions += 1;
      if (command.itemId) this.vocabulary.recordVocabulary(command.itemId, command.languageScore, true, this.save);
    }
    EventBus.emit(GameEvents.VOICE_COMMAND_SUCCESS, { utteranceId, challenge });
  }

  private playRoomChallengeEffect(runtime: RoomRuntime, itemId?: string): void {
    if (!itemId) return;
    const visuals = runtime.challengeVisuals.get(itemId) ?? [];
    visuals.forEach((visual, index) => {
      this.tweens.killTweensOf(visual);
      if (itemId === 'door') {
        this.tweens.add({
          targets: visual,
          alpha: .22,
          x: visual.x + (index % 2 ? -38 : 38),
          duration: 520,
          ease: 'Cubic.inOut',
        });
      } else if (itemId === 'lock') {
        this.tweens.add({
          targets: visual,
          scaleX: visual.scaleX * 1.32,
          scaleY: visual.scaleY * 1.32,
          alpha: 0,
          angle: 18,
          duration: 430,
          ease: 'Back.in',
        });
      } else if (itemId === 'lever') {
        this.tweens.add({ targets: visual, angle: 32, y: visual.y + 4, duration: 260, ease: 'Back.out' });
      } else {
        this.tweens.add({
          targets: visual,
          scaleX: visual.scaleX * 1.12,
          scaleY: visual.scaleY * 1.12,
          duration: 220,
          yoyo: true,
          ease: 'Sine.out',
        });
      }
    });
    const center = visuals[0] ?? { x: runtime.room.startX + runtime.room.width / 2, y: 510 };
    const ring = this.add.circle(center.x, center.y - 46, 24, this.arena.accent, .04)
      .setStrokeStyle(4, this.arena.accent, .86)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(19);
    this.tweens.add({
      targets: ring,
      scale: 4.5,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.out',
      onComplete: () => ring.destroy(),
    });
  }

  private handleVoiceInterpretation(result: AIInterpretation): void {
    const pending = this.pendingAI.get(result.utteranceId);
    if (!pending) return;
    this.pendingAI.delete(result.utteranceId);
    if (result.utteranceId !== this.latestVoiceResultId || pending.contextKey !== this.voiceContextKey()) return;
    if (result.confidence < .65 || result.intent === 'UNKNOWN') {
      this.voiceText.setText(`系统理解：${result.naturalText} · 暂无可执行动作`).setColor('#ffcf70');
      EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: result.utteranceId, reason: 'unknown' });
      return;
    }
    this.executeVoiceCommand({
      intent: result.intent,
      itemId: result.itemId,
      rawTranscript: pending.raw,
      normalizedTranscript: pending.raw.toLowerCase(),
      confidence: result.confidence,
      languageScore: 0,
    }, 'mock', result.utteranceId);
  }

  private handleVoiceError(message: string): void {
    if (this.bossShielded || this.rooms.get(this.activeRoomIndex)?.room.type === 'elite') this.bulletTime.exit();
    this.voiceText.setText(message).setColor('#ff8f91');
  }

  private handleVoiceInterpretationFailed(data: { utteranceId: string; reason: string }): void {
    const pending = this.pendingAI.get(data.utteranceId);
    if (!pending) return;
    this.pendingAI.delete(data.utteranceId);
    if (data.utteranceId !== this.latestVoiceResultId) return;
    if (this.bossShielded || this.rooms.get(this.activeRoomIndex)?.room.type === 'elite') this.bulletTime.exit();
    this.voiceText.setText('AI 暂时无法理解 · 可重试或使用念写提示句').setColor('#ffcf70');
    EventBus.emit(GameEvents.VOICE_COMMAND_FAILED, { utteranceId: data.utteranceId, reason: data.reason });
  }

  private handleVoiceChannel(state: VoiceChannelState): void {
    if (state.state !== 'fallback' && state.state !== 'error') return;
    if (this.bossShielded || this.rooms.get(this.activeRoomIndex)?.room.type === 'elite') this.bulletTime.exit();
  }

  private handleTextFocus(focused: boolean): void {
    this.textInputFocused = focused;
    if (focused) this.player.setMovement(0);
  }

  private updateInteractionTarget(): void {
    if (this.pausedByOverlay) return;
    const candidates = this.interactables
      .map((entry) => ({ entry, distance: Math.hypot(entry.x - this.player.x, entry.y - this.player.y) }))
      .filter(({ entry, distance }) => entry.roomIndex === this.activeRoomIndex && distance <= 145)
      .sort((a, b) => a.distance - b.distance);
    const next = candidates[0]?.entry;
    if (next !== this.nearestInteractable) {
      this.nearestInteractable?.ring.setStrokeStyle(2, this.arena.accent, .38);
      next?.ring.setStrokeStyle(4, 0xffffff, .9);
      this.nearestInteractable = next;
    }
    this.interactionPrompt.setText(next ? `${this.touch ? '交互' : 'E'}  ${next.definition.label} · ${next.definition.subtitle}` : '');
  }

  private openInteraction(entry: InteractableRuntime): void {
    this.activeInteractable = entry;
    this.pausedByOverlay = true;
    this.physics.pause();
    this.player.setMovement(0);
    const actions = this.interactionActions(entry.definition.kind);
    this.voiceRouter.setNpc({ type: 'npc', entityId: entry.definition.id, allowedActions: actions.map((action) => action.id) });
    this.syncVoiceInterpretationContext();
    this.interactionOverlay.show(entry.definition.label, entry.definition.subtitle, actions);
  }

  private closeInteraction(): void {
    if (!this.pausedByOverlay) return;
    this.pausedByOverlay = false;
    this.activeInteractable = undefined;
    this.voiceRouter.setNpc(undefined);
    this.syncVoiceInterpretationContext();
    if (!this.runEnded) this.physics.resume();
    const runtime = this.rooms.get(this.activeRoomIndex);
    if (runtime) this.configureRoomVoiceContext(runtime);
    this.checkpoint();
  }

  private interactionActions(kind: RogueInteractableKind): RogueOverlayOption[] {
    if (kind === 'doctor') {
      return [
        { id: 'heal', label: '治疗生命', detail: '18 RUN GOLD · +35 HP', action: () => {
          if (this.player.stats.health >= this.player.stats.maxHealth) {
            this.interactionOverlay.setStatus('生命已经全满', false);
            return false;
          }
          if (!spendRunGold(this.runState, 18)) {
            this.interactionOverlay.setStatus('局内金币不足', false);
            return false;
          }
          this.player.stats.health = Math.min(this.player.stats.maxHealth, this.player.stats.health + 35);
          return true;
        } },
        { id: 'recover', label: '恢复体力', detail: '8 RUN GOLD · 体力全满', action: () => {
          if (this.player.stats.stamina >= this.player.stats.maxStamina) {
            this.interactionOverlay.setStatus('体力已经全满', false);
            return false;
          }
          if (!spendRunGold(this.runState, 8)) {
            this.interactionOverlay.setStatus('局内金币不足', false);
            return false;
          }
          this.player.stats.stamina = this.player.stats.maxStamina;
          return true;
        } },
        {
          id: 'upgrade',
          label: '本局强化',
          detail: this.runState.temporaryBuffs.includes('max-health') ? '本局已购买' : '35 RUN GOLD · MAX HP +15',
          disabled: this.runState.temporaryBuffs.includes('max-health'),
          action: () => {
            if (this.runState.temporaryBuffs.includes('max-health')) {
              this.interactionOverlay.setStatus('本局已经购买过该强化', false);
              return false;
            }
            if (!spendRunGold(this.runState, 35)) {
              this.interactionOverlay.setStatus('局内金币不足', false);
              return false;
            }
            this.runState.temporaryBuffs.push('max-health');
            this.player.stats.maxHealth += 15;
            this.player.stats.health += 15;
            return true;
          },
        },
      ];
    }
    if (kind === 'merchant') {
      return [
        this.offer('food', '旅途餐盒', '14 RUN GOLD · +22 HP', 14, () => {
          this.player.stats.health = Math.min(this.player.stats.maxHealth, this.player.stats.health + 22);
        }),
        this.offer('power', '刃语增幅', '28 RUN GOLD · 攻击 +18%', 28, () => {
          if (!this.runState.temporaryBuffs.includes('power')) this.runState.temporaryBuffs.push('power');
          this.equipment.setBaseDamageMultiplierAtLeast(1.18);
        }),
        this.offer('speed', '疾行符', '24 RUN GOLD · 移速 +15%', 24, () => {
          if (!this.runState.temporaryBuffs.includes('speed')) this.runState.temporaryBuffs.push('speed');
          this.player.setMoveSpeedMultiplier(1.15);
        }),
      ];
    }
    if (kind === 'bank') {
      return [{ id: 'bank', label: '结算全部金币', detail: `${this.runState.runGold} → 永久金币`, action: () => {
        const result = bankRunGold(this.runState, this.save.player.coins);
        this.save.player.coins = result.permanentCoins;
        this.interactionOverlay.setStatus(`已存入 ${result.transferred} 永久金币`);
        return true;
      } }];
    }
    if (kind === 'booksmith') {
      return this.save.unlockedSkills.slice(0, 6).map((id) => ({
        id: `equip:${id}`,
        label: id.toUpperCase(),
        detail: this.runState.equippedSkills.includes(id) ? '已装备 · 点击卸下' : '点击装备',
        accent: this.runState.equippedSkills.includes(id) ? 0x63f0d4 : 0xb38cff,
        action: () => this.toggleRunSkill(id),
      }));
    }
    const entries = [
      ...Object.entries(this.save.vocabularyMastery).map(([word, value]) => `${word.toUpperCase()} ${Math.round(value)}%`),
      ...Object.entries(this.save.sentenceMastery).map(([word, value]) => `${word.toUpperCase()} ${Math.round(value)}%`),
    ].sort().slice(0, 6);
    return (entries.length ? entries : ['尚无掌握度记录']).map((entry, index) => ({
      id: 'archive',
      label: index === 0 ? '学习档案' : `记录 ${index}`,
      detail: entry,
      disabled: true,
      action: () => undefined,
    }));
  }

  private offer(id: string, label: string, detail: string, cost: number, apply: () => void): RogueOverlayOption {
    const purchased = this.runState.purchasedOfferIds.includes(id);
    return {
      id: `buy:${id}`,
      label,
      detail: purchased ? '本局已购买' : detail,
      disabled: purchased,
      action: () => {
        if (this.runState.purchasedOfferIds.includes(id)) {
          this.interactionOverlay.setStatus('本局已经购买过该商品', false);
          return false;
        }
        if (!spendRunGold(this.runState, cost)) {
          this.interactionOverlay.setStatus('局内金币不足', false);
          return false;
        }
        this.runState.purchasedOfferIds.push(id);
        apply();
        return true;
      },
    };
  }

  private toggleRunSkill(id: string): boolean {
    const selected = this.runState.equippedSkills;
    const index = selected.indexOf(id);
    if (index >= 0) selected.splice(index, 1);
    else if (selected.length < this.save.player.skillSlots) selected.push(id);
    else {
      this.interactionOverlay.setStatus(`最多装备 ${this.save.player.skillSlots} 个言灵`, false);
      return false;
    }
    this.save.equippedSkills = [...selected];
    this.refreshFreeCombatAllowlist();
    return true;
  }

  private executeNpcVoice(actionId: string): boolean {
    if (!this.activeInteractable) return false;
    const kind = this.activeInteractable.definition.kind;
    const actions = this.interactionActions(kind);
    const action = actions.find((entry) => entry.id === actionId && !entry.disabled);
    if (!action) {
      this.interactionOverlay.setStatus('当前实体没有对应服务', false);
      return false;
    }
    return action.action() !== false;
  }

  private refreshFreeCombatAllowlist(): void {
    this.voiceRouter.setFreeCombat([
      ...new Set([
        ...this.arena.lesson.words.map((word) => word.itemId).filter((id): id is string => Boolean(id)),
        ...this.runState.equippedSkills,
      ]),
    ]);
    this.syncVoiceInterpretationContext();
  }

  private voiceContextKey(): string {
    return JSON.stringify(this.voiceRouter.active);
  }

  private syncVoiceInterpretationContext(): void {
    this.voiceOverlay?.setInterpretationContext(this.voiceRouter.active as unknown as Record<string, unknown>);
  }

  private applyRunBuffs(): void {
    if (this.runState.temporaryBuffs.includes('max-health')) {
      this.player.stats.maxHealth += 15;
      this.player.stats.health = Math.min(this.player.stats.maxHealth, this.runState.health);
    }
    if (this.runState.temporaryBuffs.includes('power')) this.equipment.setBaseDamageMultiplierAtLeast(1.18);
    if (this.runState.temporaryBuffs.includes('speed')) this.player.setMoveSpeedMultiplier(1.15);
  }

  private checkpoint(): void {
    this.runState.health = Math.max(1, Math.round(this.player.stats.health));
    this.runState.stamina = Math.max(0, Math.round(this.player.stats.stamina));
    this.save.activeRun = this.runState;
    this.save.rogue.bestRoomsCleared = Math.max(this.save.rogue.bestRoomsCleared, this.runState.lastClearedRoomIndex + 1);
    SaveManager.save(this.save);
  }

  private finishRun(won: boolean): void {
    if (this.runEnded) return;
    this.runEnded = true;
    this.bulletTime.exit();
    this.voiceOverlay.cancel();
    let settledGold = 0;
    if (won) {
      const result = settleRunVictory(this.runState, this.save.player.coins);
      this.save.player.coins = result.permanentCoins;
      settledGold = result.transferred;
      this.save.rogue.completedRuns += 1;
      this.save.rogue.bossesDefeated += 1;
      this.save.rogue.bestVoiceGates = Math.max(this.save.rogue.bestVoiceGates, this.voiceGateCount);
      this.save.player.englishXp += this.stats.correctExpressions * 8 + this.stats.independentExpressions * 4;
      this.save.activeRun = undefined;
    } else {
      const result = settleRunDeath(this.runState, this.save.player.coins);
      this.save.player.coins = result.permanentCoins;
      settledGold = result.transferred;
      this.save.rogue.deaths += 1;
      this.save.activeRun = undefined;
    }
    SaveManager.save(this.save);
    this.physics.pause();
    this.time.delayedCall(700, () => this.scene.start('RogueResultScene', {
      won,
      roomsCleared: this.stats.roomsCleared,
      runGold: settledGold,
      permanentCoins: this.save.player.coins,
      voiceUses: this.stats.voiceUses,
      correctExpressions: this.stats.correctExpressions,
      independentExpressions: this.stats.independentExpressions,
      damageDealt: this.stats.damageDealt,
      damageTaken: this.stats.damageTaken,
    }));
  }

  private refreshHud(): void {
    this.healthBar.width = 300 * Phaser.Math.Clamp(this.player.stats.health / this.player.stats.maxHealth, 0, 1);
    this.staminaBar.width = 210 * Phaser.Math.Clamp(this.player.stats.stamina / this.player.stats.maxStamina, 0, 1);
    this.goldText.setText(`RUN ${this.runState.runGold}  ·  META ${this.save.player.coins}`);
    this.progressText.setText(`ROOM ${this.activeRoomIndex + 1} / 7  ·  SEED ${this.run.seed.toUpperCase()}`);
    if (this.boss) this.bossBar.width = 360 * Phaser.Math.Clamp(this.boss.stats.health / this.boss.stats.maxHealth, 0, 1);
  }

  private showRoomBanner(room: GeneratedRoom): void {
    const text = this.add.text(640, 315, `${String(room.index + 1).padStart(2, '0')}  ${this.roomName(room.type)}`, {
      fontFamily: 'Arial Black, Arial',
      fontSize: '32px',
      color: '#ffffff',
      letterSpacing: 4,
    }).setOrigin(.5).setScrollFactor(0).setDepth(90).setAlpha(0).setShadow(0, 5, '#000000', 12);
    this.tweens.add({ targets: text, alpha: 1, y: 305, duration: 210, hold: 520, yoyo: true, onComplete: () => text.destroy() });
  }

  private roomName(type: GeneratedRoom['type']): string {
    const names: Record<GeneratedRoom['type'], string> = {
      start: '起始营地',
      language: '言灵障碍',
      combat: '交战区',
      command: '命令方块',
      safe: '夜行市集',
      elite: '精英封锁',
      boss: '无言圣所',
    };
    return names[type];
  }

  private handleVisibilityChange = (): void => {
    if (this.runEnded) return;
    if (document.hidden) {
      this.voiceOverlay?.cancel();
      if (!this.pausedByOverlay) this.physics.pause();
      this.checkpoint();
    } else if (!this.pausedByOverlay && !this.runEnded) {
      this.physics.resume();
    }
  };

  private cleanup(): void {
    if (!this.runEnded) this.checkpoint();
    EventBus.off(GameEvents.VOICE_RESULT, this.handleVoiceResult, this);
    EventBus.off(GameEvents.VOICE_INTERPRETATION, this.handleVoiceInterpretation, this);
    EventBus.off(GameEvents.VOICE_INTERPRETATION_FAILED, this.handleVoiceInterpretationFailed, this);
    EventBus.off(GameEvents.VOICE_CHANNEL, this.handleVoiceChannel, this);
    EventBus.off(GameEvents.VOICE_ERROR, this.handleVoiceError, this);
    EventBus.off(GameEvents.TEXT_INPUT_FOCUS, this.handleTextFocus, this);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.voiceOverlay?.destroy();
    this.interactionOverlay?.destroy();
    this.bulletTime?.destroy();
    this.touch?.destroy();
    this.equipment?.destroy();
    this.combatVfx?.destroy();
    this.audio.close();
    document.querySelector('#dom-overlay')?.replaceChildren();
  }
}
