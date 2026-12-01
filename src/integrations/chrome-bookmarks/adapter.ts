/** Fachada fina sobre `chrome.bookmarks`. Tudo que o Fenix precisa do Chrome passa por aqui (fácil de simular nos testes). */
export interface NativeNode {
  id: string;
  parentId?: string;
  index?: number;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: NativeNode[];
}

export interface Ev<A extends unknown[]> { addListener(cb: (...a: A) => void): void }
export interface MoveInfo { parentId: string; index: number; oldParentId: string; oldIndex: number }
export interface RemoveInfo { parentId: string; index: number; node: NativeNode }

export interface BookmarksApi {
  getTree(): Promise<NativeNode[]>;
  getChildren(id: string): Promise<NativeNode[]>;
  create(o: { parentId: string; index?: number; title: string; url?: string }): Promise<NativeNode>;
  update(id: string, ch: { title?: string; url?: string }): Promise<NativeNode>;
  move(id: string, dest: { parentId?: string; index?: number }): Promise<NativeNode>;
  remove(id: string): Promise<void>;
  removeTree(id: string): Promise<void>;
  onCreated: Ev<[string, NativeNode]>;
  onChanged: Ev<[string, { title: string; url?: string }]>;
  onMoved: Ev<[string, MoveInfo]>;
  onRemoved: Ev<[string, RemoveInfo]>;
  onChildrenReordered: Ev<[string, { childIds: string[] }]>;
}

export class ChromeBookmarksAdapter {
  constructor(public api: BookmarksApi) {}
  tree() { return this.api.getTree(); }
  children(id: string) { return this.api.getChildren(id); }
  create(o: { parentId: string; index?: number; title: string; url?: string }) { return this.api.create(o); }
  update(id: string, ch: { title?: string; url?: string }) { return this.api.update(id, ch); }
  move(id: string, d: { parentId?: string; index?: number }) { return this.api.move(id, d); }
  remove(id: string) { return this.api.remove(id); }
  removeTree(id: string) { return this.api.removeTree(id); }
}

/** Pastas de topo do Chrome (barra, outros, móveis) não podem ser renomeadas, movidas nem excluídas. */
export const isNativeRoot = (n: Pick<NativeNode, 'parentId' | 'id'>): boolean => n.parentId === '0' || n.id === '0';
