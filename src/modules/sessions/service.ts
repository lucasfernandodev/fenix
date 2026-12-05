import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import { metaRepo } from '@/database/repositories';
import { DEFAULT_NORMALIZE, getDomain, normalizeUrl } from '@/core/utils/url';
import type { TabInfo, TabsPort } from '@/integrations/chrome-tabs/port';
import type { Ctx } from '../shared-context';

export interface SavedTab { url: string; title: string; pinned: boolean; window: number }
export interface Session { id: string; at: number; tabs: SavedTab[]; manual?: boolean }
interface State { current: { at: number; tabs: SavedTab[] } | null; sessions: Session[]; dismissed?: string }
export interface SessionFlag { get(): Promise<boolean>; set(): Promise<void> }
const KEY = 'sessions';
const DAY = 86_400_000;
const nu = (u: string): string => normalizeUrl(u, DEFAULT_NORMALIZE);

/** Sessões: só endereços e títulos; nada de janelas anônimas; exige `tabs`. */
export class SessionService {
  private rotated: Promise<void> | null = null;
  constructor(private c: Ctx, private tabs: TabsPort, private flag: SessionFlag) {}

  private async state(): Promise<State> { return (await metaRepo.get<State>(KEY)) ?? { current: null, sessions: [] }; }
  private save(s: State): Promise<void> { return metaRepo.put(KEY, s).then(() => this.c.bus.emit('meta')); }
  async enabled(): Promise<boolean> { return (await this.c.settings()).sessions.enabled && (await this.tabs.hasTabsPermission()); }

  /** Na primeira vez de cada abertura do navegador, o último retrato vira uma sessão salva. */
  private ensureRotated(): Promise<void> {
    return (this.rotated ??= (async () => {
      if (await this.flag.get()) return;
      await this.flag.set();
      const s = await this.state();
      if (s.current?.tabs.length) { s.sessions.unshift({ id: newId(), at: s.current.at, tabs: s.current.tabs }); }
      s.current = null; s.sessions = await this.prune(s.sessions); await this.save(s);
    })());
  }
  private async prune(list: Session[]): Promise<Session[]> {
    const st = (await this.c.settings()).sessions; const min = this.c.now() - st.retentionDays * DAY;
    return list.filter((x) => x.at >= min).sort((a, b) => b.at - a.at).slice(0, st.keep);
  }
  private async capture(): Promise<SavedTab[]> {
    const ex = (await this.c.settings()).sessions.excludedDomains; const wins = new Map<number, number>();
    return (await this.tabs.query()).filter((t: TabInfo) => !t.incognito && !!t.url && /^https?:/i.test(t.url) && !ex.some((d) => { const h = getDomain(t.url as string); return h === d || h.endsWith('.' + d); }))
      .sort((a, b) => a.windowId - b.windowId || a.index - b.index)
      .map((t) => { if (!wins.has(t.windowId)) wins.set(t.windowId, wins.size); return { url: t.url as string, title: (t.title || (t.url as string)).slice(0, 200), pinned: t.pinned, window: wins.get(t.windowId) as number }; });
  }

  /** Retrato das abas abertas agora. Nunca sobrescreve um retrato bom por um vazio. */
  async snapshot(): Promise<void> {
    if (!(await this.enabled())) return; await this.ensureRotated();
    const tabs = await this.capture(); if (!tabs.length) return;
    const s = await this.state();
    if (s.current && s.current.tabs.length === tabs.length && s.current.tabs.every((t, i) => t.url === tabs[i].url)) return;
    s.current = { at: this.c.now(), tabs }; await this.save(s);
  }
  async saveNow(): Promise<Session> {
    if (!(await this.enabled())) throw new AppError('PERMISSION', 'Ative as sessões (e a permissão de abas) em Configurações.');
    await this.ensureRotated(); const tabs = await this.capture();
    if (!tabs.length) throw new AppError('INVALID', 'Não há abas http(s) abertas para guardar.');
    const s = await this.state(); const row: Session = { id: newId(), at: this.c.now(), tabs, manual: true };
    s.sessions = await this.prune([row, ...s.sessions]); await this.save(s); return row;
  }
  async list(): Promise<Array<Pick<Session, 'id' | 'at' | 'manual'> & { count: number }>> {
    await this.ensureRotated(); return (await this.state()).sessions.map((x) => ({ id: x.id, at: x.at, manual: x.manual, count: x.tabs.length }));
  }
  private async openSet(): Promise<Set<string>> { return new Set((await this.tabs.query()).filter((t) => t.url).map((t) => nu(t.url as string))); }
  async get(id: string): Promise<Omit<Session, 'tabs'> & { tabs: Array<SavedTab & { open: boolean }> }> {
    const s = (await this.state()).sessions.find((x) => x.id === id); if (!s) throw new AppError('NOT_FOUND', 'Sessão não encontrada.');
    const open = await this.openSet(); return { ...s, tabs: s.tabs.map((t) => ({ ...t, open: open.has(nu(t.url)) })) };
  }
  async remove(id: string): Promise<void> { const s = await this.state(); s.sessions = s.sessions.filter((x) => x.id !== id); await this.save(s); }

  /** A homepage oferece restaurar as abas que faltam da sessão mais recente (automática). */
  async offer(): Promise<{ id: string; at: number; total: number; missing: number } | null> {
    if (!(await this.enabled())) return null; await this.ensureRotated();
    const s = await this.state(); const last = s.sessions.find((x) => !x.manual); if (!last || s.dismissed === last.id) return null;
    const open = await this.openSet(); const missing = last.tabs.filter((t) => !open.has(nu(t.url))).length;
    return missing ? { id: last.id, at: last.at, total: last.tabs.length, missing } : null;
  }
  async dismiss(id: string): Promise<void> { const s = await this.state(); s.dismissed = id; await this.save(s); }

  /** Abre as abas escolhidas. `lazy`: as abas ficam descarregadas até o primeiro clique. */
  async open(id: string, o: { indexes?: number[]; skipOpen?: boolean; lazy?: boolean }): Promise<{ opened: number; skipped: number }> {
    const s = (await this.state()).sessions.find((x) => x.id === id); if (!s) throw new AppError('NOT_FOUND', 'Sessão não encontrada.');
    const open = await this.openSet(); const pick = o.indexes ? o.indexes.filter((i) => Number.isInteger(i) && s.tabs[i]).map((i) => s.tabs[i]) : s.tabs;
    let opened = 0, skipped = 0; const seen = new Set<string>();
    for (const t of pick) {
      const k = nu(t.url);
      if ((o.skipOpen !== false && open.has(k)) || seen.has(k)) { skipped++; continue; }
      seen.add(k); const tab = await this.tabs.create(t.url, false); opened++;
      if (o.lazy) await this.tabs.discard(tab.id);
    }
    return { opened, skipped };
  }
}
