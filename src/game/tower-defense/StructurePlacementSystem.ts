// Phaser-facing structure placement/damage system. Keeps the actual game-object
// bookkeeping out of TowerDefenseScene.ts (which stays thin glue, per the
// project's testing ceiling — see CommandBlockEffectSystem.ts for the same
// hooks-injection shape this follows) while ResourceEconomy/WaveController stay
// pure and unit-tested.

import Phaser from 'phaser';
import type { Fighter } from '../entities/Fighter';
import { getStructureDefinition, type StructureKind } from './TowerDefenseContent';

export interface PlacedStructure {
  id: string;
  kind: StructureKind;
  hp: number;
  maxHp: number;
  gameObject: Phaser.GameObjects.Rectangle;
}

let nextStructureId = 1;

export class StructurePlacementSystem {
  private readonly structures: PlacedStructure[] = [];
  readonly blockingColliders: Phaser.Physics.Arcade.StaticGroup;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly getEnemies: () => readonly Fighter[],
  ) {
    this.blockingColliders = scene.physics.add.staticGroup();
  }

  get all(): readonly PlacedStructure[] {
    return this.structures;
  }

  build(kind: StructureKind, x: number, y: number): PlacedStructure {
    const definition = getStructureDefinition(kind);
    const rect = this.scene.add.rectangle(x, y, definition.displaySize.width, definition.displaySize.height, definition.color)
      .setStrokeStyle(2, 0xffffff, 0.35)
      .setDepth(8);
    const structure: PlacedStructure = {
      id: `structure-${nextStructureId++}`,
      kind,
      hp: definition.maxHp,
      maxHp: definition.maxHp,
      gameObject: rect,
    };
    if (definition.blocksMovement) {
      const collider = this.scene.add.rectangle(x, y, definition.displaySize.width, definition.displaySize.height, 0xffffff, 0.001);
      this.scene.physics.add.existing(collider, true);
      this.blockingColliders.add(collider);
      (collider.body as Phaser.Physics.Arcade.StaticBody).updateFromGameObject();
      rect.setData('collider', collider);
    }
    this.structures.push(structure);
    return structure;
  }

  /** Tick watchtower-style passive damage against enemies within range. Call once per frame. */
  update(delta: number): void {
    for (const structure of this.structures) {
      const definition = getStructureDefinition(structure.kind);
      if (definition.damagePerSecond <= 0) continue;
      for (const enemy of this.getEnemies()) {
        if (!enemy.active || enemy.defeated) continue;
        const distance = Phaser.Math.Distance.Between(structure.gameObject.x, structure.gameObject.y, enemy.x, enemy.y);
        if (distance <= definition.rangePx) {
          enemy.stats.health = Math.max(0, enemy.stats.health - definition.damagePerSecond * (delta / 1000));
        }
      }
    }
  }

  damage(structureId: string, amount: number): 'destroyed' | 'damaged' | 'not-found' {
    const structure = this.structures.find((entry) => entry.id === structureId);
    if (!structure) return 'not-found';
    structure.hp = Math.max(0, structure.hp - amount);
    if (structure.hp > 0) return 'damaged';
    const collider = structure.gameObject.getData('collider') as Phaser.GameObjects.GameObject | undefined;
    collider?.destroy();
    structure.gameObject.destroy();
    this.structures.splice(this.structures.indexOf(structure), 1);
    return 'destroyed';
  }

  destroy(): void {
    this.structures.forEach((structure) => {
      const collider = structure.gameObject.getData('collider') as Phaser.GameObjects.GameObject | undefined;
      collider?.destroy();
      structure.gameObject.destroy();
    });
    this.structures.length = 0;
  }
}
