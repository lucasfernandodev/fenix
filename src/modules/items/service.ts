import { AppError } from '@/core/errors';
import type { Bookmark, Folder, ItemRef } from '@/core/types';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo } from '@/database/repositories';
import type { Ctx } from '../shared-context';

export type { ItemRef };
/** O que fazer com os itens que já têm um igual na pasta de destino: não processar, manter os dois ou substituir (o antigo vai para a lixeira). */
export type ConflictChoice = 'skip' | 'both' | 'replace';
export interface ItemConflict {
  item: ItemRef; name: string; url?: string;
  /** repetido entre os próprios itens escolhidos (não existe ainda no destino) */
  withinBatch: boolean;
  /** o que já está no destino (null quando `withinBatch`) */
  existing: { kind: 'bookmark' | 'folder'; name: string } | null;
  /** substituir é possível (não dá para substituir uma pasta que contém o item que está sendo movido/copiado) */
  canReplace: boolean;
  /** copiar para a própria pasta de origem: o "existente" é o próprio item (a cópia ganha “(2)”); não dá para substituir */
  sameFolder?: boolean;
}
export interface ItemMoveResult { moved: Array<ItemRef & { from: { folderId: string; position: number } }>; /** entradas da lixeira dos itens substituídos */ trashed: string[]; skipped: number }
export interface ItemCopyResult { created: ItemRef[]; trashed: string[]; skipped: number }

interface Existing { chromeId: string; kind: 'bookmark' | 'folder'; title: string }
interface Planned { idx: number; it: ItemRef; key: string | null; name: string; url?: string; conflict?: { withinBatch: boolean; earlier?: number; existing?: Existing; canReplace: boolean; sameFolder?: boolean }; dropped?: boolean }
const folderKey = (name: string) => `f:${name}`;
const bookmarkKey = (title: string, url: string) => `b:${url}\n${title}`;

/**
 * Mover e copiar itens MISTOS (pastas e favoritos) — o único caminho usado por lista, miniaturas, painéis do Reorganizar,
 * "Mover para…" e desfazer. `index` é a POSIÇÃO FINAL desejada do primeiro item na pasta de destino (a interface calcula;
 * o serviço traduz para a semântica do Chrome, em que o índice conta a lista antes da remoção).
 */
export class ItemsService {
  constructor(private c: Ctx, private del: { folders: { deleteNow(id: string, forceTrash?: boolean): Promise<{ entryId: string | null }> }; bookmarks: { deleteNow(ids: string[], forceTrash?: boolean): Promise<{ entryIds: string[] }> } }) {}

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

  /**
   * Conflito = já existe no destino: pasta com o MESMO NOME; favorito com a MESMA URL e o MESMO TÍTULO
   * (mesma URL com títulos diferentes não é conflito). Itens que já estão no destino (soltar na própria pasta; copiar para
   * a mesma pasta, que numera a cópia) não entram. Repetidos entre os próprios itens também contam (`withinBatch`).
   */
  private async plan(items: ItemRef[], dest: Folder, byId: Map<string, Folder>, op: 'move' | 'copy' = 'move'): Promise<Planned[]> {
    const kids = await this.c.chrome.children(dest.chromeFolderId as string);
    const existing = new Map<string, Existing>();
    for (const n of kids) { const k = n.url ? bookmarkKey(n.title, n.url) : folderKey(n.title); if (!existing.has(k)) existing.set(k, { chromeId: n.id, kind: n.url ? 'bookmark' : 'folder', title: n.title }); }
    const folderByChrome = new Map<string, Folder>(); for (const f of byId.values()) if (f.chromeFolderId) folderByChrome.set(f.chromeFolderId, f);
    const batch = new Map<string, number>();
    const out: Planned[] = [];
    for (const [idx, it] of items.entries()) {
      const rec = it.kind === 'bookmark' ? await bookmarksRepo.get(it.id) : byId.get(it.id);
      if (!rec) { out.push({ idx, it, key: null, name: '' }); continue; }
      const isB = it.kind === 'bookmark'; const b = rec as Bookmark; const f = rec as Folder;
      const parentId = isB ? b.folderId : f.parentId;
      const name = isB ? b.title : f.name;
      const here = parentId === dest.id;
      const key = here ? null : isB ? bookmarkKey(b.title, b.url) : folderKey(f.name);
      const p: Planned = { idx, it, key, name, url: isB ? b.url : undefined };
      if (here && op === 'copy') p.conflict = { withinBatch: false, canReplace: false, sameFolder: true }; // copiar para a mesma pasta: pergunta também (não dá para substituir)
      if (key) {
        const ex = existing.get(key); const earlier = batch.get(key);
        if (earlier !== undefined) p.conflict = { withinBatch: true, earlier, canReplace: true };
        else if (ex) {
          let canReplace = true;
          if (!isB && ex.kind === 'folder') { const exRec = folderByChrome.get(ex.chromeId); if (exRec && this.ancestors(f, byId).has(exRec.id)) canReplace = false; }
          p.conflict = { withinBatch: false, existing: ex, canReplace };
        }
        batch.set(key, idx);
      }
      out.push(p);
    }
    return out;
  }

