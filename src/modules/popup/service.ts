import { AppError } from '@/core/errors';
import type { Bookmark, Tag } from '@/core/types';
import { DEFAULT_NORMALIZE, getDomain, normalizeUrl } from '@/core/utils/url';
import { bookmarksRepo, foldersRepo, tagsRepo } from '@/database/repositories';
import type { BookmarkService } from '../bookmarks/service';
import { similarity } from '../checks/duplicates';

export interface PageInfo { url: string; title: string; description?: string; notes?: string; tags?: string[] }
export interface Suggestions { tags: Tag[]; exact: Bookmark | null; /** favoritos que compartilham o domínio da página (inclui o exato) */ domainCount: number; similar: Array<{ bookmark: Bookmark; percent: number; path: string }> }

/** Popup: sugestões por domínio e "Mesclar favorito". Nunca substitui nada sozinho. */
export class PopupService {
  constructor(private bookmarks: BookmarkService) {}

  async suggest(url: string): Promise<Suggestions> {
    const domain = getDomain(url); if (!domain) return { tags: [], exact: null, domainCount: 0, similar: [] };
    const [all, tags, folders] = await Promise.all([bookmarksRepo.all(), tagsRepo.all(), foldersRepo.all()]);
    const same = all.filter((b) => b.domain === domain);
    const nu = normalizeUrl(url, DEFAULT_NORMALIZE);
    const exact = same.find((b) => normalizeUrl(b.url, DEFAULT_NORMALIZE) === nu) ?? null;
    const counts = new Map<string, number>(); for (const b of same) for (const t of b.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    const byId = new Map(tags.map((t) => [t.id, t]));
    const sugTags = [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)).filter((t): t is Tag => !!t && !t.system).slice(0, 8);
    const fm = new Map(folders.map((f) => [f.id, f]));
    const pathOf = (id: string): string => { const p: string[] = []; for (let f = fm.get(id), n = 0; f && n < 30; f = f.parentId ? fm.get(f.parentId) : undefined, n++) p.unshift(f.name); return p.join(' / '); };
    const similar = same.map((b) => ({ bookmark: b, percent: similarity(nu, normalizeUrl(b.url, DEFAULT_NORMALIZE)), path: pathOf(b.folderId) })).sort((a, b) => b.percent - a.percent).slice(0, 8);
    return { tags: sugTags, exact, domainCount: same.length, similar };
  }

  /** Favoritos de um domínio (menu do botão direito): mais recentes primeiro. */
  async domainBookmarks(domain: string): Promise<Array<{ id: string; title: string; url: string }>> {
    const d = domain.trim().toLowerCase().replace(/^www\./, ''); if (!d) return [];
    return (await bookmarksRepo.all()).filter((b) => b.domain === d).sort((a, b) => b.createdAt - a.createdAt).map((b) => ({ id: b.id, title: b.title, url: b.url }));
  }

  /**
   * "Mesclar favorito": o favorito escolhido PASSA A SER a página atual — título, URL e descrição são os da página;
   * tags e anotações somam; a pasta é mantida; nada novo é criado.
   */
  async merge(targetId: string, page: PageInfo): Promise<Bookmark> {
    const cur = await this.bookmarks.get(String(targetId));
    if (!page?.url) throw new AppError('INVALID', 'Página inválida.');
    const tags = [...new Set([...cur.tags, ...(page.tags ?? [])])];
    const notes = [cur.notes, page.notes].filter((x): x is string => !!x && x.trim() !== '').filter((x, i, a) => a.indexOf(x) === i).join('\n\n') || undefined;
    return this.bookmarks.update(cur.id, { title: page.title || cur.title, url: page.url, description: page.description?.trim() ? page.description : cur.description, notes: notes ?? '', tags });
  }
}
