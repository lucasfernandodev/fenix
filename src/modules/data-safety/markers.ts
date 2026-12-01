import { MARKER_KEY } from '@/core/constants';
import { newId } from '@/core/ids';
import type { Counts, InitMarker, SafetyEvent } from './types';

export const MAX_EVENTS = 40;

export interface MarkerStore { get(): Promise<InitMarker | null>; set(m: InitMarker): Promise<void> }

export function memoryMarkers(initial: InitMarker | null = null): MarkerStore & { value: InitMarker | null } {
  const s = { value: initial, async get() { return s.value ? structuredClone(s.value) : null; }, async set(m: InitMarker) { s.value = structuredClone(m); } };
  return s;
}

interface StorageArea { get(k: string): Promise<Record<string, unknown>>; set(o: Record<string, unknown>): Promise<void> }
export function chromeMarkers(area: StorageArea): MarkerStore {
  return {
    async get() { return parseMarker((await area.get(MARKER_KEY))[MARKER_KEY]); },
    async set(m) { await area.set({ [MARKER_KEY]: m }); },
  };
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Lê o marcador de forma defensiva (pode vir de versões antigas ou estar corrompido). */
export function parseMarker(raw: unknown): InitMarker | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.installId !== 'string') return null;
  const c = (o.counts ?? {}) as Record<string, unknown>;
  const counts: Counts = { bookmarks: num(c.bookmarks), folders: num(c.folders), tags: num(c.tags) };
  const events = Array.isArray(o.events) ? (o.events as SafetyEvent[]).filter((e) => e && typeof e.at === 'number').slice(-MAX_EVENTS) : [];
  return {
    installId: o.installId, origin: typeof o.origin === 'string' ? o.origin : '', dbVersion: num(o.dbVersion), extVersion: typeof o.extVersion === 'string' ? o.extVersion : '',
    counts, hadData: o.hadData === true, allowCreate: o.allowCreate === true,
    lastMigration: o.lastMigration as InitMarker['lastMigration'], persistence: o.persistence as InitMarker['persistence'],
    lastExport: typeof o.lastExport === 'number' ? o.lastExport : undefined, events,
    createdAt: num(o.createdAt), updatedAt: num(o.updatedAt),
  };
}

export function newMarker(origin: string, dbVersion: number, extVersion: string, now: number): InitMarker {
  return { installId: newId(), origin, dbVersion, extVersion, counts: { bookmarks: 0, folders: 0, tags: 0 }, hadData: false, events: [], createdAt: now, updatedAt: now };
}

export function withEvent(m: InitMarker, e: SafetyEvent): InitMarker {
  return { ...m, events: [...m.events, e].slice(-MAX_EVENTS), updatedAt: e.at };
}
