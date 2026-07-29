import Phaser from 'phaser';

export interface RogueOverlayOption {
  id: string;
  label: string;
  detail: string;
  accent?: number;
  disabled?: boolean;
  action: () => boolean | void;
}

export class RogueInteractionOverlay {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly optionObjects: Phaser.GameObjects.GameObject[] = [];
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly title: Phaser.GameObjects.Text;
  private readonly subtitle: Phaser.GameObjects.Text;
  private readonly status: Phaser.GameObjects.Text;
  private readonly closeButton: Phaser.GameObjects.Rectangle;
  private open = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly onClose: () => void,
  ) {
    this.shade = scene.add.rectangle(640, 360, 1280, 720, 0x01030a, .72)
      .setScrollFactor(0).setDepth(120).setVisible(false);
    const shell = scene.add.rectangle(0, 0, 820, 430, 0x07101d, .98)
      .setStrokeStyle(2, 0x63f0d4, .72);
    const inner = scene.add.rectangle(0, 0, 792, 402, 0x0a1424, .78)
      .setStrokeStyle(1, 0xffffff, .1);
    const rail = scene.add.rectangle(0, -212, 744, 4, 0x63f0d4, .86);
    this.title = scene.add.text(-352, -172, '', {
      fontFamily: 'Arial Black, Arial',
      fontSize: '31px',
      color: '#f6fbff',
    });
    this.subtitle = scene.add.text(-352, -128, '', {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '14px',
      color: '#91a5bf',
    });
    this.status = scene.add.text(-352, 164, '', {
      fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
      fontSize: '12px',
      color: '#73efd5',
    });
    this.closeButton = scene.add.rectangle(338, -172, 90, 34, 0x111d30, .96)
      .setStrokeStyle(1, 0x7185a5, .62)
      .setInteractive({ useHandCursor: true });
    const closeText = scene.add.text(338, -172, '关闭  ESC', {
      fontFamily: 'Arial',
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#dfe8f7',
    }).setOrigin(.5);
    this.panel = scene.add.container(640, 420, [
      shell, inner, rail, this.title, this.subtitle, this.status, this.closeButton, closeText,
    ]).setScrollFactor(0).setDepth(121).setVisible(false);
    this.closeButton.on('pointerdown', () => this.close());
    this.objects.push(this.shade, this.panel);
  }

  get visible(): boolean { return this.open; }

  show(title: string, subtitle: string, options: readonly RogueOverlayOption[]): void {
    this.clearOptions();
    this.open = true;
    this.title.setText(title);
    this.subtitle.setText(subtitle);
    this.status.setText('选择一项服务 · 关闭后继续远征');
    options.forEach((option, index) => {
      const x = -238 + index % 3 * 238;
      const y = -42 + Math.floor(index / 3) * 102;
      const accent = option.accent ?? 0x63f0d4;
      const box = this.scene.add.rectangle(x, y, 214, 78, 0x101b2e, option.disabled ? .45 : .92)
        .setStrokeStyle(1, accent, option.disabled ? .18 : .55);
      const heading = this.scene.add.text(x, y - 15, option.label, {
        fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
        fontSize: '14px',
        fontStyle: 'bold',
        color: option.disabled ? '#59677c' : '#f4f8ff',
      }).setOrigin(.5);
      const detail = this.scene.add.text(x, y + 14, option.detail, {
        fontFamily: '"Noto Sans SC", "PingFang SC", Arial',
        fontSize: '9px',
        color: option.disabled ? '#4e5a6d' : `#${accent.toString(16).padStart(6, '0')}`,
      }).setOrigin(.5);
      if (!option.disabled) {
        box.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
          const executed = option.action();
          if (executed !== false) {
            this.status.setText(`${option.label} · 已执行`).setColor('#75f4d9');
            this.scene.tweens.add({ targets: [box, heading, detail], scale: .94, duration: 65, yoyo: true });
          }
        });
      }
      this.panel.add([box, heading, detail]);
      this.optionObjects.push(box, heading, detail);
    });
    this.shade.setVisible(true).setAlpha(0);
    this.panel.setVisible(true).setAlpha(0).setScale(.96);
    this.scene.tweens.add({ targets: this.shade, alpha: .72, duration: 130 });
    this.scene.tweens.add({ targets: this.panel, alpha: 1, scale: 1, duration: 180, ease: 'Cubic.out' });
  }

  setStatus(message: string, success = true): void {
    this.status.setText(message).setColor(success ? '#75f4d9' : '#ff9b91');
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.clearOptions();
    this.shade.setVisible(false);
    this.panel.setVisible(false);
    this.onClose();
  }

  destroy(): void {
    this.clearOptions();
    this.objects.forEach((object) => object.destroy());
  }

  private clearOptions(): void {
    this.optionObjects.forEach((object) => object.destroy());
    this.optionObjects.length = 0;
  }
}
