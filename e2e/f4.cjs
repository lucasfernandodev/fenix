// Verificação em Chromium real da F4 (Homepage). Com --topsites o manifesto de teste declara a permissão.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e');
const TOP = process.argv.includes('--topsites');
if (TOP) { const m = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); m.permissions.push('topSites'); fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(m)); }
(async () => {
  const errors = [], out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 800 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f4-${TOP ? 't-' : ''}${n}.png` });
  await sw.evaluate(async () => {
    const mk = (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, url: u });
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Dev' }); const B = await chrome.bookmarks.create({ parentId: '1', title: 'Leitura' });
    for (let i = 1; i <= 5; i++) await mk(A.id, 'Dev ' + i, `https://dev${i}.example.com/p`);
    for (let i = 1; i <= 3; i++) await mk(B.id, 'Ler ' + i, `https://ler${i}.example.com/p`);
    await chrome.bookmarks.create({ parentId: A.id, title: 'SubDev' });
  });
  await page.goto(app + '#/'); await wait(1200);
  // campo central
  const sb = await page.locator('.search-view--hero .searchbar').boundingBox(); const vh = 800;
  out.searchCenter = { yPct: Math.round(((sb.y + sb.height / 2) / vh) * 100), xCenter: Math.round(sb.x + sb.width / 2) };
  out.noCarouselsEmpty = await page.getByText('Nenhum carrossel ainda').count();
  await shot('empty');
  // adiciona 2 carrosséis via picker
  for (const name of ['Dev', 'Leitura']) {
    await page.getByRole('button', { name: 'Adicionar carrossel' }).first().click(); await wait(400);
    await page.locator('.modal').getByText(name, { exact: true }).first().click();
    await page.getByRole('button', { name: 'Usar esta pasta' }).click(); await wait(800);
  }
  out.carousels = await page.locator('.car .car-title').allInnerTexts();
  out.devCards = await page.locator('.car').first().locator('.ccard').count();
  await shot('carousels');
  // menu: layout no topo, rolagem/portal
  await page.getByRole('button', { name: /Opções do carrossel Dev/ }).click(); await wait(300);
  const menu = await page.locator('.menu').boundingBox(); out.menu = { inViewport: menu.y >= 0 && menu.y + menu.height <= 800, h: Math.round(menu.height), firstGroup: await page.locator('.menu-group').first().innerText() };
  await page.getByRole('menuitem', { name: 'Compacto' }).click().catch(async () => { await page.getByText('Compacto').click(); }); await wait(600);
  out.layout = await page.locator('.car').first().getAttribute('data-layout');
  await page.keyboard.press('Escape');
  // quantidade visível
  await page.getByRole('button', { name: /Opções do carrossel Dev/ }).click(); await page.getByRole('menuitem', { name: 'Quantidade visível' }).click(); await page.getByRole('menuitemradio', { name: '2', exact: true }).click(); await wait(600);
  out.visibleWidth = await page.locator('.car').first().locator('.ccard').first().evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await page.keyboard.press('Escape');
  // ordenar A–Z
  await page.getByRole('button', { name: /Opções do carrossel Dev/ }).click(); await page.getByRole('menuitem', { name: 'Ordenar' }).click(); await page.getByRole('menuitemradio', { name: 'A–Z' }).click(); await wait(600); await page.keyboard.press('Escape');
  out.sorted = await page.locator('.car').first().locator('.ccard-title').allInnerTexts();
  // contexto: Ver local do favorito
  await page.locator('.car').first().locator('.ccard:not(.ccard--folder)').first().click({ button: 'right' }); await wait(300);
  out.ctxItems = await page.locator('.menu [role=menuitem]').allInnerTexts();
  await page.getByRole('menuitem', { name: 'Ver local do favorito' }).click(); await wait(900);
  out.verLocal = { url: page.url().includes('#/manager?folder='), crumb: await page.locator('.crumb').allInnerTexts() };
  await page.goBack(); await wait(900);
  // drag entre carrosséis (mover Dev 1 para Leitura)
  const src = page.locator('.car').first().locator('.ccard:not(.ccard--folder)').first(); const srcTitle = await src.locator('.ccard-title').innerText();
  await src.dragTo(page.locator('.car').nth(1).locator('.car-head')); await wait(1000);
  out.dragMoved = { title: srcTitle, inLeitura: (await page.locator('.car').nth(1).locator('.ccard-title').allInnerTexts()).includes(srcTitle), chrome: await sw.evaluate(async (t) => { const r = await chrome.bookmarks.search({ title: t }); const p = await chrome.bookmarks.get(r[0].parentId); return p[0].title; }, srcTitle) };
  // reordenar carrosséis arrastando o cabeçalho
  await page.locator('.car').nth(1).locator('.car-grip').dragTo(page.locator('.car').first().locator('.car-head')); await wait(900);
  out.reordered = await page.locator('.car .car-title').allInnerTexts();
  // ocultar / mostrar
  await page.getByRole('button', { name: /Opções do carrossel Leitura/ }).click(); out.topLevelHideRemove = await page.getByRole('menuitem', { name: /carrossel$/ }).allInnerTexts(); await page.getByRole('menuitem', { name: 'Ocultar carrossel' }).click(); await wait(600);
  out.hiddenShowsBtn = await page.locator('.car[data-hidden] button', { hasText: 'Mostrar' }).count();
  await page.locator('.car[data-hidden] button', { hasText: 'Mostrar' }).click(); await wait(500);
  // seleção + barra flutuante
  await page.locator('.ccard-check input').first().check(); await wait(300); out.selbar = await page.locator('.selbar--float').innerText();
  await shot('selected'); await page.getByRole('button', { name: 'Limpar' }).click();
  // sem "Busca" no menu; tile com títulos longos não estoura
  out.nav = await page.locator('.nav-btn').allInnerTexts();
  await sw.evaluate(async () => { const r = await chrome.bookmarks.search({ title: 'Ler 1' }); await chrome.bookmarks.create({ parentId: r[0].parentId, title: 'Um título extremamente comprido que precisa quebrar em várias linhas dentro do cartão lado a lado', url: 'https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.example.com/' }); });
  await wait(700);
  await page.getByRole('button', { name: /Opções do carrossel Leitura/ }).click(); await page.getByRole('menuitem', { name: 'Aparência' }).isVisible(); await page.getByRole('menuitemradio', { name: 'Lado a lado' }).click(); await wait(600); await page.keyboard.press('Escape');
  out.tile = await page.locator('.car[data-layout=tile] .ccard:not(.ccard--folder)').evaluateAll((els) => els.map((e) => { const c = e.getBoundingClientRect(), m = e.querySelector('.ccard-main'); const t = e.querySelector('.ccard-title').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height), titleInside: t.left >= c.left - 1 && t.right <= c.right + 1, overflowX: m.scrollWidth > m.clientWidth + 1 }; }));
  await shot('tile');
  await page.getByRole('button', { name: /Opções do carrossel Leitura/ }).click(); await page.getByRole('menuitemradio', { name: 'Confortável' }).click(); await wait(500); await page.keyboard.press('Escape');
  out.cardH = await page.locator('.car').first().locator('.ccard:not(.ccard--folder)').first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
  // pesquisa sobe e esconde o resto
  await page.getByRole('searchbox').fill('dev'); await wait(1000);
  const sb2 = await page.locator('.search-view--hero .searchbar').boundingBox();
  out.searching = { yPx: Math.round(sb2.y), carouselsHidden: (await page.locator('.car').count()) === 0, results: await page.locator('.results-grid .ccard').count(), head: await page.locator('.results-head').innerText().then((t) => t.replace(/\n/g, ' | ')) };
  await shot('searching'); await page.getByRole('searchbox').fill(''); await wait(700);
  out.afterClear = await page.locator('.car').count();
  // opacidade / desfoque via configurações
  await rpc('settings.update', { homepage: { searchOpacity: 40, searchBlur: 12, carouselOpacity: 60, carouselBlur: 8 } }); await page.reload(); await wait(1200);
  out.searchStyle = await page.locator('.search-view--hero .searchbar').evaluate((e) => ({ bd: getComputedStyle(e).backdropFilter, bg: getComputedStyle(e).backgroundColor }));
  out.carStyle = await page.locator('.car').first().evaluate((e) => ({ bd: getComputedStyle(e).backdropFilter, bg: getComputedStyle(e).backgroundColor }));
  out.iconInside = await page.locator('.search-view--hero .searchbar svg').first().evaluate((e) => { const r = e.getBoundingClientRect(), p = e.closest('.searchbar').getBoundingClientRect(); return r.left >= p.left && r.right <= p.right; });
  // fundo: png 1x1 grande o suficiente
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#e22'; x.fillRect(0, 0, 40, 40); return c.toDataURL('image/png'); });
  await rpc('home.setBackground', png); await wait(900); out.bgLayer = await page.locator('.home-bg').count(); await shot('bg');
  out.bgSettings = await rpc('settings.get').then((s) => ({ bg: s.homepage.background, v: s.homepage.backgroundVersion }));
  await rpc('home.clearBackground'); await wait(600); out.bgRemoved = await page.locator('.home-bg').count();
  // Mais visitados
  if (!TOP) { out.askCard = await page.locator('.topsites-ask').count(); }
  else {
    await sw.evaluate(() => { chrome.topSites.get = async () => Array.from({ length: 20 }, (_, i) => ({ title: 'Site ' + (i + 1), url: `https://site${i + 1}.example.com/` })); });
    await page.reload(); await wait(1500);
    out.top = { n: await page.locator('.topsite').count(), askCard: await page.locator('.topsites-ask').count() };
    const rows = await page.locator('.topsite').evaluateAll((els) => { const m = {}; els.forEach((e) => { const r = e.getBoundingClientRect(); (m[Math.round(r.top)] ??= []).push([r.left, r.right]); }); return Object.values(m).map((a) => ({ n: a.length, left: Math.round(Math.min(...a.map((x) => x[0]))), right: Math.round(Math.max(...a.map((x) => x[1]))) })); });
    out.topRows = rows; out.topCentered = rows.map((r) => Math.round((r.left + r.right) / 2));
    await shot('top');
    await page.locator('.topsite').first().hover(); await page.getByRole('button', { name: /^Ocultar Site 1 / }).click(); await wait(800);
    out.topAfterHide = { n: await page.locator('.topsite').count(), toast: await page.locator('.toast').first().innerText() };
    await page.getByRole('button', { name: 'Desfazer' }).click(); await wait(800); out.topAfterUndo = await page.locator('.topsite').count();
  }
  // Configurações › Homepage
  await page.goto(app + '#/settings/homepage'); await wait(1000); out.settingsHeading = await page.locator('h2').first().innerText(); await shot('settings');
  out.errors = errors; console.log(JSON.stringify(out, null, 1));
  await ctx.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
