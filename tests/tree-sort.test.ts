import { describe, expect, it } from 'vitest';
import { sortTree } from '@/pages/manager/location';
import type { FolderNode } from '@/core/types';

const n = (name: string, o: Partial<FolderNode> = {}, children: FolderNode[] = []): FolderNode =>
  ({ id: name, name, parentId: null, position: 0, createdAt: 100, updatedAt: 100, metadata: {}, bookmarkCount: 0, totalCount: 0, children, ...o });

describe('sortTree (ui.folderSort)', () => {
  const tree = [n('b', { createdAt: 3, updatedAt: 1, totalCount: 5 }, [n('z', { totalCount: 1 }), n('a', { totalCount: 9 })]), n('á', { createdAt: 1, updatedAt: 9, totalCount: 2 }), n('c', { createdAt: 2, updatedAt: 5, totalCount: 9 })];
  const names = (t: FolderNode[]) => t.map((x) => x.name);
  it('default mantém a ordem e não copia', () => { expect(sortTree(tree, 'default')).toBe(tree); });
  it('alpha ignora acento e ordena os filhos também', () => {
    const s = sortTree(tree, 'alpha'); expect(names(s)).toEqual(['á', 'b', 'c']); expect(names(s[1].children)).toEqual(['a', 'z']);
  });
  it('recent, oldest e count', () => {
    expect(names(sortTree(tree, 'recent'))).toEqual(['á', 'c', 'b']);
    expect(names(sortTree(tree, 'oldest'))).toEqual(['á', 'c', 'b']);
    expect(names(sortTree(tree, 'count'))).toEqual(['c', 'b', 'á']);
  });
  it('não altera a árvore original', () => { sortTree(tree, 'alpha'); expect(names(tree)).toEqual(['b', 'á', 'c']); });
});
