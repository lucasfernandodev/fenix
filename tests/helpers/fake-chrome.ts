import type { BookmarksApi, MoveInfo, NativeNode, RemoveInfo } from '@/integrations/chrome-bookmarks/adapter';

type Listener<A extends unknown[]> = (...a: A) => void;
class Ev<A extends unknown[]> { ls: Array<Listener<A>> = []; addListener(cb: Listener<A>) { this.ls.push(cb); } fire(...a: A) { setTimeout(() => this.ls.forEach((l) => l(...a)), 0); } }

/** Chrome falso, com estado e eventos ASSÍNCRONOS (disparam depois que a chamada resolve, como no Chrome). */
export class FakeBookmarks implements BookmarksApi {
  private nodes = new Map<string, NativeNode>();
  private next = 100;
  calls: string[] = [];
  onCreated = new Ev<[string, NativeNode]>(); onChanged = new Ev<[string, { title: string; url?: string }]>();
  onMoved = new Ev<[string, MoveInfo]>(); onRemoved = new Ev<[string, RemoveInfo]>(); onChildrenReordered = new Ev<[string, { childIds: string[] }]>();

  constructor() {
    const mk = (id: string, title: string, parentId?: string): NativeNode => { const n: NativeNode = { id, title, parentId, children: [], index: 0 }; this.nodes.set(id, n); return n; };
    const root = mk('0', ''); const bar = mk('1', 'Barra de favoritos', '0'), other = mk('2', 'Outros favoritos', '0'); bar.index = 0; other.index = 1;
    root.children = [bar, other];
  }
  private reindex(p: NativeNode) { (p.children ?? []).forEach((c, i) => { c.index = i; c.parentId = p.id; }); }
  private snap(n: NativeNode): NativeNode { return JSON.parse(JSON.stringify(n, (k, v) => (k === 'children' && v && v.length === 0 && false ? undefined : v))); }

  async getTree() { return [this.snap(this.nodes.get('0') as NativeNode)]; }
  async getChildren(id: string) { return (this.nodes.get(id)?.children ?? []).map((c) => this.snap(c)); }

  async create(o: { parentId: string; index?: number; title: string; url?: string }) {
    this.calls.push('create');
    const p = this.nodes.get(o.parentId); if (!p || p.url !== undefined) throw new Error('Parent not found');
    const n: NativeNode = { id: String(this.next++), title: o.title, url: o.url, parentId: p.id, dateAdded: 1_700_000_000_000, ...(o.url === undefined ? { children: [] } : {}) };
    this.nodes.set(n.id, n);
    const at = Math.min(o.index ?? p.children!.length, p.children!.length); p.children!.splice(at, 0, n); this.reindex(p);
    this.onCreated.fire(n.id, this.snap(n)); return this.snap(n);
  }
  async update(id: string, ch: { title?: string; url?: string }) {
    this.calls.push('update');
    const n = this.nodes.get(id); if (!n) throw new Error('No node'); if (ch.title !== undefined) n.title = ch.title; if (ch.url !== undefined && n.url !== undefined) n.url = ch.url;
    this.onChanged.fire(id, { title: n.title, url: n.url }); return this.snap(n);
  }
  async move(id: string, d: { parentId?: string; index?: number }) {
    this.calls.push('move');
    const n = this.nodes.get(id); if (!n) throw new Error('No node');
    const old = this.nodes.get(n.parentId as string) as NativeNode; const oldIndex = n.index ?? 0;
    const np = this.nodes.get(d.parentId ?? old.id) as NativeNode;
    old.children = old.children!.filter((c) => c.id !== id); this.reindex(old);
    let want = d.index ?? np.children!.length; if (np === old && d.index !== undefined && want > oldIndex) want -= 1; // como o Chrome real: o índice conta a lista antes da remoção
    const at = Math.min(want, np.children!.length); np.children!.splice(at, 0, n); this.reindex(np);
    this.onMoved.fire(id, { parentId: np.id, index: at, oldParentId: old.id, oldIndex }); return this.snap(n);
  }
  private drop(id: string) { const n = this.nodes.get(id)!; const p = this.nodes.get(n.parentId as string)!; p.children = p.children!.filter((c) => c.id !== id); this.reindex(p); const rm = (x: NativeNode) => { this.nodes.delete(x.id); x.children?.forEach(rm); }; const info = { parentId: p.id, index: n.index ?? 0, node: this.snap(n) }; rm(n); return info; }
  async remove(id: string) { this.calls.push('remove'); const n = this.nodes.get(id); if (!n) throw new Error('No node'); if (n.children?.length) throw new Error("Can't remove non-empty folder"); this.onRemoved.fire(id, this.drop(id)); }
  async removeTree(id: string) { this.calls.push('removeTree'); if (!this.nodes.has(id)) throw new Error('No node'); this.onRemoved.fire(id, this.drop(id)); }

  /** Ajuda dos testes: acha id nativo pelo título. */
  idOf(title: string): string { for (const n of this.nodes.values()) if (n.title === title) return n.id; throw new Error('sem ' + title); }
  has(id: string) { return this.nodes.has(id); }
}

export const flush = (ms = 40) => new Promise<void>((r) => setTimeout(r, ms));
