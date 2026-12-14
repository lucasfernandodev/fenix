import type { Group } from '@/core/types';
import type { TabsPort } from '@/integrations/chrome-tabs/port';

export interface KeyValue { get<T>(key: string): Promise<T | undefined>; set(key: string, value: unknown): Promise<void> }
export interface MenusPort { removeAll(): Promise<void>; create(o: { id: string; title: string; contexts: string[]; parentId?: string; visible?: boolean; enabled?: boolean }): void; update(id: string, o: { title?: string; visible?: boolean }): Promise<void> }
export interface GroupsApi { list(): Promise<Group[]>; get(id: string): Promise<Group>; addItems(id: string, items: Array<{ url: string; title?: string }>): Promise<{ added: number; skipped: number }>; updateItem(id: string, itemId: string, url: string, title?: string): Promise<Group> }
interface Mon { groupId: string; itemId: string }
const MON = 'fenix:group-tabs';
const ADD = 'grp-add:', UPD = 'grp-update', ROOT = 'grp-root';

/** Abas abertas a partir de um grupo ficam “monitoradas” (só na sessão do navegador) para permitir “Atualizar link no grupo”. */
export class GroupTabs {
  constructor(private d: { tabs: TabsPort; store: KeyValue; menus: MenusPort; groups: GroupsApi; notify?: (text: string) => void; /** Falso = nenhum item do Fenix no menu de contexto das páginas. */ enabled?: () => Promise<boolean> }) {}
  private async map(): Promise<Record<string, Mon>> { return (await this.d.store.get<Record<string, Mon>>(MON)) ?? {}; }

  async open(groupId: string, itemIds?: string[]): Promise<{ opened: number }> {
    const g = await this.d.groups.get(groupId); const pick = g.items.filter((i) => !itemIds || itemIds.includes(i.id)); const m = await this.map(); let n = 0;
    for (const it of pick) { const t = await this.d.tabs.create(it.url, n === 0); m[String(t.id)] = { groupId, itemId: it.id }; n++; }
    await this.d.store.set(MON, m); await this.refresh(); return { opened: n };
  }
  async forget(tabId: number): Promise<void> { const m = await this.map(); if (m[String(tabId)]) { delete m[String(tabId)]; await this.d.store.set(MON, m); } }
  async monitored(tabId: number): Promise<{ group: Group; itemId: string } | null> {
    const e = (await this.map())[String(tabId)]; if (!e) return null;
    try { const group = await this.d.groups.get(e.groupId); return group.items.some((i) => i.id === e.itemId) ? { group, itemId: e.itemId } : null; } catch { return null; }
  }

  /** Recria o menu de contexto do navegador (um item por grupo + “Atualizar link”). */
  async rebuild(): Promise<void> {
    await this.d.menus.removeAll();
    if (this.d.enabled && !(await this.d.enabled().catch(() => true))) return; // “Menu do Fenix no botão direito” desligado: nada no menu
    const groups = await this.d.groups.list();
    this.d.menus.create({ id: ROOT, title: 'Adicionar a um grupo do Fenix', contexts: ['page', 'link'], visible: groups.length > 0 });
    for (const g of groups) this.d.menus.create({ id: ADD + g.id, parentId: ROOT, title: g.name.slice(0, 60), contexts: ['page', 'link'] });
    this.d.menus.create({ id: UPD, title: 'Atualizar link no grupo', contexts: ['page'], visible: false });
  }
  /** Mostra “Atualizar link no grupo “X”” só quando a aba ativa foi aberta por um grupo. */
  async refresh(activeTabId?: number): Promise<void> {
    let id = activeTabId; if (id === undefined) id = (await this.d.tabs.query()).find((t) => t.active)?.id;
    const mon = id === undefined ? null : await this.monitored(id);
    await this.d.menus.update(UPD, mon ? { visible: true, title: `Atualizar link no grupo “${mon.group.name.slice(0, 40)}”` } : { visible: false }).catch(() => undefined);
  }
  async onClick(info: { menuItemId: string | number; pageUrl?: string; linkUrl?: string; selectionText?: string }, tab?: { id?: number; title?: string }): Promise<void> {
    const mid = String(info.menuItemId);
    if (mid.startsWith(ADD)) {
      const url = info.linkUrl || info.pageUrl; if (!url) return;
      const title = info.linkUrl ? (info.selectionText || url) : (tab?.title || url);
      const r = await this.d.groups.addItems(mid.slice(ADD.length), [{ url, title }]);
      this.d.notify?.(r.added ? 'Adicionado ao grupo.' : 'Já estava no grupo.');
    } else if (mid === UPD && tab?.id !== undefined && info.pageUrl) {
      const mon = await this.monitored(tab.id); if (!mon) return;
      await this.d.groups.updateItem(mon.group.id, mon.itemId, info.pageUrl, tab.title);
      this.d.notify?.('Link atualizado no grupo.');
    }
  }
}