  /**
   * Revalida itens guardados antes de colar (a área de transferência do Fenix pode ter ficado velha): descarta o que não existe mais
   * (`gone`) e o que não pode ir para lá (`blocked`: pasta para dentro de si mesma/de uma descendente, pastas de topo do Chrome).
   */
  async precheck(itemsIn: ItemRef[], destFolderId: string): Promise<{ ok: ItemRef[]; gone: number; blocked: number }> {
    const dest = await this.dest(destFolderId);
    const byId = new Map((await foldersRepo.all()).map((f) => [f.id, f]));
    const chain = this.ancestors(dest, byId);
    const seen = new Set<string>(); const ok: ItemRef[] = []; let gone = 0; let blocked = 0;
    for (const it of Array.isArray(itemsIn) ? itemsIn.slice(0, 5000) : []) {
      if (!it || (it.kind !== 'bookmark' && it.kind !== 'folder') || typeof it.id !== 'string') continue;
      const k = `${it.kind}:${it.id}`; if (seen.has(k)) continue; seen.add(k);
      const rec = it.kind === 'bookmark' ? await bookmarksRepo.get(it.id) : byId.get(it.id);
      if (!rec) { gone++; continue; }
      if (it.kind === 'folder' && ((rec as Folder).parentId === null || chain.has(it.id))) { blocked++; continue; }
      ok.push({ kind: it.kind, id: it.id });
    }
    return { ok, gone, blocked };
  }

  /** Conflitos que apareceriam ao mover/copiar `itemsIn` para `destFolderId` (sem alterar nada). */
  async conflicts(itemsIn: ItemRef[], destFolderId: string, op: 'move' | 'copy' = 'move'): Promise<ItemConflict[]> {
    const items = this.clean(itemsIn); const dest = await this.dest(destFolderId);
    const byId = new Map((await foldersRepo.all()).map((f) => [f.id, f]));
    return (await this.plan(items, dest, byId, op)).filter((p) => p.conflict).map((p) => ({
      item: p.it, name: p.name, url: p.url, withinBatch: p.conflict!.withinBatch, canReplace: p.conflict!.canReplace, ...(p.conflict!.sameFolder ? { sameFolder: true } : {}),
      existing: p.conflict!.existing ? { kind: p.conflict!.existing.kind, name: p.conflict!.existing.title } : null,
    }));
  }

  /** Aplica a escolha ao plano: marca o que não será processado e, em "substituir", repassa o item antigo ao ÚLTIMO repetido. */
  private resolve(planned: Planned[], choice: ConflictChoice): number {
    let skipped = 0;
    for (const p of planned) {
      if (!p.conflict) continue;
      if (choice === 'skip') { p.dropped = true; skipped++; continue; }
      if (choice === 'replace') {
        if (!p.conflict.canReplace) throw new AppError('INVALID', 'Não dá para substituir uma pasta que contém o próprio item.');
        if (p.conflict.withinBatch && p.conflict.earlier !== undefined) {
          const e = planned[p.conflict.earlier]; e.dropped = true; skipped++; // entre os selecionados, só o último fica
          if (e.conflict?.existing) p.conflict.existing = e.conflict.existing;
        }
      }
    }
    return skipped;
  }

  /** Manda o item antigo (pasta com tudo dentro, ou favorito) para a lixeira — mesmo com a lixeira desligada, para nunca perder dados. */
  private async trashExisting(ex: Existing, byId: Map<string, Folder>): Promise<string | null> {
    if (ex.kind === 'folder') {
      const rec = [...byId.values()].find((f) => f.chromeFolderId === ex.chromeId);
      if (!rec) throw new AppError('INVALID', 'A pasta que seria substituída ainda não foi sincronizada. Tente de novo em instantes.');
      return (await this.del.folders.deleteNow(rec.id, true)).entryId;
    }
    const [rec] = await bookmarksRepo.byIndex('chromeBookmarkId', ex.chromeId);
    if (!rec) throw new AppError('INVALID', 'O favorito que seria substituído ainda não foi sincronizado. Tente de novo em instantes.');
    return (await this.del.bookmarks.deleteNow([rec.id], true)).entryIds[0] ?? null;
  }

