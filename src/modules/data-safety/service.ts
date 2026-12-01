import { DB_VERSION } from '@/core/constants';
import { AppError } from '@/core/errors';
import { databaseExists, openDb, req, setCreatePolicy, StorageError, takeLastUpgrade } from '@/database/db';
import { STORES } from '@/database/schema';
import { decideState, isEmptyCounts, status } from './state';
import { newMarker, withEvent, type MarkerStore } from './markers';
import type { Counts, DbProbe, InitMarker, SafetyEvent, StorageStatus } from './types';

export const ACCEPT_WORD = 'CONTINUAR';

export interface SafetyDeps {
  markers: MarkerStore;
  version: string;
  origin?: string;
  now?: () => number;
  manifestPermissions?: string[];
  grantedPermissions?: () => Promise<string[]>;
}

export class SafetyService {
  private marker: InitMarker | null = null;
  private current: StorageStatus | null = null;
  private now: () => number;
  constructor(private d: SafetyDeps) { this.now = d.now ?? Date.now; }

  get blocked(): boolean { return !!this.current?.blocking; }
  get statusNow(): StorageStatus | null { return this.current; }

  private async log(type: SafetyEvent['type'], ok: boolean, detail?: string): Promise<void> {
    const base = this.marker ?? newMarker(this.d.origin ?? '', DB_VERSION, this.d.version, this.now());
    this.marker = withEvent(base, { at: this.now(), type, ok, detail });
    try { await this.d.markers.set(this.marker); } catch { /* marcador é auxiliar */ }
  }

  /** Decide o estado ANTES de qualquer escrita. Nunca cria nem limpa nada quando há dúvida. */
  async preflight(): Promise<StorageStatus> {
    this.marker = await this.d.markers.get().catch(() => null);
    setCreatePolicy(() => !this.marker?.hadData || this.marker.allowCreate === true);
    let state: StorageStatus;
    try {
      const existed = await databaseExists();
      if (!existed && this.marker?.hadData && !this.marker.allowCreate) {
        state = status(decideState({ marker: this.marker, probe: { existed: false, missingStores: [], missingIndexes: [], counts: { bookmarks: 0, folders: 0, tags: 0 } } }));
      } else {
        await openDb();
        const probe = await this.probe(existed);
        state = status(decideState({ marker: this.marker, probe }), probe.counts);
      }
    } catch (e) {
      const reason = e instanceof StorageError ? (e.details as { reason: never }).reason : 'open-failed';
      state = status(decideState({ marker: this.marker, failure: { reason, message: (e as Error).message } }), undefined, e instanceof Error ? e.message : undefined);
    }
    this.current = state;
    if (state.blocking) await this.log('state', false, state.state);
    return state;
  }

  private async probe(existed: boolean): Promise<DbProbe> {
    const db = await openDb();
    const names = [...db.objectStoreNames];
    const missingStores = Object.keys(STORES).filter((s) => !names.includes(s));
    const missingIndexes: string[] = [];
    const counts: Counts = { bookmarks: 0, folders: 0, tags: 0 };
    if (!missingStores.length) {
      const tx = db.transaction(Object.keys(STORES), 'readonly');
      for (const [name, spec] of Object.entries(STORES)) {
        const st = tx.objectStore(name);
        for (const ix of spec.indexes) if (!st.indexNames.contains(ix.name)) missingIndexes.push(`${name}.${ix.name}`);
      }
      counts.bookmarks = await req(tx.objectStore('bookmarks').count());
      counts.folders = await req(tx.objectStore('folders').count());
      counts.tags = await req(tx.objectStore('tags').count());
    }
    return { existed, missingStores, missingIndexes, counts };
  }

  /** Depois de iniciar sem bloqueio: grava o marcador (contagens, última migração). */
  async afterBoot(): Promise<void> {
    if (this.blocked) return;
    const counts = (await this.probe(true)).counts;
    const base = this.marker ?? newMarker(this.d.origin ?? '', DB_VERSION, this.d.version, this.now());
    const up = takeLastUpgrade();
    let m: InitMarker = { ...base, dbVersion: DB_VERSION, extVersion: this.d.version, counts, hadData: base.hadData || !isEmptyCounts(counts), allowCreate: base.allowCreate && isEmptyCounts(counts) ? true : false };
    if (up) m = { ...m, lastMigration: { at: this.now(), from: up.from, to: up.to, ok: true } };
    this.marker = m;
    await this.log('init', true, `v${this.d.version}`);
    if (up) await this.log('migration', true, `${up.from} → ${up.to}`);
  }

  /** Reavalia o estado com as contagens ATUAIS (o que foi lido no início pode estar velho). */
  async refresh(): Promise<StorageStatus> {
    if (this.blocked) return this.status();
    try {
      const probe = await this.probe(true);
      this.current = status(decideState({ marker: this.marker, probe }), probe.counts);
    } catch (e) {
      // O banco pode sumir com o worker já ativo: vira estado de decisão, nunca erro genérico (e nada é recriado).
      const reason = e instanceof StorageError ? (e.details as { reason: never }).reason : 'open-failed';
      this.current = status(decideState({ marker: this.marker, failure: { reason, message: (e as Error).message } }));
      await this.log('state', false, this.current.state);
    }
    return this.current;
  }

