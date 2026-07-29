import type { RogueInteractableKind } from './RogueTypes';

const normalize = (value: string): string => value
  .toLowerCase()
  .normalize('NFKC')
  .replace(/[^a-z0-9\s'-]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export function resolveNpcAction(
  transcript: string,
  kind: RogueInteractableKind,
  unlockedSkills: readonly string[],
): string | undefined {
  const text = normalize(transcript);
  if (!text) return;
  if (kind === 'doctor') {
    if (/(stamina|energy|recover|体力)/.test(text)) return 'recover';
    if (/(upgrade|max health|maximum health|强化|上限)/.test(text)) return 'upgrade';
    if (/(heal|health|doctor|medicine|治疗|生命|恢复)/.test(text)) return 'heal';
    return;
  }
  if (kind === 'merchant') {
    if (/(food|meal|lunch|餐盒|食物)/.test(text)) return 'buy:food';
    if (/(power|damage|attack|刃语|攻击)/.test(text)) return 'buy:power';
    if (/(speed|move|fast|疾行|移速)/.test(text)) return 'buy:speed';
    return;
  }
  if (kind === 'bank') {
    return /(bank|deposit|save|coin|存入|结算|金币)/.test(text) ? 'bank' : undefined;
  }
  if (kind === 'booksmith') {
    const skill = unlockedSkills.find((id) => new RegExp(`(?:^|\\s)${id}(?:$|\\s)`).test(text));
    return skill ? `equip:${skill}` : undefined;
  }
  return /(archive|mastery|progress|record|档案|掌握|记录)/.test(text) ? 'archive' : undefined;
}
