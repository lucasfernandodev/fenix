import type { Folder } from './types';

/** Caminho legível da pasta (do topo até ela). Identificador salvo nas configurações dos carrosséis; nomes com " / " ficam ambíguos de propósito. */
export const PATH_SEP = ' / ';
export function pathOf(f: Folder, byId: Map<string, Folder>): string[] {
  const out: string[] = []; const seen = new Set<string>();
  for (let p: Folder | undefined = f; p && !seen.has(p.id); p = p.parentId ? byId.get(p.parentId) : undefined) { seen.add(p.id); out.unshift(p.name); }
  return out;
}
export const joinPath = (p: string[]): string => p.join(PATH_SEP);
