/**
 * Registro de opções: ÚNICA fonte de padrões, tipos e validação. `DEFAULT_SETTINGS` e `sanitizeSettings` saem daqui.
 * Para criar uma opção: uma linha aqui + tela de configuração + teste + changelog. Chaves planas `modulo.opcao`.
 */
import { isHttpUrl } from '@/core/utils/url';

export type OptionType = 'bool' | 'enum' | 'int' | 'color' | 'stringList' | 'custom';
export interface OptionDef {
  key: string;
  type: OptionType;
  default: unknown;
  since: string;
  allowed?: readonly string[];
  min?: number;
  max?: number;
  maxItems?: number;
  /** Cada item de stringList deve passar neste filtro. */
  itemOk?: (s: string) => boolean;
  /** Validador de opções 'custom': devolve o valor limpo ou `undefined` (usa o padrão). */
  clean?: (v: unknown) => unknown;
  /** Local ao dispositivo: reconhecida, nunca aplicada por importação. */
  local?: boolean;
  /** Dependência de permissão (aviso na importação/ativação). */
  needsPermission?: string;
}

const bool = (key: string, def: boolean, since = '0.1.0'): OptionDef => ({ key, type: 'bool', default: def, since });
const en = (key: string, def: string, allowed: readonly string[], since = '0.1.0'): OptionDef => ({ key, type: 'enum', default: def, allowed, since });
const int = (key: string, def: number, min: number, max: number, since = '0.1.0'): OptionDef => ({ key, type: 'int', default: def, min, max, since });
const list = (key: string, max: number, itemOk?: (s: string) => boolean): OptionDef => ({ key, type: 'stringList', default: [], maxItems: max, itemOk, since: '0.1.0' });

const LAYOUTS = ['comfortable', 'compact', 'tile'] as const;
const SORTS = ['default', 'recent', 'oldest', 'alpha', 'priority'] as const;

