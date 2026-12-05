import type { Bookmark, Folder, Tag } from '@/core/types';

/**
 * Regra ÚNICA de "não verificar automaticamente", usada por todo job que percorre favoritos sozinho
 * (miniaturas em lote, verificador de links, og:image, futuras verificações).
 *  - favorito com `excluded`;
 *  - favorito dentro de pasta `excluded` (herança por toda a cadeia);
 *  - favorito com a tag de sistema `resources`, enquanto `skipAssets` estiver ligado.
 */
export function isExcluded(b: Bookmark, foldersById: ReadonlyMap<string, Folder>, tagsById: ReadonlyMap<string, Tag>, skipAssets: boolean): boolean {
  if (b.excluded) return true;
  if (skipAssets && b.tags.some((t) => tagsById.get(t)?.system === 'resources')) return true;
  const seen = new Set<string>();
  for (let f = foldersById.get(b.folderId); f && !seen.has(f.id); f = f.parentId ? foldersById.get(f.parentId) : undefined) {
    if (f.excluded) return true;
    seen.add(f.id);
  }
  return false;
}
