import { getDomain } from '@/core/utils/url';
import type { MenusPort } from './group-tabs';

export const PAGE_MENU = 'fenix-pg-';
const ADD = PAGE_MENU + 'add', DOMAIN = PAGE_MENU + 'domain', ITEM = PAGE_MENU + 'bm:', MORE = PAGE_MENU + 'more', MANAGE = PAGE_MENU + 'manage';
const CONTEXTS = ['page', 'selection', 'frame', 'image', 'video', 'audio', 'editable'];
export const MAX_ITEMS = 20;

export interface PageMenuDeps {
  menus: MenusPort & { remove?(id: string): Promise<void> };
  /** Favoritos que compartilham o domínio da página (mais recentes primeiro). */
  byDomain(domain: string): Promise<Array<{ id: string; title: string; url: string }>>;
  openPopup(tab: { id?: number; windowId?: number }): Promise<void>;
  openUrl(url: string): Promise<void>;
  openApp(hash?: string): Promise<void>;
  /** Falso = o Fenix não injeta nada no menu de contexto das páginas. */
  enabled?(): Promise<boolean>;
}

const clip = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/**
 * Menu do botão direito em qualquer página: adicionar aos favoritos (abre o popup com os dados da aba), lista dos favoritos
 * do mesmo domínio e atalho para a Homepage do Fenix. Os itens de domínio refletem a aba ativa (refeitos quando ela muda).
 */
export class PageMenu {
  private urls = new Map<string, string>();
  constructor(private d: PageMenuDeps) {}

  /** Chamar DEPOIS de `menus.removeAll()` (o menu dos grupos recria tudo). `pageUrl` = aba ativa. */
  async build(pageUrl?: string): Promise<void> {
    this.urls.clear();
    if (this.d.enabled && !(await this.d.enabled().catch(() => true))) return;
    const { menus } = this.d;
    menus.create({ id: ADD, title: '🔖 Adicionar aos favoritos', contexts: CONTEXTS });
    const domain = pageUrl && /^https?:/i.test(pageUrl) ? getDomain(pageUrl) : '';
    const items = domain ? await this.d.byDomain(domain).catch(() => []) : [];
    if (domain) {
      menus.create({ id: DOMAIN, title: `🌐 Favoritos de ${clip(domain, 40)} (${items.length})`, contexts: CONTEXTS });
      for (const b of items.slice(0, MAX_ITEMS)) { this.urls.set(ITEM + b.id, b.url); menus.create({ id: ITEM + b.id, parentId: DOMAIN, title: `🔗 ${clip(b.title || b.url, 56)}`, contexts: CONTEXTS }); }
      if (items.length > MAX_ITEMS) menus.create({ id: MORE, parentId: DOMAIN, title: `➕ e mais ${items.length - MAX_ITEMS} (veja no Gerenciar)`, contexts: CONTEXTS, enabled: false });
      if (!items.length) menus.create({ id: ITEM + 'none', parentId: DOMAIN, title: 'Nenhum favorito deste site ainda', contexts: CONTEXTS, enabled: false });
    }
    menus.create({ id: MANAGE, title: '⚙️ Gerenciar favoritos', contexts: CONTEXTS });
  }

  async onClick(menuItemId: string, tab?: { id?: number; windowId?: number }): Promise<boolean> {
    if (!menuItemId.startsWith(PAGE_MENU)) return false;
    if (menuItemId === ADD) await this.d.openPopup(tab ?? {});
    else if (menuItemId === MANAGE) await this.d.openApp();
    else { const u = this.urls.get(menuItemId); if (u) await this.d.openUrl(u); }
    return true;
  }
}