  move(itemsIn: ItemRef[], destFolderId: string, index?: number, choice: ConflictChoice = 'both'): Promise<ItemMoveResult> {
    return this.c.engine.exclusive('items.move', async () => {
      const items = this.clean(itemsIn);
      const dest = await this.dest(destFolderId);
      const folders = await foldersRepo.all(); const byId = new Map(folders.map((f) => [f.id, f]));
      const destChain = this.ancestors(dest, byId);
      const res: ItemMoveResult = { moved: [], trashed: [], skipped: 0 };
      const planned = await this.plan(items, dest, byId); res.skipped = this.resolve(planned, choice);
      const slot0 = typeof index === 'number' && index >= 0 ? Math.floor(index) : undefined;
      let k = 0;
      for (const p of planned) {
        if (p.dropped) continue;
        const it = p.it;
        const rec = it.kind === 'bookmark' ? await bookmarksRepo.get(it.id) : byId.get(it.id);
        const chromeId = rec && (it.kind === 'bookmark' ? (rec as Bookmark).chromeBookmarkId : (rec as Folder).chromeFolderId);
        if (!rec || !chromeId) continue;
        const parentId = it.kind === 'bookmark' ? (rec as Bookmark).folderId : (rec as Folder).parentId;
        if (it.kind === 'folder') {
          if ((rec as Folder).parentId === null) throw new AppError('INVALID', 'Pastas de topo do Chrome não podem ser movidas.');
          if (destChain.has(rec.id)) throw new AppError('INVALID', 'Uma pasta não pode ser movida para dentro dela mesma.');
        }
        if (parentId === dest.id && slot0 === undefined) continue; // soltar na própria pasta não faz nada
        const old = choice === 'replace' ? p.conflict?.existing : undefined;
        res.moved.push({ ...it, from: { folderId: parentId as string, position: (rec as Bookmark | Folder).position } });
        let at: number | undefined;
        if (old) {
          at = (await this.c.chrome.children(dest.chromeFolderId as string)).findIndex((n) => n.id === old.chromeId); // o novo ocupa o lugar do antigo
          if (at < 0) at = undefined;
        } else if (slot0 !== undefined) {
          const t = slot0 + k++;
          let ci = -1;
          if (parentId === dest.id) ci = (await this.c.chrome.children(dest.chromeFolderId as string)).findIndex((n) => n.id === chromeId);
          at = ci >= 0 && t > ci ? t + 1 : t; // semântica do Chrome: o índice conta a lista antes da remoção
        }
        await this.c.chrome.move(chromeId, { parentId: dest.chromeFolderId as string, ...(at !== undefined ? { index: at } : {}) });
        this.c.engine.guard.expect('moved', chromeId);
        if (old) { const e = await this.trashExisting(old, byId); if (e) res.trashed.push(e); }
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

  copy(itemsIn: ItemRef[], destFolderId: string, index?: number, choice: ConflictChoice = 'both'): Promise<ItemCopyResult> {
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
      const planned = await this.plan(items, dest, byId, 'copy'); const skipped = this.resolve(planned, choice);
      const trashed: string[] = [];
      for (const p of planned) {
        if (p.dropped) continue;
        const it = p.it;
        const old = choice === 'replace' ? p.conflict?.existing : undefined;
        let at = slot0 !== undefined ? slot0 + k++ : undefined;
        if (old) { const i = (await this.c.chrome.children(dest.chromeFolderId as string)).findIndex((n) => n.id === old.chromeId); at = i >= 0 ? i : at; } // a cópia ocupa o lugar do antigo
        if (it.kind === 'bookmark') {
          const b = await bookmarksRepo.get(it.id); if (!b) continue;
          const n = await this.c.chrome.create({ parentId: dest.chromeFolderId as string, title: numbered(b.title, b.folderId === dest.id), url: b.url, ...(at !== undefined ? { index: at } : {}) });
          this.c.engine.guard.expect('created', n.id); meta.push({ chromeId: n.id, src: b, kind: 'bookmark', top: true });
        } else {
          const f = byId.get(it.id); if (!f) continue;
          if (destChain.has(f.id)) throw new AppError('INVALID', 'Uma pasta não pode ser copiada para dentro dela mesma.');
          await copyFolder(f, dest.chromeFolderId as string, true, at);
        }
        if (old) { const e = await this.trashExisting(old, byId); if (e) trashed.push(e); }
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
      return { created, trashed, skipped };
    });
  }
}
