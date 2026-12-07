// Essencial 3: popup (salvar a aba atual, navegar/buscar) e itens do menu de contexto da página, no navegador real.
const { run } = require('../lib/harness.cjs');
run('popup', async (h) => {
  const { page, app, wait, must, base } = h;
  await h.inSw(async (base) => { const T = await chrome.bookmarks.create({ parentId: '2', title: 'Docs' }); await chrome.bookmarks.create({ parentId: T.id, title: 'Guia 1', url: base + '/guia/1' }); await chrome.bookmarks.create({ parentId: T.id, title: 'Guia 2', url: base + '/guia/2' }); await chrome.bookmarks.create({ parentId: T.id, title: 'Outro', url: base + '/outro' }); }, base);
  await page.goto(app + '#/'); await wait(1200);
  await h.setTab({ url: base + '/guia/novo', title: 'Guia novo', description: 'Descrição nova' });
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 380, height: 560 }); pop.on('pageerror', (e) => h.errors.push('popup: ' + e.message));
  await pop.goto(h.popupUrl); await wait(1200);
  must(await pop.evaluate(() => document.querySelector('input').value) === 'Guia novo', 'popup preenche o título da aba');
  must(await pop.evaluate(() => document.documentElement.scrollWidth <= 380), 'popup sem rolagem horizontal');
  const dom = await h.rpc('popup.domainBookmarks', '127.0.0.1'); must((await pop.getByTestId('domain-count').innerText()) === `${dom.length} favoritos já salvos desse domínio.`, 'mensagem de domínio');
  must(await pop.getByRole('radio', { name: 'Captura da aba' }).getAttribute('aria-checked') === 'true', 'miniatura: captura por padrão');
  await pop.getByRole('radio', { name: 'Nenhuma' }).click(); const before = await h.rpc('bookmarks.count');
  await pop.getByRole('button', { name: 'Salvar favorito' }).click(); await wait(900);
  must(await h.rpc('bookmarks.count') === before + 1, 'salvar cria o favorito');
  must((await h.native()).some((s) => s.includes('Guia novo <' + base + '/guia/novo>')), 'favorito criado aparece no Chrome');
  // navegar e buscar
  await pop.reload(); await wait(800); await pop.getByRole('radio', { name: 'Navegar' }).click(); await wait(500);
  must((await pop.locator('.pop-row').allInnerTexts()).length > 0, 'navegar lista pastas');
  await pop.getByLabel('Buscar favoritos').fill('Outro'); await wait(700);
  must((await pop.locator('.pop-row').allInnerTexts()).some((t) => /Outro/.test(t)), 'busca acha o favorito');
  const n = h.ctx.pages().length; await pop.locator('.pop-row').first().click(); await wait(800); must(h.ctx.pages().length === n + 1, 'clicar abre em nova aba');
  // menu de contexto: criar o mesmo id falha com "duplicate" quando o item existe
  const exists = (id) => h.inSw((id) => new Promise((r) => chrome.contextMenus.create({ id, title: 'x' }, () => r(chrome.runtime.lastError?.message ?? 'criou'))), id);
  const web = await h.ctx.newPage(); await web.goto(base + '/ok'); await web.bringToFront(); await wait(1500);
  for (const id of ['fenix-pg-add', 'fenix-pg-manage', 'fenix-pg-domain']) must(/duplicate/i.test(await exists(id)), 'menu tem ' + id);
});
