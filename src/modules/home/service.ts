import type { Bookmark, Folder } from '@/core/types';
import { bookmarksRepo, foldersRepo, metaRepo } from '@/database/repositories';
import { AppError } from '@/core/errors';
import { joinPath, pathOf } from '@/core/paths';
import type { TopSitesApi } from '@/integrations/chrome-topsites/adapter';
import type { Settings } from '../settings/registry';

export interface CarouselConfig { folderPath: string; hidden: boolean; layout: 'comfortable' | 'compact' | 'tile'; itemsVisible: number; thumbs: boolean; sort: 'default' | 'recent' | 'oldest' | 'alpha' | 'priority' }
export interface CarouselView {
  index: number; config: CarouselConfig;
  /** `null` = a pasta do caminho não existe mais (a interface oferece "Alterar pasta"). */
  folder: { id: string; name: string; path: string[] } | null;
  items: Array<{ kind: 'bookmark'; bookmark: Bookmark } | { kind: 'folder'; folder: Folder; total: number }>;
  total: number;
}
const BG_KEY = 'homepageBackground';
export const BG_MAX_CHARS = 6_000_000; // ~4,5 MB de imagem em data URL

export class HomeService {
  constructor(private top: TopSitesApi) {}

  /** Resolve cada carrossel configurado: pasta por caminho, itens ordenados e (opcionalmente) limitados. */
  async carousels(st: Settings): Promise<CarouselView[]> {
    const [folders, bms] = await Promise.all([foldersRepo.all(), bookmarksRepo.all()]);
    const byId = new Map(folders.map((f) => [f.id, f]));
    const byPath = new Map<string, Folder>(); for (const f of folders) byPath.set(joinPath(pathOf(f, byId)), f);
    const kids = new Map<string, Folder[]>(); for (const f of folders) if (f.parentId) (kids.get(f.parentId) ?? kids.set(f.parentId, []).get(f.parentId)!).push(f);
    const inFolder = new Map<string, Bookmark[]>(); for (const b of bms) (inFolder.get(b.folderId) ?? inFolder.set(b.folderId, []).get(b.folderId)!).push(b);
    const total = (id: string): number => (inFolder.get(id)?.length ?? 0) + (kids.get(id) ?? []).reduce((n, c) => n + total(c.id), 0);
    const prio = st.priorities.domains;
    const rank = (b: Bookmark) => ({ high: 2, medium: 1 } as Record<string, number>)[prio[b.domain] ?? ''] ?? 0;
    return (st.carousels.items as CarouselConfig[]).map((config, index): CarouselView => {
      const f = byPath.get(config.folderPath);
      if (!f) return { index, config, folder: null, items: [], total: 0 };
      const own = [...(inFolder.get(f.id) ?? [])];
      const sort = config.sort;
      if (sort === 'recent') own.sort((a, b) => b.createdAt - a.createdAt);
      else if (sort === 'oldest') own.sort((a, b) => a.createdAt - b.createdAt);
      else if (sort === 'alpha') own.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
      else if (sort === 'priority') own.sort((a, b) => rank(b) - rank(a) || b.createdAt - a.createdAt);
      else own.sort((a, b) => a.position - b.position);
      const subs = [...(kids.get(f.id) ?? [])].sort((a, b) => (sort === 'alpha' ? a.name.localeCompare(b.name, 'pt-BR') : a.position - b.position));
      const items: CarouselView['items'] = [...subs.map((s) => ({ kind: 'folder' as const, folder: s, total: total(s.id) })), ...own.map((b) => ({ kind: 'bookmark' as const, bookmark: b }))];
      return { index, config, folder: { id: f.id, name: f.name, path: pathOf(f, byId) }, items, total: items.length };
    });
  }

  /** Mais visitados: sem permissão ou desligado, devolve o estado para a interface decidir. Os ocultos ficam em `homepage.hiddenTopSites`. */
  async topSites(st: Settings): Promise<{ enabled: boolean; granted: boolean; items: Array<{ title: string; url: string }>; hiddenCount: number }> {
    if (!st.homepage.topSites) return { enabled: false, granted: false, items: [], hiddenCount: 0 };
    if (!(await this.top.has())) return { enabled: true, granted: false, items: [], hiddenCount: 0 };
    const hidden = new Set(st.homepage.hiddenTopSites);
    const all = await this.top.get();
    const shown = all.filter((s) => !hidden.has(s.url));
    return { enabled: true, granted: true, items: shown.slice(0, 16), hiddenCount: all.length - shown.length };
  }

  // ---- imagem de fundo (local ao dispositivo: fica em `meta`, nunca entra em backup/exportação)
  async background(): Promise<string | null> { const v = await metaRepo.get<unknown>(BG_KEY); return typeof v === 'string' && v.startsWith('data:image/') ? v : null; }
  async setBackground(dataUrl: string): Promise<void> {
    if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) throw new AppError('INVALID', 'Imagem inválida (use PNG, JPEG ou WebP).');
    if (dataUrl.length > BG_MAX_CHARS) throw new AppError('INVALID', 'Imagem grande demais (máximo ~4 MB).');
    await metaRepo.put(BG_KEY, dataUrl);
  }
  async clearBackground(): Promise<void> { await metaRepo.put(BG_KEY, null); }
}
