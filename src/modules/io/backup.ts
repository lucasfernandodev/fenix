import { BACKUP_FORMAT, EXPORT_SCHEMA_VERSION, TAG_COLORS } from '@/core/constants';
import type { Bookmark, Folder, Tag } from '@/core/types';
import { sanitizeUrl } from '@/core/utils/url';
import type { Settings } from '@/modules/settings/registry';
import { cmpVersion, emptyReport, type ImportBookmark, type ImportFolder, type ImportTag, type ParsedImport, type Report } from './types';
import { stripLocal } from './settings-file';

export const BACKUP_CATEGORIES = { included: ['favoritos', 'pastas', 'tags', 'descrições', 'anotações', 'configurações', 'grupos'], excluded: ['miniaturas', 'lixeira', 'backups anteriores', 'pesquisas recentes', 'imagem de fundo', 'permissões'] } as const;

export interface BackupInput { folders: Folder[]; bookmarks: Bookmark[]; tags: Tag[]; settings: Settings; version: string; now: number }

/** Backup completo (esquema 2). Só aditivo daqui em diante: ver guia §5.1. */
export function buildBackup(i: BackupInput): Record<string, unknown> {
  const tags = i.tags.filter((t) => !t.system);
  const keep = new Set(tags.map((t) => t.id));
  return {
    format: BACKUP_FORMAT, formatVersion: EXPORT_SCHEMA_VERSION, extension: { name: 'Fenix', version: i.version }, exportedAt: new Date(i.now).toISOString(),
    categories: BACKUP_CATEGORIES,
    data: {
      folders: i.folders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId, position: f.position, ...(f.parentId === null && f.chromeFolderId ? { root: f.chromeFolderId } : {}), ...(f.excluded ? { excluded: true } : {}), createdAt: f.createdAt, updatedAt: f.updatedAt })),
      bookmarks: i.bookmarks.map((b) => ({ id: b.id, title: b.title, url: b.url, folderId: b.folderId, position: b.position, tags: b.tags.filter((t) => keep.has(t)), ...(b.description ? { description: b.description } : {}), ...(b.notes ? { notes: b.notes } : {}), ...(b.excluded ? { excluded: true } : {}), createdAt: b.createdAt, updatedAt: b.updatedAt })),
      tags: tags.map((t) => ({ id: t.id, name: t.name, color: t.color, ...(t.description ? { description: t.description } : {}), createdAt: t.createdAt, updatedAt: t.updatedAt })),
    },
    preferences: stripLocal(i.settings),
    groups: [],
  };
}

const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' ? v.slice(0, max) : undefined);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
const FORBID = new Set(['__proto__', 'constructor', 'prototype']);

/** Lê um backup JSON. Arquivo é dado não confiável: valida registro por registro e relata o que descartou. */
export function parseBackup(text: string, currentVersion: string): ParsedImport {
  const report: Report = emptyReport();
  const out: ParsedImport = { kind: 'backup', folders: [], bookmarks: [], tags: [], report };
  let root: Record<string, unknown> | null;
  try { root = rec(JSON.parse(text)); } catch { root = null; }
  if (!root) { report.errors.push('O arquivo não é um JSON válido.'); return out; }
  if (root.format !== BACKUP_FORMAT) { report.errors.push('Este arquivo não é um backup do Fenix.'); return out; }
  const fv = root.formatVersion;
  if (typeof fv !== 'number' || !Number.isInteger(fv) || fv < 1) { report.errors.push('Versão do formato ausente ou inválida.'); return out; }
  if (fv > EXPORT_SCHEMA_VERSION) { report.errors.push(`Este backup usa um formato mais novo (${fv}) que o suportado (${EXPORT_SCHEMA_VERSION}). Atualize o Fenix para importá-lo.`); return out; }
  const ext = rec(root.extension); const extV = str(ext?.version, 40);
  if (extV && cmpVersion(extV, currentVersion) > 0) { report.partial = true; report.warnings.push(`Backup feito por uma versão mais nova do Fenix (${extV}). Só o que esta versão conhece será importado.`); }
  const data = rec(root.data);
  if (!data) { report.errors.push('O backup não tem a seção de dados.'); return out; }

  const tagName = new Map<string, string>();
  for (const t of Array.isArray(data.tags) ? data.tags : []) {
    const o = rec(t); const id = str(o?.id, 80), name = str(o?.name, 40)?.trim();
    if (!o || !id || !name || FORBID.has(id)) { report.dropped++; continue; }
    tagName.set(id, name);
    const color = typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color.toLowerCase() : TAG_COLORS[0];
    if (!out.tags.some((x) => x.name.toLowerCase() === name.toLowerCase())) out.tags.push({ name, color, description: str(o.description, 500) } satisfies ImportTag);
  }
  const keys = new Set<string>();
  const rawFolders: Array<Record<string, unknown>> = [];
  for (const f of Array.isArray(data.folders) ? data.folders : []) {
    const o = rec(f); const id = str(o?.id, 80), name = str(o?.name, 500);
    if (!o || !id || name === undefined || keys.has(id) || FORBID.has(id)) { report.dropped++; continue; }
    keys.add(id); rawFolders.push(o);
  }
  const folderPos = (o: Record<string, unknown>) => (typeof o.position === 'number' ? o.position : 0);
  rawFolders.sort((a, b) => folderPos(a) - folderPos(b));
  for (const o of rawFolders) {
    const parent = typeof o.parentId === 'string' && keys.has(o.parentId) ? o.parentId : null;
    const folder: ImportFolder = { key: o.id as string, order: folderPos(o), parentKey: parent, name: (o.name as string).trim() || 'Sem nome', excluded: o.excluded === true ? true : undefined, createdAt: num(o.createdAt) };
    if (parent === null && typeof o.root === 'string' && /^[123]$/.test(o.root)) folder.root = o.root;
    out.folders.push(folder);
  }
  const bms = (Array.isArray(data.bookmarks) ? data.bookmarks : []).flatMap((b) => { const o = rec(b); return o ? [o] : []; });
  bms.sort((a, b) => folderPos(a) - folderPos(b));
  for (const o of bms) {
    const url = sanitizeUrl(typeof o.url === 'string' ? o.url : '');
    const fk = typeof o.folderId === 'string' ? o.folderId : '';
    if (!url || !keys.has(fk)) { report.dropped++; continue; }
    const tags = (Array.isArray(o.tags) ? o.tags : []).flatMap((t) => (typeof t === 'string' && tagName.has(t) ? [tagName.get(t) as string] : []));
    out.bookmarks.push({ order: folderPos(o), folderKey: fk, title: (str(o.title, 500) ?? '').trim() || url, url, tags: [...new Set(tags)], description: str(o.description, 2000) || undefined, notes: str(o.notes, 20000) || undefined, excluded: o.excluded === true ? true : undefined, createdAt: num(o.createdAt) } satisfies ImportBookmark);
  }
  if (report.dropped) report.warnings.push(`${report.dropped} registro(s) inválido(s) foram descartados.`);
  out.preferences = root.preferences;
  return out;
}
