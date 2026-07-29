import type { GameSave } from '../../storage/SaveManager';
import {
  purchaseRune,
  purchaseScroll,
  purchaseUpgrade,
  purchaseWord,
  RUNE_OFFERS,
  SCROLL_OFFERS,
  setFormulaModule,
  setFormulaRune,
  UPGRADE_DEFINITIONS,
  upgradeCost,
  WORD_OFFERS,
  type BooksmithUpgradeId,
} from '../defense/BooksmithSystem';
import { DEFENSE_MODULE_BY_ID } from '../defense/DefenseModules';
import type { ActiveDefenseRun, DefenseScrollId, FormulaRuneId } from '../defense/DefenseTypes';

type BooksmithTab = 'words' | 'upgrades' | 'formulas' | 'scrolls';

interface BooksmithOverlayOptions {
  save: GameSave;
  run: ActiveDefenseRun;
  onChange: () => void;
  onUpgrade: (id: BooksmithUpgradeId) => void;
  onClose: () => void;
}

const tabLabels: Record<BooksmithTab, string> = {
  words: '词汇模块',
  upgrades: '基础能力',
  formulas: '法术公式',
  scrolls: '魔法卷轴',
};

const runeLabels: Record<FormulaRuneId, string> = {
  fortify: '坚固',
  efficient: '节能',
  amplify: '增幅',
  rapid: '迅捷',
};

export class BooksmithOverlay {
  private readonly root: HTMLElement;
  private readonly save: GameSave;
  private readonly run: ActiveDefenseRun;
  private readonly onChange: () => void;
  private readonly onUpgrade: (id: BooksmithUpgradeId) => void;
  private readonly onClose: () => void;
  private tab: BooksmithTab = 'words';
  private message = '选择一项，让这本魔法书成长。';

