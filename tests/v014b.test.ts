import { describe, expect, it } from 'vitest';
import { newestFirst } from '@/modules/checks/duplicates';
import type { Bookmark } from '@/core/types';

describe('cópias duplicadas', () => {
  it('newestFirst: do mais recente ao mais antigo, estável no empate, sem mutar a entrada', () => {
    const mk = (id: string, createdAt: number) => ({ id, createdAt }) as Bookmark;
    const input = [mk('b', 10), mk('c', 30), mk('a', 10), mk('d', 20)];
    expect(newestFirst(input).map((b) => b.id)).toEqual(['c', 'd', 'a', 'b']); expect(input.map((b) => b.id)).toEqual(['b', 'c', 'a', 'd']);
  });
});
