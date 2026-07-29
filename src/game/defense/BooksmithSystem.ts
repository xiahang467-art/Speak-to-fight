import type { GameSave } from '../../storage/SaveManager';
import { DEFENSE_MODULE_BY_ID } from './DefenseModules';
import type {
  ActiveDefenseRun,
  DefenseFormula,
  DefenseScrollId,
  FormulaRuneId,
} from './DefenseTypes';

export type BooksmithUpgradeId = 'vitality' | 'manaPool' | 'manaRegen';

export interface BooksmithOffer {
  id: string;
  name: string;
  description: string;
  price: number;
}

export interface BooksmithPurchaseResult {
  success: boolean;
  message: string;
}

export const WORD_OFFERS: readonly BooksmithOffer[] = [
  { id: 'door', name: 'DOOR · 遗迹壁垒', description: '更宽、更坚固的重型屏障。', price: 40 },
  { id: 'bell', name: 'BELL · 回响钟塔', description: '周期性减速并眩晕敌人。', price: 55 },
  { id: 'lantern', name: 'LANTERN · 炎灯', description: '持续灼烧附近的敌人。', price: 65 },
  { id: 'bamboo', name: 'BAMBOO · 竹刺陷阱', description: '触发高伤害地面尖刺。', price: 70 },
  { id: 'statue', name: 'STATUE · 守卫雕像', description: '发射中距离灵能弹。', price: 90 },
  { id: 'lamp', name: 'LAMP · 聚光灯', description: '增强附近模块射程。', price: 100 },
  { id: 'clock', name: 'CLOCK · 时序信标', description: '加快附近模块的攻击。', price: 110 },
] as const;

export const RUNE_OFFERS: readonly (BooksmithOffer & { id: FormulaRuneId })[] = [
  { id: 'fortify', name: '坚固符文', description: '模块最大生命提高25%。', price: 80 },
  { id: 'efficient', name: '节能符文', description: '放置魔力消耗降低15%。', price: 100 },
  { id: 'amplify', name: '增幅符文', description: '攻击、治疗或经济效果提高20%。', price: 120 },
  { id: 'rapid', name: '迅捷符文', description: '攻击与支援冷却降低18%。', price: 140 },
] as const;

export const SCROLL_OFFERS: readonly (BooksmithOffer & { id: DefenseScrollId })[] = [
  { id: 'mana', name: '魔力卷轴', description: '立即恢复100点魔力。', price: 20 },
  { id: 'repair', name: '修复卷轴', description: '所有模块恢复30%最大生命。', price: 35 },
  { id: 'ward', name: '守护卷轴', description: '为魔法书匠增加250点护盾。', price: 45 },
  { id: 'revive', name: '重生卷轴', description: '预备一次免损失立即复活。', price: 60 },
] as const;

export const UPGRADE_DEFINITIONS: Record<BooksmithUpgradeId, {
  name: string;
  description: string;
  maxLevel: number;
}> = {
  vitality: { name: '红色生命', description: '每级最大生命 +10', maxLevel: 5 },
  manaPool: { name: '蓝色魔力池', description: '每级上限 +40、开局魔力 +20', maxLevel: 5 },
  manaRegen: { name: '魔力恢复', description: '每级每秒恢复 +0.25', maxLevel: 4 },
};

export const upgradeCost = (id: BooksmithUpgradeId, currentLevel: number): number =>
  id === 'manaRegen' ? 75 + 50 * currentLevel : 50 + 35 * currentLevel;

export const maxMana = (save: GameSave): number =>
  500 + save.booksmith.manaPoolLevel * 40;

export const startingMana = (save: GameSave): number =>
  240 + save.booksmith.manaPoolLevel * 20;

export const manaRegenPerSecond = (save: GameSave): number =>
  1 + save.booksmith.manaRegenLevel * .25;

export const runeHealthMultiplier = (runeId?: FormulaRuneId): number =>
  runeId === 'fortify' ? 1.25 : 1;

export const runePlacementCostMultiplier = (runeId?: FormulaRuneId): number =>
  runeId === 'efficient' ? .85 : 1;

export const runeEffectMultiplier = (runeId?: FormulaRuneId): number =>
  runeId === 'amplify' ? 1.2 : 1;

export const runeCooldownMultiplier = (runeId?: FormulaRuneId): number =>
  runeId === 'rapid' ? .82 : 1;

export const normalizeFormulas = (
  formulas: readonly DefenseFormula[] | undefined,
  loadout: readonly string[],
): DefenseFormula[] =>
  loadout.map((moduleId) => {
    const existing = formulas?.find((formula) => formula.moduleId === moduleId);
    return existing ? { ...existing } : { moduleId };
  });

