import type { DefenseModuleDefinition, DefenseModuleState, FormulaRuneId } from './DefenseTypes';

const spellTemplates = (word: string, nounPhrase = word): DefenseModuleDefinition['spellTemplates'] => ({
  place: word,
  repair: `Repair this ${nounPhrase}.`,
  upgrade: `Upgrade this ${nounPhrase}.`,
  remove: `Remove this ${nounPhrase}.`,
});

export const DEFAULT_DEFENSE_LOADOUT = [
  'wood', 'stone', 'iron', 'shield', 'sword', 'bottle', 'apple', 'coin',
] as const;

export const STARTER_MATERIAL_IDS = ['wood', 'stone', 'iron'] as const;

export const DEFAULT_DEFENSE_UNLOCKED = [
  ...DEFAULT_DEFENSE_LOADOUT,
] as const;

export const DEFENSE_MODULES: readonly DefenseModuleDefinition[] = [
  { id: 'wood', word: 'wood', nameZh: '木板方块', icon: '🪵', color: 0xd8a66b, textureKey: 'defense-material-wood', assetPath: '/assets/defense/materials/wood-block.webp', category: 'barrier', baseCost: 12, maxHealth: 150, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('wood', 'wood block'), effectId: 'material-wood-block', description: '便宜的基础建材，适合快速搭建和垫高。' },
  { id: 'stone', word: 'stone', nameZh: '石材方块', icon: '🪨', color: 0xbcc8d2, textureKey: 'defense-material-stone', assetPath: '/assets/defense/materials/stone-block.webp', category: 'barrier', baseCost: 18, maxHealth: 260, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('stone', 'stone block'), effectId: 'material-stone-block', description: '耐久和价格适中的基础墙体，适合大面积构筑。' },
  { id: 'iron', word: 'iron', nameZh: '铁块', icon: '⚙️', color: 0xaec5d8, textureKey: 'defense-material-iron', assetPath: '/assets/defense/materials/iron-block.webp', category: 'barrier', baseCost: 28, maxHealth: 390, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('iron', 'iron block'), effectId: 'material-iron-block', description: '高耐久承重建材，适合构筑防线骨架。' },
  { id: 'shield', word: 'shield', nameZh: '盾墙', icon: '🛡️', color: 0x6fe4ff, category: 'barrier', baseCost: 34, maxHealth: 340, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('shield'), effectId: 'barrier-shield-wall', description: '高生命阻挡，抵御正面冲击。' },
  { id: 'door', word: 'door', nameZh: '遗迹壁垒', icon: '🚪', color: 0xb59bff, category: 'barrier', baseCost: 58, maxHealth: 620, footprint: { width: 2, height: 1 }, stackable: false, spellTemplates: spellTemplates('door'), effectId: 'barrier-ruin-door', description: '宽型重装壁垒，适合封锁主路。' },
  { id: 'sword', word: 'sword', nameZh: '剑之图腾', icon: '⚔️', color: 0xffd77b, category: 'weapon', baseCost: 42, maxHealth: 180, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('sword'), effectId: 'weapon-arc-slash', description: '对近距离敌人释放弧形斩击。' },
  { id: 'bottle', word: 'bottle', nameZh: '瓶弹投射器', icon: '🧪', color: 0x7dffb2, category: 'weapon', baseCost: 50, maxHealth: 150, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('bottle'), effectId: 'weapon-bottle-splash', description: '投掷瓶弹，对一小片区域造成伤害。' },
  { id: 'bell', word: 'bell', nameZh: '回响钟塔', icon: '🔔', color: 0xffe694, category: 'support', baseCost: 54, maxHealth: 190, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('bell'), effectId: 'support-bell-stun', description: '周期性减速并短暂眩晕附近敌人。' },
  { id: 'lantern', word: 'lantern', nameZh: '炎灯', icon: '🏮', color: 0xff755e, category: 'weapon', baseCost: 46, maxHealth: 165, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('lantern'), effectId: 'weapon-lantern-burn', description: '持续灼烧进入光域的敌人。' },
  { id: 'bamboo', word: 'bamboo', nameZh: '竹刺陷阱', icon: '🎍', color: 0x66e28b, category: 'trap', baseCost: 28, maxHealth: 110, footprint: { width: 1, height: 1 }, stackable: false, spellTemplates: spellTemplates('bamboo'), effectId: 'trap-bamboo-spike', description: '贴地触发的高爆发竹刺。' },
  { id: 'statue', word: 'statue', nameZh: '守卫雕像', icon: '🗿', color: 0x90a8ff, category: 'weapon', baseCost: 62, maxHealth: 230, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('statue'), effectId: 'weapon-statue-bolt', description: '锁定中距离单体目标发射灵能弹。' },
  { id: 'clock', word: 'clock', nameZh: '时序信标', icon: '🕰️', color: 0x80eaff, category: 'support', baseCost: 66, maxHealth: 145, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('clock'), effectId: 'support-clock-haste', description: '降低附近攻击模块的冷却。' },
  { id: 'lamp', word: 'lamp', nameZh: '聚光灯', icon: '💡', color: 0xfff19a, category: 'support', baseCost: 48, maxHealth: 140, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('lamp'), effectId: 'support-lamp-focus', description: '提升附近模块的射程与命中效果。' },
  { id: 'apple', word: 'apple', nameZh: '生命驿站', icon: '🍎', color: 0xff6b7b, category: 'support', baseCost: 52, maxHealth: 210, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('apple'), effectId: 'support-apple-restore', description: '治疗玩家并缓慢修复相邻模块。' },
  { id: 'coin', word: 'coin', nameZh: '灵币铸台', icon: '🪙', color: 0xffd34e, category: 'economy', baseCost: 44, maxHealth: 105, footprint: { width: 1, height: 1 }, stackable: true, spellTemplates: spellTemplates('coin'), effectId: 'economy-coin-gold', description: '周期性生成金币，生命较低。' },
] as const;

export const DEFENSE_MODULE_BY_ID = new Map(DEFENSE_MODULES.map((module) => [module.id, module]));

export const effectiveMaxHealth = (
  module: DefenseModuleDefinition,
  level: number,
  runeId?: FormulaRuneId,
): number =>
  Math.round(
    module.maxHealth
    * (1 + (Math.max(1, level) - 1) * .35)
    * (runeId === 'fortify' ? 1.25 : 1),
  );

export const effectMultiplier = (level: number, runeId?: FormulaRuneId): number =>
  (1 + (Math.max(1, level) - 1) * .25) * (runeId === 'amplify' ? 1.2 : 1);

export const actionCost = (
  module: DefenseModuleDefinition,
  action: 'place' | 'repair' | 'upgrade',
  level: 1 | 2 | 3,
  assault: boolean,
): number => {
  const phaseMultiplier = assault ? 1.5 : 1;
  if (action === 'repair') return Math.ceil(module.baseCost * .3 * phaseMultiplier);
  if (action === 'upgrade') return Math.ceil(module.baseCost * (level === 1 ? .75 : 1.25) * phaseMultiplier);
  return Math.ceil(module.baseCost * phaseMultiplier);
};

export const removeRefund = (state: DefenseModuleState, assault: boolean): number =>
  Math.floor(state.investedInk * (assault ? .25 : .5));
