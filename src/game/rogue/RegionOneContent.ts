import type { RogueRoomType } from './RogueTypes';

export interface RegionOneDecoration {
  key: string;
  x: number;
  y: number;
  scale?: number;
  depth?: number;
  alpha?: number;
  flipX?: boolean;
  challengeItemId?: string;
}

export const REGION_ONE_IMAGES: ReadonlyArray<readonly [string, string]> = [
  ['region-platform-left', '/assets/region-one/platforms/platform_large_left_01.png'],
  ['region-platform-middle', '/assets/region-one/platforms/platform_large_middle_01.png'],
  ['region-platform-right', '/assets/region-one/platforms/platform_large_right_01.png'],
  ['region-platform-long', '/assets/region-one/platforms/platform_long_01.png'],
  ['region-platform-medium-a', '/assets/region-one/platforms/platform_medium_01.png'],
  ['region-platform-medium-b', '/assets/region-one/platforms/platform_medium_02.png'],
  ['region-platform-stone', '/assets/region-one/platforms/platform_stone_long_01.png'],
  ['region-ground-low-a', '/assets/region-one/platforms/ground_low_01.png'],
  ['region-ground-low-b', '/assets/region-one/platforms/ground_low_02.png'],
  ['region-decor-grass', '/assets/region-one/platforms/decor_grass_01.png'],
  ['region-decor-flower', '/assets/region-one/platforms/decor_grass_flower_yellow_01.png'],
  ['region-decor-bush', '/assets/region-one/platforms/decor_bush_01.png'],
  ['region-decor-rock', '/assets/region-one/platforms/decor_rock_grass_01.png'],
  ['region-decor-stones', '/assets/region-one/platforms/decor_stone_stack_01.png'],
  ['region-decor-vine', '/assets/region-one/platforms/decor_vine_curled_01.png'],
  ['region-entity-arch', '/assets/region-one/entities/arch_01.png'],
  ['region-entity-pillar-a', '/assets/region-one/entities/pillar_02.png'],
  ['region-entity-pillar-b', '/assets/region-one/entities/pillar_03.png'],
  ['region-entity-pillar-c', '/assets/region-one/entities/pillar_06.png'],
  ['region-entity-owl', '/assets/region-one/entities/statue_owl.png'],
  ['region-entity-wing', '/assets/region-one/entities/statue_wing.png'],
  ['region-entity-guard', '/assets/region-one/entities/statue_guard.png'],
  ['region-entity-tablet', '/assets/region-one/entities/tablet.png'],
  ['region-entity-altar', '/assets/region-one/entities/altar.png'],
  ['region-entity-head', '/assets/region-one/entities/head.png'],
  ['region-entity-banner-blue', '/assets/region-one/entities/banner_blue.png'],
  ['region-entity-banner-red', '/assets/region-one/entities/banner_red.png'],
  ['region-entity-banner-white', '/assets/region-one/entities/banner_white.png'],
  ['region-entity-signpost', '/assets/region-one/entities/signpost.png'],
  ['region-entity-warning', '/assets/region-one/entities/warning_sign.png'],
  ['region-entity-notice', '/assets/region-one/entities/notice_board.png'],
  ['region-entity-crate', '/assets/region-one/entities/crate.png'],
  ['region-entity-barrel', '/assets/region-one/entities/barrel.png'],
  ['region-entity-rope', '/assets/region-one/entities/rope_fence.png'],
  ['region-entity-gallows', '/assets/region-one/entities/gallows.png'],
  ['region-entity-hook', '/assets/region-one/entities/hook_post.png'],
  ['region-entity-door', '/assets/region-one/entities/door.png'],
  ['region-entity-lock', '/assets/region-one/entities/lock.png'],
  ['region-entity-lever', '/assets/region-one/entities/lever.png'],
];

export const REGION_ONE_IMAGE_CROPS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  'region-entity-arch': [0, 0, 315, 281],
  'region-entity-banner-blue': [4, 22, 108, 216],
  'region-entity-owl': [0, 24, 157, 195],
  'region-entity-wing': [0, 8, 172, 214],
  'region-entity-signpost': [72, 0, 100, 205],
  'region-entity-notice': [78, 0, 94, 202],
  'region-entity-crate': [0, 18, 118, 183],
  'region-entity-gallows': [0, 20, 192, 202],
  'region-entity-hook': [0, 0, 142, 205],
  'region-entity-door': [0, 36, 160, 190],
  'region-entity-lock': [0, 40, 114, 170],
};