  constructor(options: BooksmithOverlayOptions) {
    const host = document.querySelector<HTMLElement>('#dom-overlay');
    if (!host) throw new Error('无法找到 DOM 覆盖层 #dom-overlay');
    this.save = options.save;
    this.run = options.run;
    this.onChange = options.onChange;
    this.onUpgrade = options.onUpgrade;
    this.onClose = options.onClose;
    this.root = document.createElement('section');
    this.root.className = 'booksmith-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', '魔法书匠');
    host.append(this.root);
    this.render();
    window.addEventListener('keydown', this.keydown);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.keydown);
    this.root.remove();
  }

  private keydown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape') {
      event.preventDefault();
      this.onClose();
    }
  };

  private render(): void {
    this.root.innerHTML = `
      <div class="booksmith-backdrop" aria-hidden="true"></div>
      <div class="booksmith-shell">
        <img class="booksmith-panel-art" src="/assets/shop/shop-panel.png" alt="">
        <div class="booksmith-merchant">
          <img src="/assets/shop/merchant.png" alt="魔法书匠">
          <div><small>THE SPELLWRIGHT</small><strong>魔法书匠</strong><em>“把你认识的词，锻造成能守护世界的法术。”</em></div>
        </div>
        <header class="booksmith-header">
          <div>
            <small>ARCANE WORKSHOP · PREPARATION ONLY</small>
            <h2>${tabLabels[this.tab]}</h2>
          </div>
          <div class="booksmith-wallets">
            <span><i>◆</i> 永久金币 <b>${Math.floor(this.save.player.coins)}</b></span>
            <span><i>◈</i> 本局金币 <b>${Math.floor(this.run.gold)}</b></span>
          </div>
          <button class="booksmith-close" type="button" aria-label="关闭魔法书匠">×</button>
        </header>
        <nav class="booksmith-tabs" aria-label="商店分类">
          ${(Object.keys(tabLabels) as BooksmithTab[]).map((tab) => `
            <button type="button" data-tab="${tab}" class="${this.tab === tab ? 'active' : ''}">${tabLabels[tab]}</button>
          `).join('')}
        </nav>
        <main class="booksmith-content">${this.content()}</main>
        <footer class="booksmith-footer" aria-live="polite">
          <span>${this.message}</span>
          <small>商店打开时准备时间、移动、建造与言灵均已暂停</small>
        </footer>
      </div>
    `;
    this.bind();
  }

  private content(): string {
    if (this.tab === 'words') return this.wordContent();
    if (this.tab === 'upgrades') return this.upgradeContent();
    if (this.tab === 'formulas') return this.formulaContent();
    return this.scrollContent();
  }

  private wordContent(): string {
    return `
      <section class="booksmith-intro"><b>永久词汇书页</b><span>解锁后立即可写入当前八页魔法书，并永久保留。</span></section>
      <div class="booksmith-product-grid">
        ${WORD_OFFERS.map((offer) => {
          const owned = this.save.defense.unlockedModules.includes(offer.id);
          const module = DEFENSE_MODULE_BY_ID.get(offer.id);
          return `
            <article class="booksmith-card ${owned ? 'owned' : ''}">
              <span class="booksmith-card-icon">${module?.icon ?? '◇'}</span>
              <div><h3>${offer.name}</h3><p>${offer.description}</p></div>
              <button type="button" data-buy-word="${offer.id}" ${owned ? 'disabled' : ''}>
                ${owned ? '已解锁' : `◆ ${offer.price}`}
              </button>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  private upgradeContent(): string {
    const entries = Object.entries(UPGRADE_DEFINITIONS) as [BooksmithUpgradeId, typeof UPGRADE_DEFINITIONS[BooksmithUpgradeId]][];
    return `
      <section class="booksmith-intro"><b>永久基础能力</b><span>购买后立刻影响当前防线，并写入永久存档。</span></section>
      <div class="booksmith-upgrade-grid">
        ${entries.map(([id, definition]) => {
          const level = this.save.booksmith[`${id}Level` as keyof Pick<GameSave['booksmith'], 'vitalityLevel' | 'manaPoolLevel' | 'manaRegenLevel'>];
          const capped = level >= definition.maxLevel;
          return `
            <article class="booksmith-upgrade-card">
              <small>${id === 'vitality' ? 'VITALITY' : id === 'manaPool' ? 'MANA CAPACITY' : 'MANA FLOW'}</small>
              <h3>${definition.name}</h3>
              <p>${definition.description}</p>
              <div class="booksmith-levels">${Array.from({ length: definition.maxLevel }, (_, index) =>
                `<i class="${index < level ? 'filled' : ''}"></i>`).join('')}</div>
              <button type="button" data-buy-upgrade="${id}" ${capped ? 'disabled' : ''}>
                ${capped ? '已满级' : `升级 · ◆ ${upgradeCost(id, level)}`}
              </button>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  private formulaContent(): string {
    const moduleOptions = this.save.defense.unlockedModules
      .flatMap((id) => {
        const module = DEFENSE_MODULE_BY_ID.get(id);
        return module ? [{ id, label: `${module.word.toUpperCase()} · ${module.nameZh}` }] : [];
      });
    return `
      <section class="booksmith-intro"><b>单词书页＋强化符文</b><span>符文只会写入之后放置的模块；施法仍然只需念一个单词。</span></section>
      <div class="booksmith-formula-grid">
        ${this.run.formulas.map((formula, index) => `
          <article class="booksmith-formula-card">
            <small>PAGE ${String(index + 1).padStart(2, '0')}</small>
            <select data-formula-module="${index}" aria-label="第${index + 1}页词汇">
              ${moduleOptions.map((option) => `<option value="${option.id}" ${option.id === formula.moduleId ? 'selected' : ''}>${option.label}</option>`).join('')}
            </select>
            <select data-formula-rune="${index}" aria-label="第${index + 1}页符文">
              <option value="">无符文</option>
              ${this.save.booksmith.unlockedRunes.map((runeId) =>
                `<option value="${runeId}" ${runeId === formula.runeId ? 'selected' : ''}>${runeLabels[runeId]}符文</option>`).join('')}
            </select>
          </article>
        `).join('')}
      </div>
      <div class="booksmith-rune-market">
        ${RUNE_OFFERS.map((offer) => {
          const owned = this.save.booksmith.unlockedRunes.includes(offer.id);
          return `
            <article>
              <div><b>${offer.name}</b><span>${offer.description}</span></div>
              <button type="button" data-buy-rune="${offer.id}" ${owned ? 'disabled' : ''}>${owned ? '已拥有' : `◆ ${offer.price}`}</button>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  private scrollContent(): string {
    return `
      <section class="booksmith-intro"><b>本局魔法卷轴</b><span>使用本局金币购买，每种最多三张；可在战场底部快捷栏使用。</span></section>
      <div class="booksmith-scroll-grid">
        ${SCROLL_OFFERS.map((offer) => {
          const count = this.run.scrolls[offer.id];
          return `
            <article class="booksmith-scroll-card">
              <span>${offer.id === 'mana' ? '✦' : offer.id === 'repair' ? '⌁' : offer.id === 'ward' ? '◈' : '♢'}</span>
              <small>${count}/3</small>
              <h3>${offer.name}</h3>
              <p>${offer.description}</p>
              <button type="button" data-buy-scroll="${offer.id}" ${count >= 3 ? 'disabled' : ''}>
                ${count >= 3 ? '库存已满' : `购买 · ◈ ${offer.price}`}
              </button>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  private bind(): void {
    this.root.querySelector('.booksmith-close')?.addEventListener('click', this.onClose);
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button) => button.addEventListener('click', () => {
      this.tab = button.dataset.tab as BooksmithTab;
      this.message = `正在查看${tabLabels[this.tab]}`;
      this.render();
    }));
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-word]').forEach((button) => button.addEventListener('click', () => {
      this.apply(purchaseWord(this.save, button.dataset.buyWord ?? ''));
    }));
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-rune]').forEach((button) => button.addEventListener('click', () => {
      this.apply(purchaseRune(this.save, button.dataset.buyRune as FormulaRuneId));
    }));
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-upgrade]').forEach((button) => button.addEventListener('click', () => {
      const id = button.dataset.buyUpgrade as BooksmithUpgradeId;
      const result = purchaseUpgrade(this.save, this.run, id);
      if (result.success) this.onUpgrade(id);
      this.apply(result);
    }));
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-scroll]').forEach((button) => button.addEventListener('click', () => {
      this.apply(purchaseScroll(this.run, button.dataset.buyScroll as DefenseScrollId));
    }));
    this.root.querySelectorAll<HTMLSelectElement>('[data-formula-module]').forEach((select) => select.addEventListener('change', () => {
      this.apply(setFormulaModule(this.save, this.run, Number(select.dataset.formulaModule), select.value));
    }));
    this.root.querySelectorAll<HTMLSelectElement>('[data-formula-rune]').forEach((select) => select.addEventListener('change', () => {
      this.apply(setFormulaRune(
        this.save,
        this.run,
        Number(select.dataset.formulaRune),
        select.value ? select.value as FormulaRuneId : undefined,
      ));
    }));
  }

  private apply(result: { success: boolean; message: string }): void {
    this.message = result.message;
    if (result.success) this.onChange();
    this.render();
  }
}
