import { describe, expect, it } from 'vitest';
import { call, makeRuntime } from './helpers/env';
import { FakeBookmarks, flush } from './helpers/fake-chrome';
import type { NativeNode } from '@/integrations/chrome-bookmarks/adapter';
import type { FolderNode } from '@/core/types';

/** Orçamentos folgados (3× o medido em máquina lenta): servem para pegar regressões grandes, não para microbenchmark. */
const N = 20_000, FOLDERS = 400;
const t = async <T>(label: string, fn: () => Promise<T>, budgetMs: number, log: string[]): Promise<T> => {
  const s = performance.now(); const r = await fn(); const ms = performance.now() - s;
  log.push(`${label}: ${ms.toFixed(0)} ms (orçamento ${budgetMs})`); expect(ms, label).toBeLessThan(budgetMs); return r;
};

describe('desempenho com 20 mil favoritos', () => {
  it('inicialização, árvore, busca, duplicatas e listagem', async () => {
    const log: string[] = [];
    const fake = new FakeBookmarks();
    const folders: NativeNode[] = Array.from({ length: FOLDERS }, (_, f) => ({
      id: `f${f}`, title: `Pasta ${f}`, children: Array.from({ length: N / FOLDERS }, (_, i) => ({ id: `b${f}-${i}`, title: `Favorito ${f}-${i} ${i % 7 === 0 ? 'react hooks' : 'texto'}`, url: `https://site${f % 50}.example.com/p/${f}/${i}${i % 40 === 0 ? '' : ''}` })),
    }));
    // as duplicatas: repete a mesma URL em pastas diferentes para 1 a cada 40
    const dupUrl = 'https://dup.example.com/x';
    folders.forEach((f, i) => { if (i < 20) (f.children as NativeNode[])[0].url = dupUrl; });
    const { seed } = await import('./helpers/env');
    await seed(fake, [{ id: '0', title: '', children: [{ id: '1', title: 'Barra', children: folders }, { id: '2', title: 'Outros', children: [] }] }]);
    await flush(5);
    const { rt } = await makeRuntime({ fake, listen: false, fresh: true });
    await t('1ª chamada (inicializa e reconcilia 20 mil)', () => call<FolderNode[]>(rt, 'folders.tree'), 20_000, log);
    await t('folders.tree (pronto)', () => call<FolderNode[]>(rt, 'folders.tree'), 1_500, log);
    const fid = (await call<FolderNode[]>(rt, 'folders.tree'))[0].children[3].id;
    await t('bookmarks.inFolder (50 itens)', () => call(rt, 'bookmarks.inFolder', fid), 500, log);
    await t('bookmarks.count', () => call(rt, 'bookmarks.count'), 500, log);
    const r1 = await t('busca (monta índice)', () => call<{ total: number }>(rt, 'search.run', 'react hooks'), 5_000, log);
    expect(r1.total).toBeGreaterThan(2000);
    await t('busca (índice pronto)', () => call(rt, 'search.run', 'favorito 12-3'), 300, log);
    await t('duplicatas (normalizada)', () => call<{ groups: unknown[] }>(rt, 'checks.duplicates', 'normalized'), 5_000, log);
    console.log('\n' + log.join('\n'));
  }, 120_000);
});
