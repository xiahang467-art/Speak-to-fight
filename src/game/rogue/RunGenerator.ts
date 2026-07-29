import type {
  GeneratedRoom,
  PlatformDefinition,
  RoomChunkDefinition,
  RogueRoomType,
  RunDefinition,
} from './RogueTypes';
import type { ArenaId } from '../arena/BattleContent';

const floor = (width: number): PlatformDefinition => ({ x: width / 2, y: 590, width, height: 64 });
const ledge = (x: number, y: number, width: number): PlatformDefinition => ({ x, y, width, height: 18 });

const chunks: Record<RogueRoomType, readonly RoomChunkDefinition[]> = {
  start: [{
    id: 'start-camp',
    type: 'start',
    width: 1120,
    platforms: [floor(1120), ledge(760, 458, 220)],
    enemies: [],
    interactables: [
      { id: 'booksmith-start', kind: 'booksmith', x: 430, y: 510, label: '魔法书匠', subtitle: '装备与调整本局言灵' },
      { id: 'archive-start', kind: 'archive', x: 790, y: 510, label: '记忆档案', subtitle: '查看掌握度与校准言灵' },
    ],
    lessonIds: ['lesson-sky-ruins'],
  }],
  language: [
    {
      id: 'language-ruin-door',
      type: 'language',
      width: 1320,
      platforms: [floor(1320), ledge(320, 445, 220), ledge(960, 405, 250)],
      enemies: [],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
      challenge: { id: 'open-ruin-door', prompt: 'Say “Open the door.”', targetWord: 'door', intent: 'OPEN_OBJECT', itemId: 'door' },
    },
    {
      id: 'language-stone-lock',
      type: 'language',
      width: 1280,
      platforms: [floor(1280), ledge(300, 432, 230), ledge(930, 432, 230)],
      enemies: [],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
      challenge: { id: 'open-stone-lock', prompt: 'Say “Open the lock.”', targetWord: 'lock', intent: 'OPEN_OBJECT', itemId: 'lock' },
    },
  ],
  combat: [
    {
      id: 'combat-crossfire',
      type: 'combat',
      width: 1420,
      platforms: [floor(1420), ledge(370, 438, 250), ledge(1030, 390, 250)],
      enemies: [{ x: 690, y: 480, kind: 'grunt' }, { x: 1060, y: 320, kind: 'ranged' }],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
    },
    {
      id: 'combat-steps',
      type: 'combat',
      width: 1360,
      platforms: [floor(1360), ledge(360, 470, 220), ledge(670, 410, 220), ledge(980, 350, 220)],
      enemies: [{ x: 590, y: 480, kind: 'grunt' }, { x: 1010, y: 280, kind: 'grunt' }],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
    },
  ],
  command: [
    {
      id: 'command-ancient-lever',
      type: 'command',
      width: 1320,
      platforms: [floor(1320), ledge(310, 450, 220), ledge(650, 390, 220), ledge(990, 450, 220)],
      enemies: [],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
      challenge: { id: 'command-lever', prompt: 'Read the glowing word: LEVER', targetWord: 'lever', intent: 'USE_OBJECT', itemId: 'lever' },
    },
    {
      id: 'command-shield',
      type: 'command',
      width: 1260,
      platforms: [floor(1260), ledge(350, 420, 260), ledge(880, 380, 280)],
      enemies: [{ x: 870, y: 310, kind: 'ranged' }],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
      challenge: { id: 'command-shield', prompt: 'Read the glowing word: SHIELD', targetWord: 'shield', intent: 'SUMMON_EQUIPMENT', itemId: 'shield' },
    },
  ],
  safe: [{
    id: 'safe-market',
    type: 'safe',
    width: 1260,
    platforms: [floor(1260), ledge(930, 455, 210)],
    enemies: [],
    interactables: [
      { id: 'doctor-safe', kind: 'doctor', x: 300, y: 510, label: '旅途医生', subtitle: '恢复生命与体力' },
      { id: 'merchant-safe', kind: 'merchant', x: 620, y: 510, label: '夜行商人', subtitle: '购买本局强化' },
      { id: 'bank-safe', kind: 'bank', x: 940, y: 510, label: '灵币结算台', subtitle: '把局内金币存为永久金币' },
    ],
    lessonIds: ['lesson-sky-ruins'],
  }],
  elite: [
    {
      id: 'elite-warden',
      type: 'elite',
      width: 1450,
      platforms: [floor(1450), ledge(390, 430, 250), ledge(1030, 430, 250)],
      enemies: [{ x: 770, y: 470, kind: 'elite' }],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
      challenge: { id: 'elite-tablet', prompt: 'Break the seal: “Read the tablet.”', targetWord: 'tablet', intent: 'USE_OBJECT', itemId: 'tablet' },
    },
    {
      id: 'elite-duel',
      type: 'elite',
      width: 1480,
      platforms: [floor(1480), ledge(440, 410, 250), ledge(1040, 355, 260)],
      enemies: [{ x: 800, y: 470, kind: 'elite' }, { x: 1080, y: 285, kind: 'ranged' }],
      interactables: [],
      lessonIds: ['lesson-sky-ruins'],
      challenge: { id: 'elite-statue', prompt: 'Disrupt the guard: “Check the statue.”', targetWord: 'statue', intent: 'USE_OBJECT', itemId: 'statue' },
    },
  ],
  boss: [{
    id: 'boss-sanctum',
    type: 'boss',
    width: 1680,
    platforms: [floor(1680), ledge(420, 410, 260), ledge(1260, 410, 260)],
    enemies: [{ x: 1170, y: 430, kind: 'boss' }],
    interactables: [],
    lessonIds: ['lesson-sky-ruins'],
  }],
};

