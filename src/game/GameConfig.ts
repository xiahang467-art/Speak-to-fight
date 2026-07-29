import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { MainMenuScene } from './scenes/MainMenuScene';
import { PreloadScene } from './scenes/PreloadScene';
import { SettingsScene } from './scenes/SettingsScene';
import { DefenseScene } from './scenes/DefenseScene';
import { DefenseLoadoutScene } from './scenes/DefenseLoadoutScene';
import { LearningArchiveScene } from './scenes/LearningArchiveScene';
import { DefenseResultScene } from './scenes/DefenseResultScene';

export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 1280,
  height: 720,
  backgroundColor: '#090d19',
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 1350 }, debug: false },
  },
  scene: [
    BootScene,
    PreloadScene,
    MainMenuScene,
    SettingsScene,
    DefenseLoadoutScene,
    LearningArchiveScene,
    DefenseScene,
    DefenseResultScene,
  ],
  input: { gamepad: true },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720,
  },
  render: { antialias: true, pixelArt: false },
};