function cleanCarousels(v: unknown): unknown {
  if (!Array.isArray(v)) return undefined;
  return v.slice(0, 50).flatMap((c) => {
    if (!c || typeof c !== 'object') return [];
    const o = c as Record<string, unknown>;
    if (typeof o.folderPath !== 'string' || !o.folderPath || o.folderPath.length > 500) return [];
    const itemsVisible = typeof o.itemsVisible === 'number' && Number.isInteger(o.itemsVisible) ? Math.min(12, Math.max(0, o.itemsVisible)) : 0;
    return [{
      folderPath: o.folderPath, hidden: o.hidden === true,
      layout: (LAYOUTS as readonly unknown[]).includes(o.layout) ? o.layout : 'comfortable',
      itemsVisible, thumbs: o.thumbs === true,
      sort: (SORTS as readonly unknown[]).includes(o.sort) ? o.sort : 'default',
    }];
  });
}
function cleanPriorities(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, 'medium' | 'high'> = {};
  for (const [k, p] of Object.entries(v as Record<string, unknown>)) {
    if (k.length > 253 || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (p === 'medium' || p === 'high') out[k] = p;
  }
  return out;
}
function cleanReorganize(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const pane = (p: unknown) => {
    if (!p || typeof p !== 'object') return { tabs: [{ kind: 'folder', ref: null }], active: 0 };
    const q = p as Record<string, unknown>;
    const tabs = Array.isArray(q.tabs) ? q.tabs.slice(0, 20).flatMap((t) => {
      const r = t as Record<string, unknown>;
      if (!r || !['folder', 'tag', 'search'].includes(String(r.kind))) return [];
      return [{ kind: r.kind, ref: typeof r.ref === 'string' && r.ref.length < 500 ? r.ref : null }];
    }) : [];
    const list = tabs.length ? tabs : [{ kind: 'folder', ref: null }];
    const a = typeof q.active === 'number' && q.active >= 0 && q.active < list.length ? Math.floor(q.active) : 0;
    return { tabs: list, active: a };
  };
  return { left: pane(o.left), right: pane(o.right), activePane: o.activePane === 'right' ? 'right' : 'left' };
}

export const OPTIONS: readonly OptionDef[] = [
  bool('general.confirmSingleDelete', true),
  bool('general.openInBackground', false),
  bool('general.reuseNewTab', true),
  en('appearance.theme', 'dark', ['dark', 'light', 'system']),
  { key: 'appearance.accent', type: 'color', default: '#6ea8fe', since: '0.1.0' },
  en('appearance.density', 'comfortable', ['comfortable', 'compact']),
  bool('ui.showFavicons', true), bool('ui.showTagsOnCards', true), bool('ui.showDomainOnCards', true),
  bool('ui.detailsPanel', true),
  en('ui.folderSort', 'default', ['default', 'recent', 'oldest', 'alpha', 'count']),
  en('manager.viewMode', 'list', ['list', 'thumbs', 'reorganize']),
  int('manager.cardsPerRow', 0, 0, 8, '0.12.0'), bool('manager.folderPreviews', true, '0.12.0'),
  { key: 'manager.reorganize', type: 'custom', default: cleanReorganize({}), clean: cleanReorganize, since: '0.1.0', local: true },
  { key: 'carousels.items', type: 'custom', default: [], clean: cleanCarousels, since: '0.1.0' },
  en('carousels.defaultLayout', 'comfortable', LAYOUTS),
  int('carousels.defaultVisible', 0, 0, 12),
  bool('search.saveRecent', true), bool('search.recentListVisible', true, '0.11.0'), int('search.maxResults', 200, 20, 1000), bool('search.history', true),
  en('search.historySort', 'recent', ['recent', 'relevance', 'visits', 'alpha']),
  en('sync.onNativeDelete', 'remove', ['remove', 'keep']),
  int('sync.reconcileMinutes', 30, 5, 1440),
  bool('duplicates.ignoreProtocol', true), bool('duplicates.ignoreWww', true), bool('duplicates.ignoreHash', true), bool('duplicates.ignoreTrackingParams', true),
  en('importExport.defaultStrategy', 'skip', ['all', 'skip', 'update', 'merge']),
  bool('homepage.topSites', true),
  list('homepage.hiddenTopSites', 200, isHttpUrl),
  int('homepage.backgroundOpacity', 35, 5, 100), int('homepage.searchOpacity', 100, 10, 100), int('homepage.searchBlur', 0, 0, 24),
  int('homepage.carouselOpacity', 0, 0, 100), int('homepage.carouselBlur', 0, 0, 24),
  { key: 'homepage.background', type: 'bool', default: false, since: '0.1.0', local: true },
  { key: 'homepage.backgroundVersion', type: 'int', default: 0, min: 0, max: 1_000_000, since: '0.1.0', local: true },
  { key: 'priorities.domains', type: 'custom', default: {}, clean: cleanPriorities, since: '0.1.0' },
  { key: 'related.criteria', type: 'stringList', default: ['domain'], maxItems: 2, itemOk: (s) => s === 'domain' || s === 'sharedTags', since: '0.1.0' },
  bool('trash.enabled', true), bool('trash.autoPurge', true), int('trash.retentionDays', 30, 1, 365),
  bool('backup.enabled', true), int('backup.keepCount', 30, 1, 365),
  en('thumbnails.size', 'medium', ['small', 'medium', 'large']), en('thumbnails.quality', 'normal', ['low', 'normal', 'high']),
  int('thumbnails.concurrency', 3, 1, 6), int('thumbnails.captureDelayMs', 1500, 500, 8000),
  list('thumbnails.excludedDomains', 300), bool('thumbnails.allowPrivateHosts', false), int('thumbnails.maxMB', 300, 50, 5000),
  bool('automation.skipAssets', true), bool('links.allowPrivateHosts', false),
  bool('classifier.skipBroken', true, '0.11.0'), bool('classifier.skipBlocked', true, '0.11.0'), bool('classifier.skipRedirected', false, '0.11.0'),
  { ...bool('sessions.enabled', false), needsPermission: 'tabs' },
  int('sessions.keep', 10, 1, 50), int('sessions.retentionDays', 7, 1, 90), list('sessions.excludedDomains', 300),
];

/** Chaves que não são opções (estado interno guardado junto das configurações). */
export const NOT_OPTIONS = new Set(['schemaVersion']);
export const BY_KEY: ReadonlyMap<string, OptionDef> = new Map(OPTIONS.map((o) => [o.key, o]));

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
export const safeKey = (k: string): boolean => /^[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/.test(k) && !k.split('.').some((p) => FORBIDDEN.has(p));

/** Valida UMA opção. Devolve o valor limpo ou `undefined` se for inválido. */
export function cleanOption(def: OptionDef, v: unknown): unknown {
  switch (def.type) {
    case 'bool': return typeof v === 'boolean' ? v : undefined;
    case 'enum': return typeof v === 'string' && def.allowed?.includes(v) ? v : undefined;
    case 'int': return typeof v === 'number' && Number.isInteger(v) && v >= (def.min ?? -Infinity) && v <= (def.max ?? Infinity) ? v : undefined;
    case 'color': return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined;
    case 'stringList': {
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return undefined;
      const items = [...new Set((v as string[]).map((s) => s.trim()).filter(Boolean))].filter((s) => (def.itemOk ? def.itemOk(s) : s.length <= 253));
      return items.slice(0, def.maxItems ?? 300);
    }
    case 'custom': return def.clean?.(v);
  }
}

const getPath = (o: unknown, key: string): unknown => {
  let cur = o;
  for (const p of key.split('.')) { if (!cur || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, p)) return undefined; cur = (cur as Record<string, unknown>)[p]; }
  return cur;
};
const setPath = (o: Record<string, unknown>, key: string, v: unknown): void => {
  const [m, k] = key.split('.');
  const mod = (o[m] ??= {}) as Record<string, unknown>;
  mod[k] = v;
};

export const SCHEMA_VERSION = 1;

/** Aceita qualquer entrada (inclusive lixo de versões antigas) e devolve configurações completas e válidas. */
export function sanitizeSettings(raw: unknown): Settings {
  const out: Record<string, unknown> = { schemaVersion: SCHEMA_VERSION };
  for (const def of OPTIONS) {
    const v = cleanOption(def, getPath(raw, def.key));
    setPath(out, def.key, v === undefined ? structuredClone(def.default) : v);
  }
  return out as unknown as Settings;
}

/** Mescla profundamente `patch` (por módulo) sobre `cur`. Usado por `settings.update`. */
export function mergeSettings(cur: Settings, patch: unknown): Settings {
  const base = structuredClone(cur) as unknown as Record<string, Record<string, unknown>>;
  if (patch && typeof patch === 'object') {
    for (const [m, group] of Object.entries(patch as Record<string, unknown>)) {
      if (FORBIDDEN.has(m) || !group || typeof group !== 'object' || Array.isArray(group)) continue;
      for (const [k, v] of Object.entries(group as Record<string, unknown>)) {
        if (FORBIDDEN.has(k)) continue;
        (base[m] ??= {})[k] = v;
      }
    }
  }
  return sanitizeSettings(base);
}

export interface Settings {
  schemaVersion: number;
  general: { confirmSingleDelete: boolean; openInBackground: boolean; reuseNewTab: boolean };
  appearance: { theme: 'dark' | 'light' | 'system'; accent: string; density: 'comfortable' | 'compact' };
  ui: { showFavicons: boolean; showTagsOnCards: boolean; showDomainOnCards: boolean; detailsPanel: boolean; folderSort: 'default' | 'recent' | 'oldest' | 'alpha' | 'count' };
  manager: { viewMode: 'list' | 'thumbs' | 'reorganize'; cardsPerRow: number; folderPreviews: boolean; reorganize: unknown };
  carousels: { items: unknown[]; defaultLayout: 'comfortable' | 'compact' | 'tile'; defaultVisible: number };
  search: { saveRecent: boolean; recentListVisible: boolean; maxResults: number; history: boolean; historySort: 'recent' | 'relevance' | 'visits' | 'alpha' };
  sync: { onNativeDelete: 'remove' | 'keep'; reconcileMinutes: number };
  duplicates: { ignoreProtocol: boolean; ignoreWww: boolean; ignoreHash: boolean; ignoreTrackingParams: boolean };
  importExport: { defaultStrategy: 'all' | 'skip' | 'update' | 'merge' };
  homepage: { topSites: boolean; hiddenTopSites: string[]; backgroundOpacity: number; searchOpacity: number; searchBlur: number; carouselOpacity: number; carouselBlur: number; background: boolean; backgroundVersion: number };
  priorities: { domains: Record<string, 'medium' | 'high'> };
  related: { criteria: Array<'domain' | 'sharedTags'> };
  trash: { enabled: boolean; autoPurge: boolean; retentionDays: number };
  backup: { enabled: boolean; keepCount: number };
  thumbnails: { size: 'small' | 'medium' | 'large'; quality: 'low' | 'normal' | 'high'; concurrency: number; captureDelayMs: number; excludedDomains: string[]; allowPrivateHosts: boolean; maxMB: number };
  automation: { skipAssets: boolean };
  classifier: { skipBroken: boolean; skipBlocked: boolean; skipRedirected: boolean };
  links: { allowPrivateHosts: boolean };
  sessions: { enabled: boolean; keep: number; retentionDays: number; excludedDomains: string[] };
}

export const DEFAULT_SETTINGS: Settings = sanitizeSettings({});
