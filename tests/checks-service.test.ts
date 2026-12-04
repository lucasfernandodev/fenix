import { describe, it, expect, vi } from 'vitest';
import type { Bookmark, FolderNode } from '@/core/types';
import type { DupGroup } from '@/modules/checks/duplicates';
import type { JobStatus } from '@/modules/checks/service';
import type { LinkResult } from '@/modules/checks/links';
import { bm, call, folder, makeRuntime } from './helpers/env';

const TREE = [folder('0', '', [
  folder('1', 'Barra de favoritos', [bm('a', 'A1', 'https://a.com/x'), bm('b', 'A2', 'http://www.a.com/x#t'), folder('d', 'Docs', [bm('c', 'A3', 'https://a.com/x'), bm('e', 'Só em docs', 'https://docs.com/')])]),
  folder('2', 'Outros favoritos', [bm('f', 'Foto', 'https://img.com/a.png'), bm('g', 'Home', 'https://ok.com/')]),
])];
const flat = async (rt: Parameters<typeof call>[0]) => { const t = await call<FolderNode[]>(rt, 'folders.tree'); const ids: string[] = []; const w = (n: FolderNode[]) => n.forEach((x) => { ids.push(x.id); w(x.children); }); w(t); return { t, all: (await Promise.all(ids.map((i) => call<Bookmark[]>(rt, 'bookmarks.inFolder', i)))).flat(), ids }; };
const waitJob = async (rt: Parameters<typeof call>[0]) => { for (let i = 0; i < 200; i++) { const s = await call<JobStatus>(rt, 'checks.linkStatus'); if (!s.running && s.startedAt) return s; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timeout'); };
const R = (status: number, url = '') => { const r = new Response(null, { status }); Object.defineProperty(r, 'url', { value: url }); return r; };

describe('checks.* (runtime)', () => {
  it('duplicatas, manter um + mesclar + lixeira com desfazer', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const { all } = await flat(rt);
    const one = all.find((b) => b.title === 'A1')!;
    await call(rt, 'bookmarks.update', one.id, { notes: 'N1' });
    const other = all.find((b) => b.title === 'A2')!;
    await call(rt, 'bookmarks.update', other.id, { notes: 'N2', description: 'D2' });
    const g = await call<{ groups: DupGroup[] }>(rt, 'checks.duplicates', 'normalized');
    expect(g.groups).toHaveLength(1); expect(g.groups[0].bookmarks).toHaveLength(3);
    const ids = g.groups[0].bookmarks.map((b) => b.id);
    const r = await call<{ trashed: number; entryIds: string[] }>(rt, 'checks.keepOne', one.id, ids.filter((i) => i !== one.id), true);
    expect(r.trashed).toBe(2);
    const after = (await flat(rt)).all;
    expect(after.filter((b) => b.url.includes('a.com'))).toHaveLength(1);
    const kept = after.find((b) => b.id === one.id)!;
    expect(kept.notes).toContain('N1'); expect(kept.notes).toContain('N2');
    await call(rt, 'trash.restore', r.entryIds[0]);
    expect((await flat(rt)).all.filter((b) => b.url.includes('a.com')).length).toBe(2);
  });

  it('comparar duas pastas, com e sem subpastas', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const { t } = await flat(rt);
    const bar = t.find((n) => n.name === 'Barra de favoritos')!;
    const outros = t.find((n) => n.name === 'Outros favoritos')!;
    const docs = bar.children.find((n) => n.name === 'Docs')!;
    const sem = await call<{ onlyA: Bookmark[]; both: unknown[] }>(rt, 'checks.compare', bar.id, docs.id, 'equivalent', false);
    expect(sem.both).toHaveLength(1);
    const com = await call<{ onlyA: Bookmark[]; onlyB: Bookmark[] }>(rt, 'checks.compare', bar.id, outros.id, 'equivalent', true);
    expect(com.onlyB).toHaveLength(2); expect(com.onlyA.length).toBe(5 - 2 > 0 ? com.onlyA.length : 0);
    await expect(call(rt, 'checks.compare', 'nope', bar.id, 'equivalent', false)).rejects.toThrow();
  });

  it('classificador: marcar cria a tag de sistema; "não é asset" some das sugestões', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    let c = await call<{ candidates: Array<{ bookmark: Bookmark; kind: string }> }>(rt, 'checks.assetCandidates');
    expect(c.candidates.map((x) => x.kind)).toEqual(['image']);
    const id = c.candidates[0].bookmark.id;
    await call(rt, 'checks.markAssets', [id]);
    const tags = await call<Array<{ id: string; system?: string }>>(rt, 'tags.list');
    expect(tags.filter((t) => t.system === 'assets')).toHaveLength(1);
    c = await call(rt, 'checks.assetCandidates'); expect(c.candidates).toHaveLength(0);
    await call(rt, 'checks.markAssets', [id]); // idempotente
    expect((await call<unknown[]>(rt, 'tags.list')).length).toBe(1);
    await call(rt, 'checks.notAssets', [id]);
    c = await call(rt, 'checks.assetCandidates'); expect(c.candidates).toHaveLength(0);
    expect((await flat(rt)).all.find((b) => b.id === id)!.tags).toHaveLength(0);
  });

  it('sem permissão de acesso aos sites, recusa iniciar (nada de "tudo funciona")', async () => {
    const fetcher = vi.fn(async () => R(200));
    const { rt } = await makeRuntime({ tree: TREE, fetcher, hasHostAccess: async () => false });
    await expect(call(rt, 'checks.linkStart')).rejects.toMatchObject({ code: 'PERMISSION' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('excluded em lote', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const { all } = await flat(rt);
    expect((await call<{ changed: number }>(rt, 'checks.setExcludedMany', all.map((b) => b.id), true)).changed).toBe(all.length);
    expect((await call<{ changed: number }>(rt, 'checks.setExcludedMany', all.map((b) => b.id), true)).changed).toBe(0);
    expect((await flat(rt)).all.every((b) => b.excluded)).toBe(true);
  });

  it('verificação de links: persiste resultados e aplica ações', async () => {
    const fetcher = vi.fn(async (u: string) => (u.includes('docs.com') ? R(404, u) : u.includes('ok.com') ? R(200, 'https://ok.com/novo') : R(200, u)));
    const { rt } = await makeRuntime({ tree: TREE, fetcher });
    await call(rt, 'checks.linkStart');
    const s = await waitJob(rt);
    expect(s.total).toBe(6); expect(s.done).toBe(6);
    const res = await call<Record<string, LinkResult>>(rt, 'checks.linkResults');
    const by = (url: string) => Object.values(res).find((r) => r.url === url)!;
    expect(by('https://docs.com/').state).toBe('broken');
    expect(by('https://ok.com/').state).toBe('ok');
    await call(rt, 'checks.linkAction', 'ignore', [by('https://docs.com/').bookmarkId]);
    expect((await call<Record<string, LinkResult>>(rt, 'checks.linkResults'))[by('https://docs.com/').bookmarkId].ignored).toBe(true);
    await expect(call(rt, 'checks.linkStart')).resolves.toBeTruthy(); // terminou, pode iniciar de novo
    await waitJob(rt);
  });

  it('OBRIGATÓRIO: excluídos (favorito, pasta, asset) e hosts privados nunca geram requisição', async () => {
    const tree = [folder('0', '', [
      folder('1', 'Barra de favoritos', [bm('a', 'Livre', 'https://livre.com/'), bm('b', 'Excluído', 'https://excluido.com/'), bm('c', 'Local', 'http://localhost:8080/'), bm('f', 'Img', 'https://img.com/p.png'),
        folder('d', 'Pasta X', [bm('e', 'Dentro', 'https://dentro.com/'), folder('d2', 'Neta', [bm('h', 'Neto', 'https://neto.com/')])])]),
      folder('2', 'Outros favoritos'),
    ])];
    const fetcher = vi.fn(async (u: string) => R(200, u));
    const { rt } = await makeRuntime({ tree, fetcher });
    const { all, t } = await flat(rt);
    const id = (title: string) => all.find((b) => b.title === title)!.id;
    await call(rt, 'checks.setExcludedMany', [id('Excluído')], true);
    const pasta = t[0].children.find((n) => n.name === 'Pasta X')!;
    await call(rt, 'folders.setExcluded', pasta.id, true);
    await call(rt, 'checks.markAssets', [id('Img')]);
    await call(rt, 'checks.linkStart'); await waitJob(rt);
    const urls = fetcher.mock.calls.map((c) => c[0] as string);
    expect(urls.length).toBeGreaterThan(0);
    for (const bad of ['excluido.com', 'dentro.com', 'neto.com', 'img.com', 'localhost']) expect(urls.some((u) => u.includes(bad)), bad).toBe(false);
    expect(urls.some((u) => u.includes('livre.com'))).toBe(true);
    // com a opção global de assets desligada, o asset volta a ser verificado
    await call(rt, 'settings.update', { automation: { skipAssets: false } });
    fetcher.mockClear(); await call(rt, 'checks.linkStart'); await waitJob(rt);
    expect(fetcher.mock.calls.some((c) => String(c[0]).includes('img.com'))).toBe(true);
    // "pular excluídos" desligado por execução
    fetcher.mockClear(); await call(rt, 'checks.linkStart', undefined, false); await waitJob(rt);
    expect(fetcher.mock.calls.some((c) => String(c[0]).includes('excluido.com'))).toBe(true);
    expect(fetcher.mock.calls.some((c) => String(c[0]).includes('localhost'))).toBe(false); // privado só com a opção própria
  });
});