export const REGION_ONE_ROOM_DECOR: Record<RogueRoomType, readonly RegionOneDecoration[]> = {
  start: [
    { key: 'region-entity-pillar-b', x: 92, y: 558, scale: .72, depth: 4 },
    { key: 'region-entity-banner-red', x: 180, y: 555, scale: .66, depth: 5 },
    { key: 'region-entity-guard', x: 290, y: 558, scale: .64, depth: 5 },
    { key: 'region-entity-arch', x: 610, y: 558, scale: .78, depth: 4, alpha: .88 },
    { key: 'region-entity-tablet', x: 932, y: 558, scale: .68, depth: 5 },
    { key: 'region-entity-banner-red', x: 1040, y: 555, scale: .64, depth: 5, flipX: true },
  ],
  language: [
    { key: 'region-entity-head', x: 150, y: 558, scale: .66, depth: 5 },
    { key: 'region-entity-tablet', x: 350, y: 558, scale: .7, depth: 5 },
    { key: 'region-entity-pillar-b', x: 660, y: 558, scale: .8, depth: 4 },
    { key: 'region-entity-arch', x: 1080, y: 558, scale: .72, depth: 4 },
    { key: 'region-entity-door', x: 1080, y: 558, scale: .72, depth: 5, challengeItemId: 'door' },
    { key: 'region-entity-lock', x: 1080, y: 500, scale: .34, depth: 6, challengeItemId: 'lock' },
  ],
  combat: [
    { key: 'region-entity-pillar-c', x: 165, y: 558, scale: .78, depth: 4 },
    { key: 'region-entity-banner-red', x: 300, y: 555, scale: .68, depth: 5 },
    { key: 'region-entity-guard', x: 505, y: 558, scale: .7, depth: 5 },
    { key: 'region-entity-head', x: 790, y: 558, scale: .58, depth: 5 },
    { key: 'region-entity-barrel', x: 1050, y: 558, scale: .58, depth: 7 },
    { key: 'region-entity-barrel', x: 1160, y: 558, scale: .5, depth: 7 },
  ],
  command: [
    { key: 'region-entity-banner-red', x: 150, y: 555, scale: .62, depth: 5 },
    { key: 'region-entity-pillar-b', x: 335, y: 558, scale: .74, depth: 4 },
    { key: 'region-entity-tablet', x: 650, y: 558, scale: .86, depth: 5, challengeItemId: 'tablet' },
    { key: 'region-entity-lever', x: 650, y: 541, scale: .62, depth: 7, challengeItemId: 'lever' },
    { key: 'region-entity-head', x: 960, y: 558, scale: .56, depth: 6 },
    { key: 'region-entity-pillar-b', x: 1130, y: 558, scale: .76, depth: 4 },
  ],
  safe: [
    { key: 'region-entity-banner-red', x: 120, y: 555, scale: .62, depth: 5 },
    { key: 'region-entity-head', x: 225, y: 558, scale: .58, depth: 5 },
    { key: 'region-entity-arch', x: 630, y: 558, scale: .84, depth: 4, alpha: .82 },
    { key: 'region-entity-barrel', x: 1060, y: 558, scale: .54, depth: 7 },
    { key: 'region-entity-barrel', x: 1160, y: 558, scale: .58, depth: 7 },
    { key: 'region-entity-banner-red', x: 1225, y: 555, scale: .58, depth: 5, flipX: true },
  ],
  elite: [
    { key: 'region-entity-pillar-b', x: 130, y: 558, scale: .68, depth: 5 },
    { key: 'region-entity-head', x: 350, y: 558, scale: .72, depth: 5 },
    { key: 'region-entity-banner-red', x: 615, y: 555, scale: .72, depth: 5 },
    { key: 'region-entity-tablet', x: 760, y: 558, scale: .84, depth: 5, challengeItemId: 'tablet' },
    { key: 'region-entity-guard', x: 980, y: 558, scale: .76, depth: 5, challengeItemId: 'statue' },
    { key: 'region-entity-pillar-c', x: 1260, y: 558, scale: .72, depth: 5 },
  ],
  boss: [
    { key: 'region-entity-pillar-c', x: 135, y: 558, scale: .96, depth: 4 },
    { key: 'region-entity-guard', x: 360, y: 558, scale: .88, depth: 5 },
    { key: 'region-entity-banner-red', x: 570, y: 555, scale: .78, depth: 5 },
    { key: 'region-entity-arch', x: 840, y: 558, scale: 1.04, depth: 4, alpha: .84 },
    { key: 'region-entity-tablet', x: 840, y: 558, scale: .86, depth: 5, challengeItemId: 'tablet' },
    { key: 'region-entity-banner-red', x: 1110, y: 555, scale: .78, depth: 5 },
    { key: 'region-entity-guard', x: 1440, y: 558, scale: .88, depth: 5, flipX: true },
    { key: 'region-entity-pillar-c', x: 1590, y: 558, scale: .96, depth: 4, flipX: true },
  ],
};
