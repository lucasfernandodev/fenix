import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { BackupInfo, BackupRow } from '@/core/types';
import { withTx } from '@/database/db';
import { backupsRepo } from '@/database/repositories';

export const DAY_MS = 86_400_000;
/** Soma de verificação simples (FNV-1a 32 bits): detecta corrupção acidental, não é segurança. */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export function countsOf(text: string): BackupRow['counts'] {
  try { const d = (JSON.parse(text) as { data?: Record<string, unknown> }).data ?? {}; const n = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]).length : 0); return { folders: n('folders'), bookmarks: n('bookmarks'), tags: n('tags') }; } catch { return { folders: 0, bookmarks: 0, tags: 0 }; }
}

const info = (r: BackupRow): BackupInfo => ({ id: r.id, createdAt: r.createdAt, reason: r.reason, counts: r.counts, size: r.size, checksum: r.checksum });

/** Backups guardados no banco. O conteúdo é o mesmo arquivo exportável; nada aqui toca em favoritos. */
export class BackupStore {
  constructor(private now: () => number) {}

  async list(): Promise<BackupInfo[]> { return (await backupsRepo.projectAll(info)).sort((a, b) => b.createdAt - a.createdAt); }

  async add(text: string, reason: BackupRow['reason']): Promise<BackupInfo> {
    const row: BackupRow = { id: newId(), createdAt: this.now(), reason, counts: countsOf(text), size: text.length, checksum: checksum(text), text };
    await withTx(['backups'], 'readwrite', (tx) => backupsRepo.put(tx, row));
    return info(row);
  }
  async text(id: string): Promise<string> {
    const r = await backupsRepo.get(String(id));
    if (!r) throw new AppError('NOT_FOUND', 'Backup não encontrado.');
    return r.text;
  }
  async remove(id: string): Promise<void> { await withTx(['backups'], 'readwrite', (tx) => backupsRepo.delete(tx, String(id))); }

  /** Confere leitura, conteúdo (JSON do Fenix), contagens e soma de verificação. Nunca altera nada. */
  async verify(id: string): Promise<{ ok: boolean; problems: string[] }> {
    const r = await backupsRepo.get(String(id));
    if (!r) throw new AppError('NOT_FOUND', 'Backup não encontrado.');
    const problems: string[] = [];
    if (checksum(r.text) !== r.checksum) problems.push('A soma de verificação não confere: o conteúdo foi alterado ou corrompido.');
    let root: { format?: unknown; data?: unknown } | null = null;
    try { root = JSON.parse(r.text); } catch { problems.push('O conteúdo não é um JSON legível.'); }
    if (root) {
      if (root.format !== 'fenix-backup') problems.push('O conteúdo não é um backup do Fenix.');
      const c = countsOf(r.text);
      if (c.folders !== r.counts.folders || c.bookmarks !== r.counts.bookmarks || c.tags !== r.counts.tags) problems.push(`As contagens não conferem (guardado ${r.counts.bookmarks} favoritos, encontrado ${c.bookmarks}).`);
    }
    return { ok: problems.length === 0, problems };
  }

  /** Remove os mais antigos (automáticos e "antes de importar") além de `keep`. Backups manuais nunca são apagados sozinhos. */
  async prune(keep: number): Promise<number> {
    const auto = (await this.list()).filter((b) => b.reason !== 'manual');
    const extra = auto.slice(Math.max(1, keep));
    for (const b of extra) await this.remove(b.id);
    return extra.length;
  }
}
