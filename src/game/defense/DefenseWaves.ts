import type { DefenseEnemyKind, DefenseEnemySpawn, DefenseWaveDefinition } from './DefenseTypes';

const makeSpawns = (counts: Partial<Record<DefenseEnemyKind, number>>, intervalMs: number): DefenseEnemySpawn[] => {
  const kinds = Object.entries(counts).flatMap(([kind, count]) =>
    Array.from({ length: count ?? 0 }, () => kind as DefenseEnemyKind));
  return kinds.map((kind, index) => ({
    kind,
    side: index % 2 === 0 ? 'left' : 'right',
    delayMs: index * intervalMs,
  }));
};

export const DEFENSE_WAVES: readonly DefenseWaveDefinition[] = [
  { wave: 1, spawns: makeSpawns({ runner: 8 }, 760) },
  { wave: 2, spawns: makeSpawns({ runner: 10, brute: 2 }, 700) },
  { wave: 3, spawns: makeSpawns({ runner: 10, ranged: 4 }, 650) },
  { wave: 4, spawns: makeSpawns({ runner: 12, brute: 4, sapper: 2 }, 620) },
  { wave: 5, spawns: makeSpawns({ runner: 14, ranged: 5, sapper: 3 }, 570) },
  { wave: 6, spawns: makeSpawns({ runner: 12, brute: 7, ranged: 5, sapper: 4 }, 530) },
  { wave: 7, spawns: makeSpawns({ runner: 15, brute: 8, ranged: 7, sapper: 5 }, 490) },
  { wave: 8, spawns: [
    { kind: 'boss', side: 'left', delayMs: 0 },
    { kind: 'boss', side: 'right', delayMs: 900 },
    ...makeSpawns({ runner: 8, ranged: 4, sapper: 4 }, 650).map((spawn) => ({ ...spawn, delayMs: spawn.delayMs + 2200 })),
  ] },
] as const;

export const wavePreparationSeconds = (wave: number): number => wave <= 1 ? 45 : 25;

export const requiresManualReady = (wave: number): boolean => wave === 1;
