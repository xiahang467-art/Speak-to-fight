import Phaser from 'phaser';

export class RogueCameraController {
  private lookAhead = 0;

  constructor(
    private readonly camera: Phaser.Cameras.Scene2D.Camera,
    private readonly worldWidth: number,
  ) {
    camera.setBounds(0, 0, worldWidth, 720);
    camera.setDeadzone(250, 240);
    camera.setRoundPixels(false);
  }

  snapTo(x: number): void {
    this.camera.setScroll(Phaser.Math.Clamp(x - this.camera.width * .36, 0, this.maxScrollX), 0);
  }

  update(playerX: number, velocityX: number, deltaMs: number): void {
    const desiredAhead = Phaser.Math.Clamp(velocityX / 360, -1, 1) * 145;
    const aheadBlend = 1 - Math.exp(-Math.max(0, deltaMs) / 180);
    this.lookAhead = Phaser.Math.Linear(this.lookAhead, desiredAhead, aheadBlend);
    const target = Phaser.Math.Clamp(playerX + this.lookAhead - this.camera.width * .42, 0, this.maxScrollX);
    const followBlend = 1 - Math.exp(-Math.max(0, deltaMs) / 105);
    this.camera.setScroll(Phaser.Math.Linear(this.camera.scrollX, target, followBlend), 0);
  }

  pulse(scene: Phaser.Scene, zoom: number, duration: number): void {
    const scrollX = this.camera.scrollX;
    const scrollY = this.camera.scrollY;
    scene.tweens.killTweensOf(this.camera);
    this.camera.setZoom(1);
    scene.tweens.add({
      targets: this.camera,
      zoom,
      duration,
      yoyo: true,
      ease: 'Sine.out',
      onUpdate: () => this.camera.setScroll(scrollX, scrollY),
      onComplete: () => this.camera.setZoom(1).setScroll(scrollX, scrollY),
    });
  }

  private get maxScrollX(): number {
    return Math.max(0, this.worldWidth - this.camera.width);
  }
}
