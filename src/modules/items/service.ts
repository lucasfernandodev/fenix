import { AppError } from '@/core/errors';
import type { Bookmark, Folder, ItemRef } from '@/core/types';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo } from '@/database/repositories';
import type { Ctx } from '../shared-context';

export type { ItemRef };
export interface ItemMoveResult { moved: Array<ItemRef & { from: { folderId: string; position: number } }> }
export interface ItemCopyResult { created: ItemRef[] }

/**
 * Mover e copiar itens MISTOS (pastas e favoritos) — o único caminho usado por lista, miniaturas, painéis do Reorganizar,
 * "Mover para…" e desfazer. `index` é a POSIÇÃO FINAL desejada do primeiro item na pasta de destino (a interface calcula;
 * o serviço traduz para a semântica do Chrome, em que o índice conta a lista antes da remoção).
 */
export class ItemsService {
  constructor(private c: Ctx) {}

  private async dest(id: string): Promise<Folder> {
    const f = await foldersRepo.get(String(id));
    if (!f?.chromeFolderId) throw new AppError('NOT_FOUND', 'Pasta de destino não encontrada.');
    return f;
  }
  private clean(items: ItemRef[]): ItemRef[] {
    const seen = new Set<string>(); const out: ItemRef[] = [];
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || (it.kind !== 'bookmark' && it.kind !== 'folder') || typeof it.id !== 'string') continue;
      const k = `${it.kind}:${it.id}`; if (!seen.has(k)) { seen.add(k); out.push({ kind: it.kind, id: it.id }); }
    }
    if (!out.length) throw new AppError('INVALID', 'Nenhum item para processar.');
    if (out.length > 5000) throw new AppError('INVALID', 'Itens demais de uma só vez (máximo 5000).');
    return out;
  }
  private ancestors(f: Folder, byId: Map<string, Folder>): Set<string> {
    const s = new Set<string>();
    for (let p: Folder | undefined = f; p && !s.has(p.id); p = p.parentId ? byId.get(p.parentId) : undefined) s.add(p.id);
    return s;
  }

  move(itemsIn: ItemRef[], destFolderId: string, index?: number): Promise<ItemMoveResult> {
    return this.c.engine.exclusive('items.move', async () => {
      const items = this.clean(itemsIn);
      const dest = await this.dest(destFolderId);
      const folders = await foldersRepo.all(); const byId = new Map(folders.map((f) => [f.id, f]));
      const destChain = this.ancestors(dest, byId);
      const res: ItemMoveResult = { moved: [] };
      const slot0 = typeof index === 'number' && index >= 0 ? Math.floor(index) : undefined;
      let k = 0;
      for (const it of items) {
        const rec = it.kind === 'bookmark' ? await bookmarksRepo.get(it.id) : byId.get(it.id);
        const chromeId = rec && (it.kind === 'bookmark' ? (rec as Bookmark).chromeBookmarkId : (rec as Folder).chromeFolderId);
        if (!rec || !chromeId) continue;
        const parentId = it.kind === 'bookmark' ? (rec as Bookmark).folderId : (rec as Folder).parentId;
        if (it.kind === 'folder') {
          if ((rec as Folder).parentId === null) throw new AppError('INVALID', 'Pastas de topo do Chrome não podem ser movidas.');
          if (destChain.has(rec.id)) throw new AppError('INVALID', 'Uma pasta não pode ser movida para dentro dela mesma.');
        }
        if (parentId === dest.id && slot0 === undefined) continue; // soltar na própria pasta não faz nada
        res.moved.push({ ...it, from: { folderId: parentId as string, position: (rec as Bookmark | Folder).position } });
        let at: number | undefined;
        if (slot0 !== undefined) {
          const t = slot0 + k++;
          let ci = -1;
          if (parentId === dest.id) ci = (await this.c.chrome.children(dest.chromeFolderId as string)).findIndex((n) => n.id === chromeId);
          at = ci >= 0 && t > ci ? t + 1 : t; // semântica do Chrome: o índice conta a lista antes da remoção
        }
        await this.c.chrome.move(chromeId, { parentId: dest.chromeFolderId as string, ...(at !== undefined ? { index: at } : {}) });
        this.c.engine.guard.expect('moved', chromeId);
      }
      await this.c.engine.reconcileNow();
      return res;
    });
  }

  /**
   * Desfazer de `move`: devolve cada item à pasta e à posição ORIGINAIS, inclusive a ordem entre irmãos.
   * Os itens ainda não devolvidos são tratados como "flutuantes" (ignorados na contagem de posições), por isso a ordem
   * de devolução importa: crescente pela posição original dentro de cada pasta.
   */
  restore(moved: Array<ItemRef & { from: { folderId: string; position: number } }>): Promise<{ restored: number }> {
    return this.c.engine.exclusive('items.restore', async () => {
      const list = (Array.isArray(moved) ? moved : []).filter((m) => m && (m.kind === 'bookmark' || m.kind === 'folder') && typeof m.id === 'string' && m.from && typeof m.from.folderId === 'string' && Number.isFinite(m.from.position));
      if (!list.length) throw new AppError('INVALID', 'Nada para desfazer.');
      const folders = await foldersRepo.all(); const byId = new Map(folders.map((f) => [f.id, f]));
      const chromeOf = async (m: ItemRef) => m.kind === 'bookmark' ? (await bookmarksRepo.get(m.id))?.chromeBookmarkId : byId.get(m.id)?.chromeFolderId;
      const floating = new Set<string>();
      for (const m of list) { const id = await chromeOf(m); if (id) floating.add(id); }
      let restored = 0;
      for (const m of [...list].sort((a, b) => a.from.position - b.from.position)) {
        const id = await chromeOf(m); const dest = byId.get(m.from.folderId);
        if (!id || !dest?.chromeFolderId) { if (id) floating.delete(id); continue; }
        const real = await this.c.chrome.children(dest.chromeFolderId);
        const stable = real.filter((n) => n.id === id ? false : !floating.has(n.id));
        const before = stable[Math.max(0, Math.floor(m.from.position))];
        const j = before ? real.findIndex((n) => n.id === before.id) : real.length;
        floating.delete(id);
        await this.c.chrome.move(id, { parentId: dest.chromeFolderId, index: j });
        this.c.engine.guard.expect('moved', id);
        restored++;
      }
      await this.c.engine.reconcileNow();
      return { restored };
    });
  }

  copy(itemsIn: ItemRef[], destFolderId: string, index?: number): Promise<ItemCopyResult> {
    return this.c.engine.exclusive('items.copy', async () => {
      const items = this.clean(itemsIn);
      const dest = await this.dest(destFolderId);
      const folders = await foldersRepo.all(); const byId = new Map(folders.map((f) => [f.id, f]));
      const destChain = this.ancestors(dest, byId);
      const kids = new Map<string, Folder[]>();
      for (const f of folders) if (f.parentId) (kids.get(f.parentId) ?? kids.set(f.parentId, []).get(f.parentId)!).push(f);
      const meta: Array<{ chromeId: string; src: Bookmark | Folder; kind: 'bookmark' | 'folder'; top: boolean }> = [];
      const siblings = new Set((await this.c.chrome.children(dest.chromeFolderId as string)).map((n) => n.title));
      const numbered = (title: string, sameFolder: boolean) => {
        if (!sameFolder) return title;
        let n = 2; while (siblings.has(`${title} (${n})`)) n++;
        siblings.add(`${title} (${n})`); return `${title} (${n})`;
      };
      const slot0 = typeof index === 'number' && index >= 0 ? Math.floor(index) : undefined;
      let k = 0;
      const copyFolder = async (src: Folder, parentChrome: string, top: boolean, at?: number) => {
        const n = await this.c.chrome.create({ parentId: parentChrome, title: top ? numbered(src.name, src.parentId === dest.id) : src.name, ...(at !== undefined ? { index: at } : {}) });
        this.c.engine.guard.expect('created', n.id); meta.push({ chromeId: n.id, src, kind: 'folder', top });
        const children = [...(kids.get(src.id) ?? [])];
        const bms = await bookmarksRepo.byIndex('folderId', src.id);
        for (const x of [...children.map((f) => ({ pos: f.position, f })), ...bms.map((b) => ({ pos: b.position, b }))].sort((a, b) => a.pos - b.pos)) {
          if ('f' in x) await copyFolder(x.f, n.id, false);
          else { const c = await this.c.chrome.create({ parentId: n.id, title: x.b.title, url: x.b.url }); this.c.engine.guard.expect('created', c.id); meta.push({ chromeId: c.id, src: x.b, kind: 'bookmark', top: false }); }
        }
      };
      for (const it of items) {
        const at = slot0 !== undefined ? slot0 + k++ : undefined;
        if (it.kind === 'bookmark') {
          const b = await bookmarksRepo.get(it.id); if (!b) continue;
          const n = await this.c.chrome.create({ parentId: dest.chromeFolderId as string, title: numbered(b.title, b.folderId === dest.id), url: b.url, ...(at !== undefined ? { index: at } : {}) });
          this.c.engine.guard.expect('created', n.id); meta.push({ chromeId: n.id, src: b, kind: 'bookmark', top: true });
        } else {
          const f = byId.get(it.id); if (!f) continue;
          if (destChain.has(f.id)) throw new AppError('INVALID', 'Uma pasta não pode ser copiada para dentro dela mesma.');
          await copyFolder(f, dest.chromeFolderId as string, true, at);
        }
      }
      await this.c.engine.reconcileNow();
      const created: ItemRef[] = [];
      const now = this.c.now();
      await withTx(['bookmarks', 'folders'], 'readwrite', async (tx) => {
        for (const m of meta) {
          if (m.kind === 'bookmark') {
            const [rec] = await bookmarksRepo.byIndex('chromeBookmarkId', m.chromeId, tx); if (!rec) continue;
            const s = m.src as Bookmark;
            await bookmarksRepo.put(tx, { ...rec, tags: [...s.tags], description: s.description, notes: s.notes, excluded: s.excluded, metadata: { ...s.metadata }, updatedAt: now });
            if (m.top) created.push({ kind: 'bookmark', id: rec.id });
          } else {
            const [rec] = await foldersRepo.byIndex('chromeFolderId', m.chromeId, tx); if (!rec) continue;
            const s = m.src as Folder;
            await foldersRepo.put(tx, { ...rec, excluded: s.excluded, metadata: { ...s.metadata }, updatedAt: now });
            if (m.top) created.push({ kind: 'folder', id: rec.id });
          }
        }
      });
      this.c.bus.emit('bookmark', 'folder', 'tag');
      return { created };
    });
  }
}
