// Essencial 1: Chrome ⇄ Fenix de verdade — criar/editar/excluir pela interface reflete nos favoritos nativos, e o inverso; lixeira e desfazer.
const { run, expandAll } = require('../lib/harness.cjs');
run('sync', async (h) => {
  const { page, app, wait, must } = h;
  await h.inSw(async () => { const f = await chrome.bookmarks.create({ parentId: '1', title: 'Estudos' }); await chrome.bookmarks.create({ parentId: f.id, title: 'MDN', url: 'https://developer.mozilla.org/' }); await chrome.bookmarks.create({ parentId: '1', title: 'Outra' }); });
  await page.goto(app + '#/manager'); await wait(1000); await h.rpc('settings.update', { manager: { viewMode: 'list' } }); await page.reload(); await wait(1000); await expandAll(page);
  await page.locator('.tree-row', { hasText: 'Estudos' }).click(); await wait(400);
  // criar pela interface → nativo
  await page.getByRole('button', { name: 'Favorito' }).first().click();
  await page.getByLabel('Endereço').fill('https://novo.example.com/p'); await page.getByLabel('Título').fill('Novo site');
  const m = await page.evaluate(() => { const r = document.querySelector('.modal').getBoundingClientRect(); return { l: r.x, r: innerWidth - r.right, b: innerHeight - r.bottom, t: r.y }; });
  must(m.l > 0 && m.r > 0 && m.t >= 0 && m.b >= 0, 'diálogo cabe na janela');
  await page.getByRole('button', { name: 'Salvar' }).click(); await wait(800);
  must((await h.native()).some((s) => s.endsWith('Estudos/Novo site <https://novo.example.com/p>')), 'criar na interface cria no Chrome');
  // editar → nativo
  await page.getByRole('button', { name: 'Editar Novo site' }).click(); await page.getByLabel('Título').fill('Site renomeado'); await page.getByRole('button', { name: 'Salvar' }).click(); await wait(800);
  must((await h.native()).some((s) => s.includes('Estudos/Site renomeado')), 'editar reflete no Chrome');
  // Chrome → Fenix
  await h.inSw(async () => { const [f] = await chrome.bookmarks.search({ title: 'Estudos' }); await chrome.bookmarks.create({ parentId: f.id, title: 'Veio do Chrome', url: 'https://chrome.example.com/' }); });
  await wait(2500); const ts = await page.locator('.bm-title').allInnerTexts(); h.out.ts = ts; must(ts.includes('Veio do Chrome'), 'favorito criado no Chrome aparece no Fenix');
  // excluir + desfazer
  await page.getByRole('button', { name: 'Excluir Veio do Chrome' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click(); await wait(900);
  must(!(await h.native()).some((s) => s.includes('Veio do Chrome')), 'excluir remove do Chrome');
  await page.getByRole('button', { name: 'Desfazer' }).last().click(); await wait(1200);
  must((await h.native()).some((s) => s.includes('Veio do Chrome')), 'desfazer restaura no Chrome');
  // excluído no Chrome → lixeira → restaurar
  await h.inSw(async () => { const [n] = await chrome.bookmarks.search({ title: 'MDN' }); await chrome.bookmarks.remove(n.id); }); await wait(1500);
  await page.goto(app + '#/trash'); await wait(800);
  must((await page.locator('.list-row').allInnerTexts()).join().includes('MDN'), 'excluído no Chrome vai para a lixeira');
  await page.getByRole('button', { name: 'Restaurar' }).first().click(); await wait(1200);
  must((await h.native()).some((s) => s.includes('MDN')), 'restaurar da lixeira recria no Chrome');
});
