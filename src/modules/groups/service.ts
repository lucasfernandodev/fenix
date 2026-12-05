import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { Group, GroupItem } from '@/core/types';
import { withTx } from '@/database/db';
import { groupsRepo } from '@/database/repositories';
import { isHttpUrl } from '@/core/utils/url';
import type { Ctx } from '../shared-context';
import { thumbKey } from '../thumbs/service';

const COLOR = /^#[0-9a-fA-F]{6}$/;
const clean = (n: string): string => String(n ?? '').trim().slice(0, 80);

/** Grupos de sites: conjuntos de endereços para abrir juntos. Não dependem de favoritos. */
export class GroupService {
  constructor(private c: Ctx) {}
  async list(): Promise<Group[]> { return (await groupsRepo.all()).sort((a, b) => a.createdAt - b.createdAt); }
  private async must(id: string): Promise<Group> { const g = await groupsRepo.get(String(id)); if (!g) throw new AppError('NOT_FOUND', 'Grupo não encontrado.'); return g; }
  private async save(g: Group): Promise<Group> { await withTx(['groups'], 'readwrite', (tx) => groupsRepo.put(tx, g)); this.c.bus.emit('group'); return g; }

  async create(name: string, color: string): Promise<Group> {
    const n = clean(name); if (!n) throw new AppError('INVALID', 'Dê um nome ao grupo.');
    const now = this.c.now();
    return this.save({ id: newId(), name: n, color: COLOR.test(color) ? color : '#4f8cff', items: [], createdAt: now, updatedAt: now });
  }
  async update(id: string, patch: { name?: string; color?: string }): Promise<Group> {
    const g = await this.must(id); const n = patch.name === undefined ? g.name : clean(patch.name);
    if (!n) throw new AppError('INVALID', 'Dê um nome ao grupo.');
    return this.save({ ...g, name: n, color: patch.color && COLOR.test(patch.color) ? patch.color : g.color, updatedAt: this.c.now() });
  }
  async duplicate(id: string): Promise<Group> {
    const g = await this.must(id); const now = this.c.now();
    return this.save({ ...g, id: newId(), name: clean(`${g.name} (cópia)`), items: g.items.map((i) => ({ ...i, id: newId() })), createdAt: now, updatedAt: now });
  }
  async remove(id: string): Promise<void> { await this.must(id); await withTx(['groups'], 'readwrite', (tx) => groupsRepo.delete(tx, String(id))); this.c.bus.emit('group'); }

  /** Itens já presentes (mesma URL normalizada) não são repetidos. Devolve quantos entraram. */
  async addItems(id: string, items: Array<{ url: string; title?: string }>): Promise<{ added: number; skipped: number; group: Group }> {
    const g = await this.must(id); const have = new Set(g.items.map((i) => thumbKey(i.url))); const add: GroupItem[] = []; let skipped = 0; const now = this.c.now();
    for (const it of items) {
      const url = String(it?.url ?? '').trim(); const k = isHttpUrl(url) ? thumbKey(url) : '';
      if (!k || have.has(k)) { skipped++; continue; }
      have.add(k); add.push({ id: newId(), url, title: clean(it.title || url).slice(0, 200) || url, addedAt: now });
    }
    if (!add.length) return { added: 0, skipped, group: g };
    return { added: add.length, skipped, group: await this.save({ ...g, items: [...g.items, ...add], updatedAt: now }) };
  }
  /** Troca o endereço (e o título) de um item: usado por “Atualizar link no grupo”. */
  async updateItem(id: string, itemId: string, url: string, title?: string): Promise<Group> {
    const g = await this.must(id); const u = String(url ?? '').trim();
    if (!isHttpUrl(u)) throw new AppError('INVALID', 'Endereço inválido.');
    if (!g.items.some((i) => i.id === itemId)) throw new AppError('NOT_FOUND', 'Item não está mais no grupo.');
    const k = thumbKey(u);
    if (g.items.some((i) => i.id !== itemId && thumbKey(i.url) === k)) throw new AppError('CONFLICT', 'Esse endereço já está no grupo.');
    return this.save({ ...g, items: g.items.map((i) => (i.id === itemId ? { ...i, url: u, title: clean(title || i.title).slice(0, 200) || u } : i)), updatedAt: this.c.now() });
  }
  async get(id: string): Promise<Group> { return this.must(id); }
  async removeItems(id: string, itemIds: string[]): Promise<Group> {
    const g = await this.must(id); const rm = new Set(itemIds.map(String));
    return this.save({ ...g, items: g.items.filter((i) => !rm.has(i.id)), updatedAt: this.c.now() });
  }
}
