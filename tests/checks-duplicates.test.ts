import { describe, it, expect } from 'vitest';
import type { Bookmark } from '@/core/types';
import { DEFAULT_NORMALIZE } from '@/core/utils/url';
import { findDuplicates, compareSets, mergeMetadata, sortGroups, similarity } from '@/modules/checks/duplicates';
import { resourceKindByUrl, resourceKindByContentType } from '@/modules/checks/resources';

let n = 0;
const bm = (url: string, o: Partial<Bookmark> = {}): Bookmark => ({ id: `b${++n}`, title: o.title ?? url, url, domain: new URL(url).hostname.replace(/^www\./, ''), folderId: 'f', tags: [], createdAt: 100 + n, updatedAt: 100, position: n, metadata: {}, ...o });

describe('duplicatas', () => {
  it('identica x normalizada', () => {
    const l = [bm('https://a.com/x'), bm('https://a.com/x'), bm('http://www.a.com/x#top'), bm('https://a.com/x?utm_source=z')];
    expect(findDuplicates(l, 'identical', DEFAULT_NORMALIZE)).toHaveLength(1);
    expect(findDuplicates(l, 'identical', DEFAULT_NORMALIZE)[0].bookmarks).toHaveLength(2);
    expect(findDuplicates(l, 'normalized', DEFAULT_NORMALIZE)[0].bookmarks).toHaveLength(4);
  });
  it('não remove parâmetros que mudam o conteúdo', () => {
    const l = [bm('https://a.com/v?id=1'), bm('https://a.com/v?id=2')];
    expect(findDuplicates(l, 'normalized', DEFAULT_NORMALIZE)).toHaveLength(0);
  });
  it('domínio e semelhante', () => {
    const l = [bm('https://a.com/post/hello-world'), bm('https://a.com/post/hello-world-2'), bm('https://a.com/zzzz'), bm('https://b.com/post/hello-world')];
    expect(findDuplicates(l, 'domain', DEFAULT_NORMALIZE)[0].bookmarks).toHaveLength(3);
    const s = findDuplicates(l, 'similar', DEFAULT_NORMALIZE, 80);
    expect(s).toHaveLength(1); expect(s[0].bookmarks).toHaveLength(2); expect(s[0].similarity).toBeGreaterThanOrEqual(80);
    expect(similarity('abc', 'abc')).toBe(100);
  });
  it('ordena grupos', () => {
    const g = findDuplicates([bm('https://a.com/1'), bm('https://a.com/1'), bm('https://b.com/1'), bm('https://b.com/1'), bm('https://b.com/1')], 'identical', DEFAULT_NORMALIZE);
    expect(sortGroups(g, 'most')[0].bookmarks).toHaveLength(3);
    expect(sortGroups(g, 'least')[0].bookmarks).toHaveLength(2);
  });
  it('mescla sem descartar nada', () => {
    const k = bm('https://a.com', { tags: ['x'], description: 'D1', notes: 'N1', createdAt: 50 });
    const o = bm('https://a.com', { tags: ['y'], description: 'D2', notes: 'N2', createdAt: 10, excluded: true });
    const m = mergeMetadata(k, [o]);
    expect(m.tags.sort()).toEqual(['x', 'y']); expect(m.description).toBe('D1');
    expect(m.notes).toContain('N1'); expect(m.notes).toContain('N2'); expect(m.notes).toContain('D2');
    expect(m.createdAt).toBe(10); expect(m.excluded).toBe(true);
  });
});

describe('comparar', () => {
  const A = [bm('https://a.com/x'), bm('https://a.com/y?q=1'), bm('https://only-a.com')];
  const B = [bm('http://www.a.com/x#h'), bm('https://a.com/y?q=2'), bm('https://only-b.com')];
  it('equivalentes', () => { const r = compareSets(A, B, 'equivalent', DEFAULT_NORMALIZE); expect(r.both).toHaveLength(1); expect(r.onlyA).toHaveLength(2); expect(r.onlyB).toHaveLength(2); });
  it('idênticos', () => { expect(compareSets(A, B, 'identical', DEFAULT_NORMALIZE).both).toHaveLength(0); });
  it('mesma página', () => { expect(compareSets(A, B, 'samePage', DEFAULT_NORMALIZE).both).toHaveLength(2); });
});

describe('assets', () => {
  it('por extensão e content-type', () => {
    expect(resourceKindByUrl('https://a.com/f/foto.PNG?x=1')).toBe('image');
    expect(resourceKindByUrl('https://a.com/pagina')).toBeNull();
    expect(resourceKindByContentType('application/pdf; x')).toBe('pdf');
    expect(resourceKindByContentType('text/html; charset=utf-8')).toBeNull();
  });
});