export const purchaseWord = (
  save: GameSave,
  moduleId: string,
): BooksmithPurchaseResult => {
  const offer = WORD_OFFERS.find((entry) => entry.id === moduleId);
  if (!offer || !DEFENSE_MODULE_BY_ID.has(moduleId)) return { success: false, message: '该词汇不在魔法书匠目录中' };
  if (save.defense.unlockedModules.includes(moduleId)) return { success: false, message: '该词汇已经解锁' };
  if (save.player.coins < offer.price) return { success: false, message: `永久金币不足 · 需要 ${offer.price}` };
  save.player.coins -= offer.price;
  save.defense.unlockedModules.push(moduleId);
  return { success: true, message: `${offer.name} 已永久解锁` };
};

export const purchaseRune = (
  save: GameSave,
  runeId: FormulaRuneId,
): BooksmithPurchaseResult => {
  const offer = RUNE_OFFERS.find((entry) => entry.id === runeId);
  if (!offer) return { success: false, message: '未知符文' };
  if (save.booksmith.unlockedRunes.includes(runeId)) return { success: false, message: '该符文已经拥有' };
  if (save.player.coins < offer.price) return { success: false, message: `永久金币不足 · 需要 ${offer.price}` };
  save.player.coins -= offer.price;
  save.booksmith.unlockedRunes.push(runeId);
  return { success: true, message: `${offer.name} 已永久解锁` };
};

export const purchaseUpgrade = (
  save: GameSave,
  run: ActiveDefenseRun,
  id: BooksmithUpgradeId,
): BooksmithPurchaseResult => {
  const definition = UPGRADE_DEFINITIONS[id];
  const key = `${id}Level` as 'vitalityLevel' | 'manaPoolLevel' | 'manaRegenLevel';
  const level = save.booksmith[key];
  if (level >= definition.maxLevel) return { success: false, message: `${definition.name} 已达到最高等级` };
  const price = upgradeCost(id, level);
  if (save.player.coins < price) return { success: false, message: `永久金币不足 · 需要 ${price}` };
  save.player.coins -= price;
  save.booksmith[key] += 1;
  if (id === 'vitality') {
    save.player.maxHealth += 10;
    run.playerHealth += 10;
  } else if (id === 'manaPool') {
    run.ink = Math.min(maxMana(save), run.ink + 20);
  }
  return { success: true, message: `${definition.name} 升至 LV.${level + 1}` };
};

export const purchaseScroll = (
  run: ActiveDefenseRun,
  scrollId: DefenseScrollId,
): BooksmithPurchaseResult => {
  const offer = SCROLL_OFFERS.find((entry) => entry.id === scrollId);
  if (!offer) return { success: false, message: '未知卷轴' };
  if (run.scrolls[scrollId] >= 3) return { success: false, message: '该卷轴已达到3张上限' };
  if (run.gold < offer.price) return { success: false, message: `本局金币不足 · 需要 ${offer.price}` };
  run.gold -= offer.price;
  run.scrolls[scrollId] += 1;
  return { success: true, message: `${offer.name} 已放入快捷栏` };
};

export const setFormulaModule = (
  save: GameSave,
  run: ActiveDefenseRun,
  slot: number,
  moduleId: string,
): BooksmithPurchaseResult => {
  if (!save.defense.unlockedModules.includes(moduleId)) return { success: false, message: '该词汇尚未解锁' };
  if (slot < 0 || slot >= run.formulas.length) return { success: false, message: '无效书页' };
  const existingSlot = run.formulas.findIndex((formula) => formula.moduleId === moduleId);
  if (existingSlot >= 0 && existingSlot !== slot) {
    const previous = run.formulas[slot].moduleId;
    run.formulas[existingSlot] = { ...run.formulas[existingSlot], moduleId: previous };
  }
  run.formulas[slot] = { ...run.formulas[slot], moduleId };
  run.selectedLoadout = run.formulas.map((formula) => formula.moduleId);
  save.defense.selectedLoadout = [...run.selectedLoadout];
  save.defense.formulas = run.formulas.map((formula) => ({ ...formula }));
  return { success: true, message: `${moduleId.toUpperCase()} 已写入第 ${slot + 1} 页` };
};

export const setFormulaRune = (
  save: GameSave,
  run: ActiveDefenseRun,
  slot: number,
  runeId?: FormulaRuneId,
): BooksmithPurchaseResult => {
  if (runeId && !save.booksmith.unlockedRunes.includes(runeId)) return { success: false, message: '该符文尚未解锁' };
  if (slot < 0 || slot >= run.formulas.length) return { success: false, message: '无效书页' };
  run.formulas[slot] = { ...run.formulas[slot], runeId };
  save.defense.formulas = run.formulas.map((formula) => ({ ...formula }));
  return { success: true, message: runeId ? '符文已经装入法术公式' : '已卸下符文' };
};
