/** Formato comum a tudo que se importa (backup JSON e HTML): o aplicador só conhece isto. Dados não confiáveis já saneados. */
/** `order`: posição do item entre os irmãos (pastas e favoritos juntos), para respeitar a ordem do arquivo. */
export interface ImportFolder { key: string; order: number; parentKey: string | null; name: string; /** id nativo da raiz do Chrome ('1','2','3') quando é uma raiz */ root?: string; toolbar?: boolean; excluded?: boolean; createdAt?: number }
export interface ImportBookmark { order: number; folderKey: string; title: string; url: string; tags: string[]; description?: string; notes?: string; excluded?: boolean; createdAt?: number }
export interface ImportTag { name: string; color: string; description?: string }
export interface Report { errors: string[]; warnings: string[]; partial: boolean; dropped: number }
export interface ParsedImport { kind: 'backup' | 'html'; folders: ImportFolder[]; bookmarks: ImportBookmark[]; tags: ImportTag[]; preferences?: unknown; report: Report }
export const emptyReport = (): Report => ({ errors: [], warnings: [], partial: false, dropped: 0 });
export type Strategy = 'skip' | 'merge' | 'update' | 'all';

/** Compara "a.b.c" numéricos. */
export function cmpVersion(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0), pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}
