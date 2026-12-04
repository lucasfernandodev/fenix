export type Entity = 'bookmark' | 'folder' | 'tag' | 'thumb' | 'group' | 'settings' | 'trash' | 'backup' | 'meta';
type Listener = (entities: Entity[]) => void;

/** Barramento de mudanças: serviços emitem, a interface refaz consultas só das entidades afetadas. */
export class ChangeBus {
  private listeners = new Set<Listener>();
  emit(...entities: Entity[]): void {
    const copy = [...new Set(entities)];
    for (const l of [...this.listeners]) { try { l(copy); } catch { /* um ouvinte ruim não derruba os outros */ } }
  }
  subscribe(l: Listener): () => void { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
}
