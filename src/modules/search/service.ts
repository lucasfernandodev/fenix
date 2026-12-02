import type { ChangeBus } from '@/core/change-bus';
import type { Bookmark, Folder, Tag } from '@/core/types';
import { bookmarksRepo, foldersRepo, metaRepo, tagsRepo } from '@/database/repositories';
import { fold, parseQuery, type ParsedQuery } from './query';

interface Entry { b: Bookmark; title: string; url: string; domain: string; desc: string; tagNames: string; tagIds: Set<string>; folderChain: Set<string> }
export interface SearchResult { query: ParsedQuery; items: Bookmark[]; total: number; truncated: boolean }
export interface RelatedOptions { criteria: Array<'domain' | 'sharedTags'>; limit?: number }

const RECENT_KEY = 'recentSearches';
const RECENT_MAX = 20;

/**
 * Índice em memória, carregado sob demanda e descartado quando algo muda (o worker é efêmero, então o índice é só cache).
 * Observação de projeto: invalida e reconstrói NA PRÓXIMA BUSCA (não a cada mudança), o que evita o custo da ABM v1;
 * a atualização verdadeiramente incremental (por id) fica como evolução se a medição mostrar necessidade.
 */
export class SearchService {
  private index: Entry[] | null = null;
  private folders = new Map<string, Folder>();
  private tags = new Map<string, Tag>();
  private building: Promise<void> | null = null;
  constructor(bus: ChangeBus, private now: () => number = Date.now) {
    bus.subscribe((e) => { if (e.some((x) => x === 'bookmark' || x === 'folder' || x === 'tag')) this.index = null; });
  }

  private async ensure(): Promise<Entry[]> {
    if (this.index) return this.index;
    if (!this.building) {
      this.building = (async () => {
        const [bms, folders, tags] = await Promise.all([bookmarksRepo.all(), foldersRepo.all(), tagsRepo.all()]);
        this.folders = new Map(folders.map((f) => [f.id, f])); this.tags = new Map(tags.map((t) => [t.id, t]));
        const chain = (id: string): Set<string> => { const s = new Set<string>(); for (let p = this.folders.get(id); p && !s.has(p.id); p = p.parentId ? this.folders.get(p.parentId) : undefined) s.add(p.id); return s; };
        const chains = new Map<string, Set<string>>();
        this.index = bms.map((b) => {
          if (!chains.has(b.folderId)) chains.set(b.folderId, chain(b.folderId));
          return { b, title: fold(b.title), url: fold(b.url), domain: fold(b.domain), desc: fold(`${b.description ?? ''} ${b.notes ?? ''}`), tagNames: b.tags.map((id) => fold(this.tags.get(id)?.name ?? '')).join(' '), tagIds: new Set(b.tags), folderChain: chains.get(b.folderId) as Set<string> };
        });
      })().finally(() => { this.building = null; });
    }
    await this.building;
    return this.index ?? [];
  }

  async run(text: string, limit = 200): Promise<SearchResult> {
    const q = parseQuery(text);
    if (q.prefix || q.empty) return { query: q, items: [], total: 0, truncated: false };
    const idx = await this.ensure();
    const warnings = q.warnings;
    const tagIds: string[][] = q.filters.tag.map((n) => { const ids = [...this.tags.values()].filter((t) => fold(t.name) === n).map((t) => t.id); if (!ids.length) warnings.push(`A tag “${n}” não existe.`); return ids; });
    const folderIds: Array<Set<string>> = q.filters.folder.map((n) => { const ids = new Set([...this.folders.values()].filter((f) => fold(f.name) === n).map((f) => f.id)); if (!ids.size) warnings.push(`A pasta “${n}” não existe.`); return ids; });
    const since = q.filters.recentDays === null ? null : this.now() - q.filters.recentDays * 86_400_000;
    const scored: Array<{ e: Entry; score: number }> = [];
    for (const e of idx) {
      if (tagIds.some((ids) => !ids.some((id) => e.tagIds.has(id)))) continue;
      if (folderIds.some((set) => ![...set].some((id) => e.folderChain.has(id)))) continue;
      if (q.filters.domain.some((d) => e.domain !== d && !e.domain.endsWith('.' + d))) continue;
      if (since !== null && e.b.createdAt < since) continue;
      let score = 0; let ok = true;
      for (const t of q.terms) {
        let s = 0;
        if (e.title.startsWith(t) || e.title.includes(' ' + t)) s = 6; else if (e.title.includes(t)) s = 4;
        else if (e.domain.includes(t)) s = 3; else if (e.tagNames.includes(t) || e.url.includes(t)) s = 2; else if (e.desc.includes(t)) s = 1;
        if (!s) { ok = false; break; }
        score += s;
      }
      if (ok) scored.push({ e, score });
    }
    scored.sort((a, b) => b.score - a.score || (q.terms.length ? a.e.b.title.localeCompare(b.e.b.title, 'pt-BR') : b.e.b.createdAt - a.e.b.createdAt));
    const cap = Math.min(Math.max(Math.floor(limit) || 200, 1), 2000);
    return { query: q, items: scored.slice(0, cap).map((x) => x.e.b), total: scored.length, truncated: scored.length > cap };
  }

  /** Favoritos relacionados: mesmo domínio e/ou tags em comum (mais tags em comum primeiro). */
  async related(id: string, opts: RelatedOptions): Promise<Bookmark[]> {
    const idx = await this.ensure();
    const me = idx.find((e) => e.b.id === id); if (!me) return [];
    const useDomain = opts.criteria.includes('domain'), useTags = opts.criteria.includes('sharedTags');
    const out: Array<{ b: Bookmark; score: number }> = [];
    for (const e of idx) {
      if (e.b.id === me.b.id) continue;
      let shared = 0; if (useTags) for (const t of e.tagIds) if (me.tagIds.has(t)) shared++;
      const sameDomain = useDomain && e.domain === me.domain;
      if (!shared && !sameDomain) continue;
      out.push({ b: e.b, score: shared * 10 + (sameDomain ? 5 : 0) });
    }
    return out.sort((a, b) => b.score - a.score || a.b.title.localeCompare(b.b.title, 'pt-BR')).slice(0, Math.min(opts.limit ?? 20, 100)).map((x) => x.b);
  }

  // ---- pesquisas recentes (guardadas só se search.saveRecent estiver ligado — quem decide é o chamador)
  async recent(): Promise<string[]> { const v = await metaRepo.get<unknown>(RECENT_KEY); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : []; }
  async addRecent(text: string): Promise<string[]> {
    const t = String(text ?? '').trim().slice(0, 200); const cur = await this.recent();
    if (t.length < 2 || /^:[gd]\b/i.test(t)) return cur; // pesquisa externa não é guardada
    const next = [t, ...cur.filter((x) => x !== t)].slice(0, RECENT_MAX);
    await metaRepo.put(RECENT_KEY, next); return next;
  }
  async removeRecent(text: string): Promise<string[]> { const next = (await this.recent()).filter((x) => x !== text); await metaRepo.put(RECENT_KEY, next); return next; }
  async clearRecent(): Promise<void> { await metaRepo.put(RECENT_KEY, []); }
}
