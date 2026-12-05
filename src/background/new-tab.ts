import type { TabInfo, TabsPort } from '@/integrations/chrome-tabs/port';

export const PING = 'ping';
/** Aba única: ao abrir uma nova aba do Fenix, foca uma aba do Fenix vazia que já exista na janela e fecha a nova. */
export class NewTabReuser {
  private created = new Map<number, number>();
  private done = new Set<number>();
  constructor(private d: { tabs: TabsPort; enabled: () => Promise<boolean>; now?: () => number; pingMs?: number; maxAgeMs?: number }) {}
  private now = (): number => (this.d.now ?? Date.now)();

  /** Com a permissão `tabs` dá para decidir já aqui (menos piscar); sem ela, espera a página avisar (`claim`). */
  async onCreated(tab: TabInfo): Promise<boolean> {
    if (tab.id < 0) return false;
    this.created.set(tab.id, this.now());
    for (const [id, at] of this.created) if (this.now() - at > 60_000) { this.created.delete(id); this.done.delete(id); }
    const u = tab.pendingUrl ?? tab.url ?? '';
    if (!/^chrome:\/\/newtab\/?$/.test(u) || !(await this.d.tabs.hasTabsPermission())) return false;
    return this.decide(tab);
  }
  /** A página recém-aberta avisa que está na tela inicial. */
  async claim(tabId: number): Promise<boolean> {
    const at = this.created.get(tabId); if (at === undefined || this.now() - at > (this.d.maxAgeMs ?? 10_000)) return false; // recarga/restauração não contam
    const tab = await this.d.tabs.get(tabId); if (!tab || !tab.active) return false;
    return this.decide(tab);
  }
  private async decide(tab: TabInfo): Promise<boolean> {
    if (this.done.has(tab.id) || !(await this.d.enabled())) return false;
    this.done.add(tab.id);
    const others = (await this.d.tabs.query({ windowId: tab.windowId })).filter((t) => t.id !== tab.id).sort((a, b) => a.id - b.id); // mais antigas primeiro
    for (const o of others) {
      const r = (await this.d.tabs.ping(o.id, { __fenix: PING }, this.d.pingMs ?? 300)) as { empty?: boolean } | undefined;
      if (r?.empty) { await this.d.tabs.activate(o.id); await this.d.tabs.remove(tab.id); return true; } // foco ANTES de fechar a nova
    }
    return false;
  }
}
