import { DEFENSE_MODULE_BY_ID } from './DefenseModules';
import type { DefenseModuleDefinition, DefenseModuleState } from './DefenseTypes';

export const DEFENSE_GRID_SIZE = 64;
export const DEFENSE_WORLD_WIDTH = 3840;
export const DEFENSE_CORE_X = 1920;
export const DEFENSE_PORTAL_X = { left: 160, right: 3680 } as const;
export const DEFENSE_BUILD_RANGE = 720;
export const DEFENSE_MAX_MODULES = 24;

export interface GridPlacementResult {
  valid: boolean;
  reason?: string;
  gridX: number;
  gridY: number;
}

const occupiedCells = (state: DefenseModuleState): Array<{ x: number; y: number }> => {
  const definition = DEFENSE_MODULE_BY_ID.get(state.moduleId);
  const width = definition?.footprint.width ?? 1;
  return Array.from({ length: width }, (_, index) => ({ x: state.gridX + index, y: state.gridY }));
};

export const snapWorldXToGrid = (worldX: number): number =>
  Math.round(worldX / DEFENSE_GRID_SIZE);

export const gridToWorldX = (gridX: number, footprintWidth = 1): number =>
  gridX * DEFENSE_GRID_SIZE + ((footprintWidth - 1) * DEFENSE_GRID_SIZE) / 2;

export const validatePlacement = (
  definition: DefenseModuleDefinition,
  gridX: number,
  gridY: number,
  playerX: number,
  modules: readonly DefenseModuleState[],
): GridPlacementResult => {
  if (modules.length >= DEFENSE_MAX_MODULES) return { valid: false, reason: '防御模块已达 24 个上限', gridX, gridY };
  if (gridY < 0 || gridY > 1) return { valid: false, reason: '模块最多堆叠两层', gridX, gridY };
  const worldX = gridToWorldX(gridX, definition.footprint.width);
  if (worldX < 320 || worldX > DEFENSE_WORLD_WIDTH - 320) return { valid: false, reason: '传送门附近无法建造', gridX, gridY };
  if (Math.abs(worldX - DEFENSE_CORE_X) < 210) return { valid: false, reason: '魔法核心附近无法建造', gridX, gridY };
  if (Math.abs(worldX - playerX) > DEFENSE_BUILD_RANGE) return { valid: false, reason: '超出 720px 施法范围', gridX, gridY };
  if (Math.abs(worldX - playerX) < 46) return { valid: false, reason: '不能在角色所在位置建造', gridX, gridY };

  const targetCells = Array.from({ length: definition.footprint.width }, (_, index) => ({ x: gridX + index, y: gridY }));
  const occupied = new Set(modules.flatMap(occupiedCells).map((cell) => `${cell.x}:${cell.y}`));
  if (targetCells.some((cell) => occupied.has(`${cell.x}:${cell.y}`))) {
    return { valid: false, reason: '目标位置已被占用', gridX, gridY };
  }
  if (gridY === 1) {
    if (!definition.stackable) return { valid: false, reason: '该模块不能放在第二层', gridX, gridY };
    const supported = targetCells.every((cell) => modules.some((state) => {
      if (state.gridY !== 0) return false;
      const support = DEFENSE_MODULE_BY_ID.get(state.moduleId);
      return support?.stackable && occupiedCells(state).some((entry) => entry.x === cell.x);
    }));
    if (!supported) return { valid: false, reason: '第二层需要完整承重面', gridX, gridY };
  }
  return { valid: true, gridX, gridY };
};

export const moduleAtGrid = (
  modules: readonly DefenseModuleState[],
  gridX: number,
  gridY: number,
): DefenseModuleState | undefined =>
  modules.find((state) => occupiedCells(state).some((cell) => cell.x === gridX && cell.y === gridY));