  /** Atualiza contagens (chamado após mudanças relevantes). */
  async touch(): Promise<void> {
    if (this.blocked || !this.marker) return;
    const counts = (await this.probe(true)).counts;
    this.marker = { ...this.marker, counts, hadData: this.marker.hadData || !isEmptyCounts(counts), updatedAt: this.now() };
    try { await this.d.markers.set(this.marker); } catch { /* auxiliar */ }
  }

  /** Decisão explícita do usuário: seguir com dados vazios (exige digitar CONTINUAR). */
  async accept(word: string): Promise<StorageStatus> {
    if (word.trim() !== ACCEPT_WORD) throw new AppError('INVALID', `Digite ${ACCEPT_WORD} para confirmar.`);
    if (!this.current || !this.current.actions.includes('accept-empty')) throw new AppError('INVALID', 'Não há nada a aceitar neste estado.');
    const base = this.marker ?? newMarker(this.d.origin ?? '', DB_VERSION, this.d.version, this.now());
    this.marker = { ...base, hadData: false, allowCreate: true, counts: { bookmarks: 0, folders: 0, tags: 0 } };
    await this.log('accept', true, this.current.state);
    return this.preflight();
  }

  async acknowledgeReset(): Promise<void> {
    const base = this.marker ?? newMarker(this.d.origin ?? '', DB_VERSION, this.d.version, this.now());
    this.marker = { ...base, hadData: false, counts: { bookmarks: 0, folders: 0, tags: 0 } };
    await this.log('state', true, 'dados apagados pelo usuário');
  }

  async notePersistence(granted: boolean | null): Promise<void> {
    if (!this.marker) return;
    this.marker = { ...this.marker, persistence: { at: this.now(), granted } };
    await this.log('persistence', granted === true, granted === null ? 'indisponível' : granted ? 'concedida' : 'negada');
  }

  async noteExport(): Promise<void> {
    if (!this.marker) return;
    this.marker = { ...this.marker, lastExport: this.now() };
    await this.log('backup', true, 'exportação');
  }

  status(): StorageStatus { return this.current ?? status('unreadable', undefined, 'ainda não inicializado'); }

  /** Só contagens e metadados: nunca URLs, títulos ou anotações. */
  async diagnostics(): Promise<Record<string, unknown>> {
    return {
      app: 'fenix', version: this.d.version, generatedAt: new Date(this.now()).toISOString(),
      state: this.current, marker: this.marker,
      permissions: { manifest: this.d.manifestPermissions ?? [], granted: await this.d.grantedPermissions?.().catch(() => []) ?? [] },
      expectedStores: Object.keys(STORES),
    };
  }

  async verifyIntegrity(): Promise<{ ok: boolean; problems: string[]; counts: Counts }> {
    const problems: string[] = [];
    if (this.blocked) return { ok: false, problems: [this.current?.title ?? 'bloqueado'], counts: this.current?.counts ?? { bookmarks: 0, folders: 0, tags: 0 } };
    const p = await this.probe(true);
    for (const s of p.missingStores) problems.push(`Tabela ausente: ${s}`);
    for (const i of p.missingIndexes) problems.push(`Índice ausente: ${i}`);
    const db = await openDb();
    const tx = db.transaction(['bookmarks', 'folders', 'tags'], 'readonly');
    const [bms, folders, tags] = await Promise.all([req(tx.objectStore('bookmarks').getAll()), req(tx.objectStore('folders').getAll()), req(tx.objectStore('tags').getAll())]);
    const fIds = new Set(folders.map((f: { id: string }) => f.id));
    const tIds = new Set(tags.map((t: { id: string }) => t.id));
    let badShape = 0, orphanFolder = 0, orphanTag = 0;
    for (const b of bms as Array<{ id?: string; url?: string; folderId?: string; tags?: string[] }>) {
      if (typeof b.id !== 'string' || typeof b.url !== 'string') badShape++;
      if (b.folderId && !fIds.has(b.folderId)) orphanFolder++;
      for (const t of b.tags ?? []) if (!tIds.has(t)) orphanTag++;
    }
    for (const f of folders as Array<{ parentId: string | null }>) if (f.parentId && !fIds.has(f.parentId)) orphanFolder++;
    if (badShape) problems.push(`${badShape} favorito(s) com estrutura inválida`);
    if (orphanFolder) problems.push(`${orphanFolder} referência(s) a pasta inexistente`);
    if (orphanTag) problems.push(`${orphanTag} referência(s) a tag inexistente`);
    if (this.marker?.hadData && isEmptyCounts(p.counts)) problems.push('O banco está vazio, mas o marcador indica que já houve dados');
    return { ok: problems.length === 0, problems, counts: p.counts };
  }
}