function hashSeed(seed: string): number {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function randomFactory(seed: string): () => number {
  let state = hashSeed(seed) || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

const pick = <T>(values: readonly T[], random: () => number): T => values[Math.floor(random() * values.length)];

export function createRunSeed(now = Date.now()): string {
  return `${now.toString(36)}-${Math.floor(Math.random() * 0xffffff).toString(36)}`;
}

export function generateRun(seed: string, biomeId: ArenaId = 'neon-shrine'): RunDefinition {
  const random = randomFactory(seed);
  const sequence: RogueRoomType[] = ['start', 'language', 'combat', 'command', 'safe', 'elite', 'boss'];
  let cursor = 0;
  const rooms: GeneratedRoom[] = sequence.map((type, index) => {
    const source = pick(chunks[type], random);
    const room: GeneratedRoom = {
      ...source,
      platforms: source.platforms.map((platform) => ({ ...platform })),
      enemies: source.enemies.map((enemy) => ({ ...enemy })),
      interactables: source.interactables.map((entity) => ({ ...entity })),
      index,
      startX: cursor,
      endX: cursor + source.width,
      variantId: source.id,
    };
    cursor = room.endX;
    return room;
  });
  return { seed, biomeId, rooms, worldWidth: cursor };
}

export function validateRunReachability(run: RunDefinition): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (run.rooms.length !== 7) errors.push('run must contain seven rooms');
  if (run.rooms[0]?.type !== 'start') errors.push('first room must be start');
  if (run.rooms.at(-1)?.type !== 'boss') errors.push('last room must be boss');
  if (!run.rooms.some((room) => room.type === 'safe')) errors.push('safe room missing');
  if (!run.rooms.some((room) => room.type === 'language')) errors.push('language room missing');
  run.rooms.forEach((room) => {
    const floorPlatform = room.platforms.find((platform) => platform.y >= 560 && platform.width >= room.width * .9);
    if (!floorPlatform) errors.push(`${room.id}: traversable floor missing`);
    room.platforms.forEach((platform) => {
      if (platform.width < 120) errors.push(`${room.id}: landing platform too narrow`);
      if (platform.y < 280 || platform.y > 640) errors.push(`${room.id}: platform outside playable height`);
    });
  });
  return { valid: errors.length === 0, errors };
}

export function roomAtX(run: RunDefinition, x: number): GeneratedRoom {
  return run.rooms.find((room) => x >= room.startX && x < room.endX) ?? run.rooms[run.rooms.length - 1];
}
