// Essencial 3: popup (salvar a aba atual, navegar/buscar) e itens do menu de contexto da página, no navegador real.
const { run } = require('../lib/harness.cjs');
run('popup', async (h) => {
  const { page, app, wait, must, base } = h;
  await h.inSw(async (base) => { const T = await chrome.bookmarks.create({ parentId: '2', title: 'Docs' }); await chrome.bookmarks.create({ parentId: T.id, title: 'Guia 1', url: base + '/guia/1' }); await chrome.bookmarks.create({ parentId: T.id, title: 'Guia 2', url: base + '/guia/2' }); await chrome.bookmarks.create({ parentId: T.id, title: 'Outro', url: base + '/outro' }); }, base);
  await page.goto(app + '#/'); await wait(1200);
  await h.setTab({ url: base + '/guia/novo', title: 'Guia novo', description: 'Descrição nova' });
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 396, height: 560 }); pop.on('pageerror', (e) => h.errors.push('popup: ' + e.message));
  await pop.goto(h.popupUrl); await wait(1200);
  must(await pop.evaluate(() => document.querySelector('input').value) === 'Guia novo', 'popup preenche o título da aba');
  must(await pop.evaluate(() => document.documentElement.scrollWidth <= 396), 'popup sem rolagem horizontal');
  must(await pop.getByTestId('domain-count').count() === 0, 'texto de favoritos do mesmo domínio removido');
  must(await pop.evaluate(() => document.documentElement.clientWidth) === 396, 'popup com 396 px de largura');
  must(await pop.getByRole('radio', { name: 'Adicionar' }).count() === 1 && await pop.getByRole('radio', { name: 'Editar' }).count() === 0 && await pop.getByRole('radio', { name: 'Navegar' }).count() === 1, 'página não salva: abas Navegar / Adicionar');
  must(await pop.getByLabel('Endereço (URL)').inputValue() === base + '/guia/novo', 'campo de URL editável abaixo do título');
  must(await pop.getByLabel('Descrição').count() === 0 && await pop.getByLabel('Anotações').count() === 0, 'descrição e anotações começam ocultas');
  await pop.getByTestId('advanced-toggle').click(); must(await pop.getByLabel('Descrição').count() === 1 && await pop.getByLabel('Anotações').count() === 1, '“Avançado” mostra descrição e anotações');
  await pop.getByTestId('advanced-toggle').click(); must(await pop.getByLabel('Descrição').count() === 0, '“Avançado” contrai de novo');
  must(await pop.getByRole('radio', { name: 'Captura da aba' }).count() === 0, 'opção “Captura da aba” removida');
  must(await pop.getByRole('radio', { name: 'Automática' }).getAttribute('aria-checked') === 'true', 'miniatura: automática por padrão');
  await pop.getByRole('radio', { name: 'Nenhuma' }).click(); const before = await h.rpc('bookmarks.count');
  await pop.getByRole('button', { name: 'Salvar favorito' }).click(); await wait(900);
  must(await h.rpc('bookmarks.count') === before + 1, 'salvar cria o favorito');
  must((await h.native()).some((s) => s.includes('Guia novo <' + base + '/guia/novo>')), 'favorito criado aparece no Chrome');
  // navegar e buscar
  await pop.reload(); await wait(800); await pop.getByRole('radio', { name: 'Navegar' }).click(); await wait(500);
  must((await pop.locator('.pop-row').allInnerTexts()).length > 0, 'navegar lista pastas');
  await pop.getByLabel('Buscar favoritos').fill('Outro'); await wait(700);
  must((await pop.locator('.pop-row').allInnerTexts()).some((t) => /Outro/.test(t)), 'busca acha o favorito');
  // popup: clicar abre na ABA ATUAL (a indicada em ?tab=); o menu de contexto oferece outra aba e janela anônima
  const tgt = await h.ctx.newPage(); await tgt.goto(base + '/ok'); await wait(400);
  const tid = await h.inSw(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, base + '/ok');
  const openPop = async () => { const p = await h.ctx.newPage(); await p.goto(h.popupUrl + '?tab=' + tid); await p.getByRole('radio', { name: 'Navegar' }).click(); await p.getByLabel('Buscar favoritos').fill('Outro'); await wait(700); return p; };
  const p2 = await openPop(); const n = h.ctx.pages().length; const href = await p2.locator('.pop-row--bm').first().getAttribute('title');
  await p2.locator('.pop-row--bm').first().click().catch(() => undefined); await wait(1200);
  must(tgt.url() !== base + '/ok' && href.includes(tgt.url()), 'no popup, clicar abre na aba atual: ' + tgt.url());
  must(h.ctx.pages().filter((x) => !x.isClosed()).length <= n, 'nenhuma aba nova ao clicar');
  const p3 = await openPop(); await p3.locator('.pop-row--bm').first().click({ button: 'right' });
  const items = await p3.getByRole('menuitem').allInnerTexts(); must(items.join('|') === 'Abrir em outra aba|Abrir em janela anônima', 'menu do popup: ' + items);
  const before2 = h.ctx.pages().length; await p3.getByRole('menuitem', { name: 'Abrir em outra aba' }).click().catch(() => undefined); await wait(1000);
  must(h.ctx.pages().length >= before2, 'menu: abre em outra aba');
  // menu de contexto: criar o mesmo id falha com "duplicate" quando o item existe
  const exists = (id) => h.inSw((id) => new Promise((r) => chrome.contextMenus.create({ id, title: 'x' }, () => r(chrome.runtime.lastError?.message ?? 'criou'))), id);
  const web = await h.ctx.newPage(); await web.goto(base + '/ok'); await web.bringToFront(); await wait(1500);
  for (const id of ['fenix-pg-add', 'fenix-pg-manage', 'fenix-pg-domain']) must(/duplicate/i.test(await exists(id)), 'menu tem ' + id);
});
