// F9 (0.10.0): densidade, opções de interface, ordem das pastas, Permissões, Verificações, desempenho de renderização. Chromium real.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-out');
const mf = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); mf.permissions = [...new Set([...mf.permissions, 'tabs'])]; mf.optional_permissions = mf.optional_permissions.filter((p) => p !== 'tabs'); fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(mf));
(async () => {
  const errors = [], out = (globalThis.__out = {}), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1200, height: 800 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f9-${n}.png` });
  await sw.evaluate(async () => {
    const mk = (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, url: u });
    const Z = await chrome.bookmarks.create({ parentId: '1', title: 'Zeta' }); await mk(Z.id, 'z1', 'https://z.example.com/1');
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Alfa' }); for (let i = 0; i < 5; i++) await mk(A.id, 'a' + i, 'https://a.example.com/' + i);
    const M = await chrome.bookmarks.create({ parentId: '1', title: 'Meio' }); await mk(M.id, 'm1', 'https://m.example.com/1'); await mk(M.id, 'm2', 'https://m.example.com/2');
  });
  await page.goto(app + '#/manager'); await wait(1500);
  await rpc('settings.update', { manager: { viewMode: 'list' } }); // desde a 0.11.0 a 1ª instalação abre em miniaturas; estas checagens são da lista
  const tag = await rpc('tags.create', 'Estudo'); const bms = await rpc('bookmarks.find', { query: 'a0', limit: 5 });
  await rpc('bookmarks.update', bms[0].id, { tags: [tag.id] });
  const expandAll = async () => { for (let k = 0; k < 4; k++) { const t = page.locator('.tree-twisty[aria-expanded=false]'); const n = await t.count(); if (!n) break; for (let i = n - 1; i >= 0; i--) await t.nth(i).click(); await wait(150); } };
  const treeNames = async () => { await expandAll(); return page.locator('.tree-row .grow').allInnerTexts(); };
  const rowH = () => page.evaluate(() => Math.round(document.querySelector('.bm-row')?.getBoundingClientRect().height ?? 0));

  // 1) ordem da árvore
  out.sortDefault = (await treeNames()).slice(0, 6);
  await rpc('settings.update', { ui: { folderSort: 'alpha' } }); await wait(500);
  out.sortAlpha = (await treeNames()).slice(0, 6);
  await rpc('settings.update', { ui: { folderSort: 'count' } }); await wait(500);
  out.sortCount = (await treeNames()).slice(0, 6);
  await rpc('settings.update', { ui: { folderSort: 'default' } });

  // 2) opções de cartões na lista (abre a pasta Alfa)
  await page.locator('.tree-row', { hasText: 'Alfa' }).first().click(); await wait(600);
  const snap = () => page.evaluate(() => ({ favs: document.querySelectorAll('.bm-row .fav').length, tags: document.querySelectorAll('.bm-row .tagchip').length, info: document.querySelectorAll('.bm-row [aria-label^="Detalhes de"]').length, rows: document.querySelectorAll('.bm-row').length }));
  out.uiOn = await snap(); out.rowComfortable = await rowH(); await shot('ui-on');
  await rpc('settings.update', { ui: { showFavicons: false, showTagsOnCards: false, detailsPanel: false } }); await wait(500);
  out.uiOff = await snap(); await shot('ui-off');
  await rpc('settings.update', { ui: { showFavicons: true, showTagsOnCards: true, detailsPanel: true }, appearance: { density: 'compact' } }); await wait(500);
  out.rowCompact = await rowH(); out.densityAttr = await page.evaluate(() => document.documentElement.dataset.density); await shot('compact');
  await rpc('settings.update', { appearance: { density: 'comfortable' } });

  // 3) telas de configurações pela interface
  await page.goto(app + '#/settings/permissions'); await wait(1000);
  out.perms = await page.locator('[data-perm]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-perm'), e.querySelector('.badge').textContent, [...e.querySelectorAll('button')].map((b) => b.textContent).join('/')]));
  out.permRequired = await page.locator('.card').nth(1).locator('.switch-row').count();
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await shot('permissions');
  await page.goto(app + '#/settings/checks'); await wait(800);
  const sw0 = page.getByRole('switch', { name: /Ignorar “www\.”/ }); const before = await sw0.isChecked(); await sw0.click(); await wait(400);
  out.dupWww = { before, after: (await rpc('settings.get')).duplicates.ignoreWww };
  await page.getByRole('switch', { name: /Ignorar “www\.”/ }).click(); await wait(300);
  await page.getByRole('switch', { name: /Pular recursos/ }).click(); await wait(300);
  out.skipAssets = (await rpc('settings.get')).automation.skipAssets; await shot('checks-settings');
  await page.goto(app + '#/settings/appearance'); await wait(800);
  await page.getByRole('switch', { name: 'Mostrar ícones dos sites' }).click(); await wait(300);
  out.favSetting = (await rpc('settings.get')).ui.showFavicons; await shot('appearance');
  await page.goto(app + '#/settings/manager'); await wait(800);
  await page.getByRole('radio', { name: 'A–Z' }).click(); await wait(300);
  out.sortSetting = (await rpc('settings.get')).ui.folderSort; await shot('manager-settings');
  await rpc('settings.update', { ui: { showFavicons: true, folderSort: 'default' }, automation: { skipAssets: true } });

  // 4) desempenho de renderização: 3000 favoritos numa pasta
  await sw.evaluate(async () => { const B = await chrome.bookmarks.create({ parentId: '2', title: 'Enorme' }); for (let i = 0; i < 3000; i++) await chrome.bookmarks.create({ parentId: B.id, title: 'Item ' + i, url: `https://big${i % 30}.example.com/${i}` }); });
  await page.goto(app + '#/manager'); await wait(2500); await expandAll();
  const t0 = Date.now(); await page.locator('.tree-row', { hasText: 'Enorme' }).first().click();
  await page.waitForFunction(() => document.querySelectorAll('.bm-row').length >= 3000, null, { timeout: 30000 }).catch(() => {});
  out.render3000 = { ms: Date.now() - t0, rows: await page.locator('.bm-row').count() };
  const sc = Date.now(); await page.evaluate(async () => { const el = document.querySelector('.pane-body') || document.scrollingElement; for (let y = 0; y < 60000; y += 4000) { el.scrollTop = y; await new Promise((r) => requestAnimationFrame(r)); } }); out.scroll60kMs = Date.now() - sc;
  await shot('big-folder');
  out.errors = errors; console.log(JSON.stringify(out, null, 1));
  const fails = [], eq = (n, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(`${n}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
  eq('sortAlpha', out.sortAlpha.slice(1, 4), ['Alfa', 'Meio', 'Zeta']); eq('sortCount', out.sortCount.slice(1, 4), ['Alfa', 'Meio', 'Zeta']); eq('sortDefault', out.sortDefault.slice(1, 4), ['Zeta', 'Alfa', 'Meio']);
  eq('uiOn', [out.uiOn.favs, out.uiOn.tags, out.uiOn.info], [5, 1, 5]); eq('uiOff', [out.uiOff.favs, out.uiOff.tags, out.uiOff.info, out.uiOff.rows], [0, 0, 0, 5]);
  eq('density', [out.densityAttr, out.rowCompact < out.rowComfortable], ['compact', true]);
  eq('perms', out.perms.map((p) => p[1]), ['não concedida', 'não concedida', 'concedida', 'não concedida']); eq('permRequired', out.permRequired, 7); eq('overflowX', out.overflowX, false);
  eq('dupWww', out.dupWww, { before: true, after: false }); eq('skipAssets', out.skipAssets, false); eq('favSetting', out.favSetting, false); eq('sortSetting', out.sortSetting, 'alpha');
  eq('render3000', [out.render3000.rows, out.render3000.ms < 5000], [3000, true]); eq('errors', errors, []);
  if (fails.length) { console.error('FALHAS:\n' + fails.join('\n')); process.exitCode = 1; }
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
