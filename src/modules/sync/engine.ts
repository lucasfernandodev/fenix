import type { ChangeBus } from '@/core/change-bus';
import type { Bookmark, Folder, TrashEntry } from '@/core/types';
import type { ChromeBookmarksAdapter } from '@/integrations/chrome-bookmarks/adapter';
import { req, withTx } from '@/database/db';
import type { KvRepo } from '@/database/repositories';
import type { Settings } from '@/modules/settings/registry';
import { buildTrash, planReconcile, type ReconcilePlan } from './plan';

/** Fila serial: tudo que escreve (comandos da interface E eventos do Chrome) passa por aqui, um de cada vez. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.tail.then(fn, fn);
    this.tail = p.catch(() => {});
    return p;
  }
}

/** Reconhece eventos causados pela própria extensão (evita ciclos). Expira sozinho. */
export class OriginGuard {
  private pending = new Map<string, number>();
  constructor(private ttlMs = 15_000, private now: () => number = Date.now) {}
  expect(kind: string, id: string): void { this.pending.set(`${kind}:${id}`, this.now() + this.ttlMs); }
  /** true se o evento era esperado (e o consome). */
  consume(kind: string, id: string): boolean {
    const k = `${kind}:${id}`;
    const until = this.pending.get(k);
    if (until === undefined) return false;
    this.pending.delete(k);
    return until >= this.now();
  }
  get size(): number { return this.pending.size; }
}

export type NativeEventKind = 'created' | 'changed' | 'moved' | 'removed' | 'reordered';
export interface EngineDeps {
  chrome: ChromeBookmarksAdapter;
  settings: () => Promise<Settings>;
  bus: ChangeBus;
  meta: KvRepo;
  now?: () => number;
  /** Atraso para agrupar rajadas de eventos (ms). */
  debounceMs?: number;
  /** Executado antes de cada tarefa (inicialização segura). Se lançar, a tarefa não roda. */
  ready?: () => Promise<boolean>;
}

/**
 * Sincronização bidirecional. Decisão: cada evento nativo do Chrome marca "sujo" e dispara UMA reconciliação agrupada
 * (comparação nativo × interno, idempotente). É mais simples e mais correta que tratar cada evento (exclusão de pasta
 * não gera eventos dos descendentes, ordem de eventos não é garantida) e o custo é de uma leitura da árvore por rajada.
 */
export class SyncEngine {
  readonly queue = new SerialQueue();
  readonly guard = new OriginGuard();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private now: () => number;
  constructor(private d: EngineDeps) { this.now = d.now ?? Date.now; }

  /** Operação composta que escreve no Chrome e no banco: serial, com journal e reconciliação se falhar no meio. */
  exclusive<T>(op: string, fn: () => Promise<T>): Promise<T> {
    return this.queue.run(async () => {
      await this.d.meta.put('inflight', { op, at: this.now() });
      try {
        const r = await fn();
        await this.d.meta.put('inflight', null);
        return r;
      } catch (e) {
        // Falha parcial (ex.: o Chrome aceitou e o banco recusou): reconcilia para voltar a um estado consistente.
        await this.reconcileNow().catch(() => {});
        await this.d.meta.put('inflight', null).catch(() => {});
        throw e;
      }
    });
  }

  /** Reconciliação serializada (inicialização, alarme, recuperação do journal). */
  reconcile(): Promise<ReconcilePlan['stats']> { return this.queue.run(() => this.reconcileNow()); }

  /** Chamado na inicialização: se havia comando em andamento ou eventos não processados, reconcilia. */
  async recover(): Promise<boolean> {
    const inflight = await this.d.meta.get('inflight');
    const dirty = await this.d.meta.get('syncDirty');
    if (!inflight && !dirty) return false;
    await this.reconcileNow();
    await this.d.meta.put('inflight', null);
    await this.d.meta.put('syncDirty', false);
    return true;
  }

  /** Entrada dos listeners do Chrome. Síncrona e barata: só marca sujo e agenda. */
  onNativeEvent(kind: NativeEventKind, id: string): void {
    if (this.guard.consume(kind, id)) return;
    void this.d.meta.put('syncDirty', true).catch(() => {});
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.queue.run(async () => {
        if (this.d.ready && !(await this.d.ready())) return;
        await this.reconcileNow();
        await this.d.meta.put('syncDirty', false);
      }).catch(() => {});
    }, this.d.debounceMs ?? 300);
  }

  /** Lê o Chrome e aplica só as diferenças, numa ÚNICA transação (ou entra tudo, ou nada). NÃO usa a fila. */
  async reconcileNow(): Promise<ReconcilePlan['stats']> {
    const tree = await this.d.chrome.tree();
    const settings = await this.d.settings();
    const now = this.now();
    const stats = await withTx(['folders', 'bookmarks', 'trash'], 'readwrite', async (tx) => {
      const [folders, bookmarks] = await Promise.all([req(tx.objectStore('folders').getAll()) as Promise<Folder[]>, req(tx.objectStore('bookmarks').getAll()) as Promise<Bookmark[]>]);
      const plan = planReconcile(tree, folders, bookmarks, now);
      const trash = buildTrash(plan.removedFolderIds, plan.removedBookmarkIds, folders, bookmarks, { source: 'chrome', keep: settings.sync.onNativeDelete === 'keep', now });
      const fs = tx.objectStore('folders'), bs = tx.objectStore('bookmarks'), ts = tx.objectStore('trash');
      for (const f of plan.putFolders) await req(fs.put(f));
      for (const b of plan.putBookmarks) await req(bs.put(b));
      for (const e of trash.entries) await req(ts.put(e as TrashEntry));
      for (const id of trash.deleteBookmarkIds) await req(bs.delete(id));
      for (const id of trash.deleteFolderIds) await req(fs.delete(id));
      return plan.stats;
    });
    if (stats.created || stats.updated || stats.removed) this.d.bus.emit('bookmark', 'folder', 'trash');
    return stats;
  }
}
