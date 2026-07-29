import { DEFENSE_MODULE_BY_ID } from './DefenseModules';
import type { DefenseAction, DefenseSpellMatch } from './DefenseTypes';

const normalize = (text: string): string => text
  .trim()
  .toLowerCase()
  .replace(/[.!?。！？]+$/g, '')
  .replace(/\s+/g, ' ');

const exactPatterns: Array<{ action: DefenseAction; pattern: RegExp }> = [
  { action: 'repair', pattern: /^(?:please )?repair this ([a-z]+(?: [a-z]+)?)$/ },
  { action: 'upgrade', pattern: /^(?:please )?upgrade this ([a-z]+(?: [a-z]+)?)$/ },
  { action: 'remove', pattern: /^(?:please )?remove this ([a-z]+(?: [a-z]+)?)$/ },
];

export const resolveDefenseSpell = (
  text: string,
  allowedModuleIds: readonly string[],
): DefenseSpellMatch | undefined => {
  const normalizedText = normalize(text);
  if (normalizedText === 'start' || normalizedText === 'start the wave') {
    return { action: 'start-wave', normalizedText };
  }
  const spokenModule = [...DEFENSE_MODULE_BY_ID.values()].find((module) =>
    normalizedText === module.word || normalizedText === `${module.word} block`);
  if (spokenModule) {
    return allowedModuleIds.includes(spokenModule.id)
      ? { action: 'place', moduleId: spokenModule.id, normalizedText }
      : undefined;
  }
  for (const { action, pattern } of exactPatterns) {
    const match = normalizedText.match(pattern);
    const nounPhrase = match?.[1];
    if (!nounPhrase) continue;
    const definition = [...DEFENSE_MODULE_BY_ID.values()].find((module) =>
      nounPhrase === module.word || nounPhrase === `${module.word} block`);
    if (!definition || !allowedModuleIds.includes(definition.id)) return undefined;
    return { action, moduleId: definition.id, normalizedText };
  }
  return undefined;
};
