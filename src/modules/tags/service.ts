import { TAG_COLORS } from '@/core/constants';
import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { Bookmark, Tag } from '@/core/types';
import { req, withTx } from '@/database/db';
import { bookmarksRepo, tagsRepo } from '@/database/repositories';
import type { Ctx } from '../shared-context';
import { SYSTEM_TAGS, SYSTEM_TAG_NAMES } from './system';

export type TagWithCount = Tag & { count: number };
const RESERVED = SYSTEM_TAG_NAMES;

function cleanName(n: unknown): string {
  const s = typeof n === 'string' ? n.trim().replace(/\s+/g, ' ') : '';
  if (!s) throw new AppError('INVALID', 'Dê um nome à tag.');
  if (s.length > 40) throw new AppError('INVALID', 'O nome da tag pode ter até 40 caracteres.');
  return s;
}
const cleanColor = (c: unknown): string => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : TAG_COLORS[0]);

export class TagService {
  constructor(private c: Ctx) {}

  /**
   * Garante as tags do sistema (existem sempre, tenham ou não favoritos) e migra a antiga `assets` (0.10.x) para `resources`.
   * Idempotente. Devolve a lista de tags já atualizada.
   */
  async ensureSystem(): Promise<Tag[]> {
    let tags = await tagsRepo.all();
    const legacy = tags.filter((t) => (t.system as string | undefined) === 'assets');
    const missing = SYSTEM_TAGS.filter((d) => !tags.some((t) => t.system === d.key));
    if (!legacy.length && !missing.length) return tags;
    const now = this.c.now();
    await withTx(['tags', 'bookmarks'], 'readwrite', async (tx) => {
      const res = SYSTEM_TAGS.find((d) => d.key === 'resources') as (typeof SYSTEM_TAGS)[number];
      const keep = legacy[0];
      for (const t of legacy) {
        if (t === keep && !tags.some((x) => x.system === 'resources')) { await tagsRepo.put(tx, { ...t, name: res.name, color: t.color || res.color, description: res.description, system: 'resources', updatedAt: now }); continue; }
        // sobra de uma migração antiga: os favoritos passam para a tag que ficou
        const target = keep.id;
        for (const b of (await req(tx.objectStore('bookmarks').index('tags').getAll(t.id))) as Bookmark[]) await bookmarksRepo.put(tx, { ...b, tags: [...new Set(b.tags.map((x) => (x === t.id ? target : x)))] });
        await tagsRepo.delete(tx, t.id);
      }
      // marcador de “não é recurso” da versão anterior
      for (const b of (await bookmarksRepo.all(tx)).filter((x) => x.metadata.notAsset !== undefined)) {
        const { notAsset, ...metadata } = b.metadata; await bookmarksRepo.put(tx, { ...b, metadata: notAsset === true ? { ...metadata, notResource: true } : metadata });
      }
      const have = new Set((await tagsRepo.all(tx)).map((t) => t.system));
      for (const d of SYSTEM_TAGS) if (!have.has(d.key)) await tagsRepo.put(tx, { id: newId(), name: d.name, color: d.color, description: d.description, system: d.key, createdAt: now, updatedAt: now });
    });
    tags = await tagsRepo.all();
    this.c.bus.emit('tag', 'bookmark');
    return tags;
  }

