import Phaser from 'phaser';
import { SaveManager } from '../../storage/SaveManager';

type Tap = 'jump' | 'roll' | 'book' | 'interact';

export class DefenseTouchControls {
  private left = false;
  private right = false;
  private jumpQueued = false;
  private jumpHeld = false;
  private rollQueued = false;
  private bookQueued = false;
  private interactQueued = false;
  private readonly interactButton: Phaser.GameObjects.Container;
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly haptics = SaveManager.load().settings.hapticsEnabled !== false;

  constructor(scene: Phaser.Scene) {
    this.hold(scene, 88, 626, '‹', (value) => { this.left = value; });
    this.hold(scene, 176, 626, '›', (value) => { this.right = value; });
    this.tap(scene, 1010, 626, '↟', 'jump');
    this.tap(scene, 1100, 626, '↻', 'roll');
    this.tap(scene, 1190, 596, '书', 'book', 0x63f0d4);
    this.interactButton = this.tap(scene, 1190, 500, '交', 'interact', 0xffd77b).setVisible(false);
  }

  get movement(): -1 | 0 | 1 { return this.left ? -1 : this.right ? 1 : 0; }
  get isJumpHeld(): boolean { return this.jumpHeld; }
  consumeJump(): boolean { const value = this.jumpQueued; this.jumpQueued = false; return value; }
  consumeRoll(): boolean { const value = this.rollQueued; this.rollQueued = false; return value; }
  consumeBook(): boolean { const value = this.bookQueued; this.bookQueued = false; return value; }
  consumeInteract(): boolean { const value = this.interactQueued; this.interactQueued = false; return value; }
  setInteractVisible(visible: boolean): void {
    this.interactButton.setVisible(visible);
    if (!visible) this.interactQueued = false;
  }
  destroy(): void { this.objects.forEach((object) => object.destroy()); }

  private hold(scene: Phaser.Scene, x: number, y: number, label: string, change: (value: boolean) => void): void {
    const button = this.button(scene, x, y, label, 0x7999d7);
    const release = () => { change(false); button.setScale(1); };
    button.on('pointerdown', () => { change(true); button.setScale(.92); this.buzz(7); })
      .on('pointerup', release).on('pointerout', release).on('pointerupoutside', release);
  }

  private tap(scene: Phaser.Scene, x: number, y: number, label: string, action: Tap, color = 0x9e83e8): Phaser.GameObjects.Container {
    const button = this.button(scene, x, y, label, color);
    const release = () => {
      if (action === 'jump') this.jumpHeld = false;
      button.setScale(1);
    };
    button.on('pointerdown', () => {
      if (action === 'jump') { this.jumpQueued = true; this.jumpHeld = true; }
      if (action === 'roll') this.rollQueued = true;
      if (action === 'book') this.bookQueued = true;
      if (action === 'interact') this.interactQueued = true;
      button.setScale(.92);
      this.buzz(action === 'book' ? 12 : 8);
    }).on('pointerup', release).on('pointerout', release).on('pointerupoutside', release);
    return button;
  }

  private button(scene: Phaser.Scene, x: number, y: number, label: string, color: number): Phaser.GameObjects.Container {
    const outer = scene.add.circle(0, 0, 39, 0x030814, .62).setStrokeStyle(1, 0xffffff, .14);
    const inner = scene.add.circle(0, 0, 33, 0x0b1628, .78).setStrokeStyle(2, color, .7);
    const text = scene.add.text(0, -1, label, {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: label === '书' ? '20px' : '31px',
      fontStyle: 'bold',
      color: '#f3fbff',
    }).setOrigin(.5);
    const container = scene.add.container(x, y, [outer, inner, text])
      .setScrollFactor(0).setDepth(200).setSize(82, 82)
      .setInteractive(new Phaser.Geom.Circle(41, 41, 39), Phaser.Geom.Circle.Contains);
    this.objects.push(container);
    return container;
  }

  private buzz(duration: number): void {
    if (this.haptics && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) navigator.vibrate?.(duration);
  }
}
