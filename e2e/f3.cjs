// Verificação em Chromium real da busca (F3), agora no campo da Homepage (0.5.1+): recentes, detalhes/relacionados, :h/:g/:d, atalhos.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const http = require('node:http'), fs = require('node:fs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e');
const GRANT = process.argv.includes('--history');
if (GRANT) { const m = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); m.permissions.push('history'); fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(m)); }
(async () => {
  const errors = [], out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>Pagina ${q.url}</title><h1>x</h1>`); }).listen(0); const port = srv.address().port;
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 800 } });
  out.routed = []; await ctx.route(/^https:\/\/(www\.google\.com|duckduckgo\.com)\//, (r) => { out.routed.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }); });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f3-${n}.png` });
  await sw.evaluate(async () => {
    const mk = (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, url: u });
    const L = await chrome.bookmarks.create({ parentId: '1', title: 'Leitura' });
    await mk(L.id, 'Guia de React Hooks', 'https://react.dev/learn/hooks'); await mk(L.id, 'Referência da API', 'https://react.dev/reference'); await mk('1', 'Receita de ação', 'https://cozinha.example.com/acao');
    await mk('1', 'Vitest docs', 'https://vitest.dev/guide');
  });
  await page.goto(app + '#/manager'); await wait(1200);
  await rpc('tags.create', 'Programação', '#7ee0a8');
  const tags = await rpc('tags.list'); const bms = await rpc('bookmarks.find', { query: 'react' });
  await rpc('tags.apply', bms.map((b) => b.id), [tags.find((t) => t.name === 'Programação').id]);
  await wait(500);
  // atalho "/" a partir do Gerenciar
  await page.locator('body').click({ position: { x: 5, y: 400 } }); await page.keyboard.press('/'); await wait(500);
  out.slashGoesToHome = !page.url().includes('#/manager'); out.navHasBusca = /Busca/.test(await page.locator('header, nav').first().innerText()); out.focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  await page.goto(app + '#/manager'); await wait(500); await page.keyboard.press('Control+k'); await wait(400); out.ctrlK = !page.url().includes('#/manager'); out.ctrlKFocused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  const box = page.getByRole('searchbox');
  await page.goto(app + '#/search'); await wait(600); out.oldRouteHasSearch = await box.count(); out.oldRouteResultsGrid = await page.locator('.results-grid').count();
  out.clearButtons = await page.getByRole('button', { name: 'Limpar busca' }).count();
  // curto: não busca automático
  await box.fill('re'); await wait(600); out.shortHint = await page.locator('.search-hint').innerText(); out.shortResults = await page.locator('.results-grid').count();
  await box.press('Enter'); await wait(700); out.enterShort = await page.locator('.results-grid .ccard-title').allInnerTexts();
  // 3+ chars automático; acentos
  await box.fill('acao'); await wait(900); out.accent = await page.locator('.results-grid .ccard-title').allInnerTexts();
  await box.fill('react'); await wait(900); out.react = await page.locator('.results-grid .ccard-title').allInnerTexts();
  out.count = await page.locator('.results-head [role=status]').first().innerText(); out.resultsHead = await page.locator('.results-head').innerText().then((t) => t.replace(/\n+/g, ' | '));
  await box.fill('tag:programacao pasta:leitura dominio:react.dev'); await wait(900); out.filters = await page.locator('.results-grid .ccard-title').allInnerTexts();
  await shot('results');
  await box.fill('tag:naoexiste'); await wait(900); out.warning = await page.locator('.search-hint').innerText();
  // clear único
  await box.fill('vitest'); await wait(900); out.clearButtonsWithText = await page.getByRole('button', { name: 'Limpar busca' }).count(); out.clearField = await page.getByRole('button', { name: 'Limpar campo' }).count();
  // detalhes + relacionados
  await box.fill('react'); await wait(900);
  await page.locator('.results-grid .ccard', { hasText: 'Guia de React Hooks' }).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Detalhes e relacionados' }).click(); await wait(600);
  out.details = (await page.locator('.details').innerText()).replace(/\n+/g, ' | ');
  out.related = await page.locator('.related-item').allInnerTexts().then((a) => a.map((s) => s.replace(/\n+/g, ' ')));
  await shot('details');
  const modal = await page.locator('.modal').boundingBox(); out.detailsGeo = { x: Math.round(modal.x), w: Math.round(modal.width), h: Math.round(modal.height) };
  await page.getByRole('button', { name: 'Editar', exact: true }).click(); await page.getByLabel('Título').fill('Guia Hooks (editado)'); await page.getByRole('button', { name: 'Salvar' }).click(); await wait(900);
  out.afterEdit = await page.locator('.results-grid .ccard-title').allInnerTexts();
  out.chromeEdit = await sw.evaluate(async () => (await chrome.bookmarks.search({ title: 'Guia Hooks (editado)' })).length);
  // excluir a partir da busca
  await page.locator('.results-grid .ccard', { hasText: 'Referência' }).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Excluir' }).click(); await wait(500); if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click(); await wait(900); out.deleteToast = await page.locator('.toast').last().innerText().catch(() => null);
  out.afterDelete = await page.locator('.results-grid .ccard-title').allInnerTexts();
  // recentes
  await box.fill(''); await wait(600); out.recents = await page.locator('.list-row .recent-link').allInnerTexts(); await shot('recent');
  await page.locator('.recent-link', { hasText: 'react' }).first().click(); await wait(800); out.recentClick = await box.inputValue();
  await box.fill(''); await wait(400);
  await page.getByRole('button', { name: /Remover “react”/ }).click(); await wait(500); out.afterRemoveRecent = await page.locator('.list-row .recent-link').allInnerTexts();
  await page.getByRole('button', { name: 'Limpar', exact: true }).click(); await wait(500); out.afterClearRecent = await page.locator('.list-row .recent-link').count();
  // :g abre nova aba
  await box.fill(':g café com leite'); out.gHint = await page.locator('.search-hint').innerText(); out.gLocalPane = await page.locator('.results-grid').count();
  const [np] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), box.press('Enter')]);
  out.gUrl = np ? np.url() : null; if (np) await np.close().catch(() => undefined);
  await box.fill(':d vitest'); const [np2] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), box.press('Enter')]); out.dUrl = np2 ? np2.url() : null; if (np2) await np2.close().catch(() => undefined);
  // :h
  if (GRANT) {
    for (const p of ['/vitest-guide', '/vitest-api', '/outra']) { const h = await ctx.newPage(); await h.goto(`http://localhost:${port}${p}`); await h.close(); }
    const h2 = await ctx.newPage(); await h2.goto(`http://localhost:${port}/vitest-guide`); await h2.close();
    await page.bringToFront(); await box.fill(':h vitest'); await wait(1200);
    out.hist = await page.locator('.hist-item').allInnerTexts().then((a) => a.map((s) => s.replace(/\n+/g, ' ')));
    await box.press('ArrowDown'); await box.press('ArrowDown'); out.histCursor = await page.locator('.hist li[data-cursor]').count();
    await shot('history');
    const [hp] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), box.press('Enter')]); out.histOpen = hp ? hp.url() : null; if (hp) await hp.close().catch(() => undefined);
  } else {
    await box.fill(':h vitest'); await wait(1200); out.histNoPermission = await page.locator('.empty, [class*=empty]').first().innerText().catch(() => null); await shot('history-permission');
  }
  // configurações da busca
  await page.goto(app + '#/settings/search'); await wait(800); await shot('settings-search');
  out.settingsText = (await page.locator('main').innerText()).slice(0, 300).replace(/\n+/g, ' | ');
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  console.log(JSON.stringify(out, null, 1)); console.log('pageerrors', JSON.stringify(errors));
  await ctx.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