  async list(): Promise<TagWithCount[]> {
    await this.ensureSystem();
    const [tags, bms] = await Promise.all([tagsRepo.all(), bookmarksRepo.all()]);
    const counts = new Map<string, number>();
    for (const b of bms) for (const t of b.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return tags.map((t) => ({ ...t, count: counts.get(t.id) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  private async assertFree(name: string, exceptId?: string): Promise<void> {
    if (RESERVED.has(name.toLowerCase())) throw new AppError('CONFLICT', `“${name}” é uma tag reservada do sistema.`);
    const clash = (await tagsRepo.all()).find((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase());
    if (clash) throw new AppError('CONFLICT', `Já existe uma tag chamada “${clash.name}”.`);
  }

  async create(name: string, color?: string, description?: string): Promise<Tag> {
    const n = cleanName(name); await this.assertFree(n);
    const now = this.c.now();
    const tag: Tag = { id: newId(), name: n, color: cleanColor(color), description: typeof description === 'string' ? description.slice(0, 500) : undefined, createdAt: now, updatedAt: now };
    await withTx(['tags'], 'readwrite', (tx) => tagsRepo.put(tx, tag));
    this.c.bus.emit('tag');
    return tag;
  }

  async update(id: string, patch: { name?: string; color?: string; description?: string }): Promise<Tag> {
    const cur = await tagsRepo.get(String(id));
    if (!cur) throw new AppError('NOT_FOUND', 'Tag não encontrada.');
    if (cur.system) throw new AppError('INVALID', 'Tags do sistema são somente leitura.');
    const name = patch.name !== undefined ? cleanName(patch.name) : cur.name;
    if (name !== cur.name) await this.assertFree(name, cur.id);
    const next: Tag = { ...cur, name, color: patch.color !== undefined ? cleanColor(patch.color) : cur.color, description: patch.description !== undefined ? patch.description.slice(0, 500) : cur.description, updatedAt: this.c.now() };
    await withTx(['tags'], 'readwrite', (tx) => tagsRepo.put(tx, next));
    this.c.bus.emit('tag');
    return next;
  }

  /** Excluir uma tag NUNCA exclui favoritos: ela só sai da lista de cada um. */
  async delete(id: string): Promise<{ removedFrom: number }> {
    const cur = await tagsRepo.get(String(id));
    if (!cur) throw new AppError('NOT_FOUND', 'Tag não encontrada.');
    if (cur.system) throw new AppError('INVALID', 'Tags do sistema são somente leitura.');
    let n = 0;
    await withTx(['tags', 'bookmarks'], 'readwrite', async (tx) => {
      for (const b of (await req(tx.objectStore('bookmarks').index('tags').getAll(cur.id))) as Bookmark[]) {
        await bookmarksRepo.put(tx, { ...b, tags: b.tags.filter((t) => t !== cur.id), updatedAt: this.c.now() }); n++;
      }
      await tagsRepo.delete(tx, cur.id);
    });
    this.c.bus.emit('tag', 'bookmark');
    return { removedFrom: n };
  }

  /** Favoritos que usam a tag (para a tela “Tags do sistema”). */
  async bookmarksOf(id: string): Promise<Bookmark[]> {
    const t = await tagsRepo.get(String(id)); if (!t) throw new AppError('NOT_FOUND', 'Tag não encontrada.');
    return (await bookmarksRepo.byIndex('tags', t.id)).sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }

  /** Aplica (add) ou remove tags de vários favoritos de uma vez. */
  async apply(bookmarkIds: string[], add: string[], remove: string[] = []): Promise<{ changed: number }> {
    let changed = 0;
    await withTx(['tags', 'bookmarks'], 'readwrite', async (tx) => {
      const known = new Set(((await req(tx.objectStore('tags').getAll())) as Tag[]).map((t) => t.id));
      const sys = new Map(((await req(tx.objectStore('tags').getAll())) as Tag[]).filter((t) => t.system === 'resources').map((t) => [t.id, t]));
      const addOk = add.filter((t) => known.has(t)), rm = new Set(remove);
      for (const id of [...new Set(bookmarkIds.map(String))]) {
        const b = (await req(tx.objectStore('bookmarks').get(id))) as Bookmark | undefined;
        if (!b) continue;
        const tags = [...new Set([...b.tags.filter((t) => !rm.has(t)), ...addOk])];
        if (tags.length === b.tags.length && tags.every((t) => b.tags.includes(t))) continue;
        // tirar `resources` à mão = “não é recurso” (o Classificador não marca de novo); pôr de volta desfaz isso
        const { notResource, ...metadata } = b.metadata; void notResource;
        const removedRes = [...rm].some((t) => sys.has(t) && b.tags.includes(t)), addedRes = addOk.some((t) => sys.has(t));
        await bookmarksRepo.put(tx, { ...b, tags, metadata: removedRes && !addedRes ? { ...metadata, notResource: true } : addedRes ? metadata : b.metadata, updatedAt: this.c.now() }); changed++;
      }
    });
    if (changed) this.c.bus.emit('bookmark', 'tag');
    return { changed };
  }
}
