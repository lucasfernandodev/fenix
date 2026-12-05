// F8: popup, mesclar, sessões, nova aba única, grupos abertos com monitoramento. Chromium real.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const http = require('node:http'); const fs = require('node:fs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-out');
const mf = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); mf.host_permissions = ['<all_urls>']; mf.permissions = [...new Set([...mf.permissions, 'tabs'])]; mf.optional_host_permissions = []; fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(mf));
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<html><head><title>P ${req.url}</title><meta name="description" content="Descrição ${req.url}"></head><body>${req.url}</body></html>`); });
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const errors = [], out = (globalThis.__out = {}), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1200, height: 800 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2]; const app = `chrome-extension://${id}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const getSw = async () => { if (!ctx.serviceWorkers().length) { await rpc('settings.get'); } return ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker'); };
  const shot = (p, n) => p.screenshot({ path: `/tmp/e2e-out/f8-${n}.png` });
  await (await getSw()).evaluate(async (base) => {
    const T = await chrome.bookmarks.create({ parentId: '2', title: 'Docs' });
    await chrome.bookmarks.create({ parentId: T.id, title: 'Guia antigo', url: base + '/guia/v1' });
    await chrome.bookmarks.create({ parentId: T.id, title: 'Outro', url: base + '/outro' });
  }, base);
  await page.goto(app + '#/'); await wait(1200);
  await rpc('tags.create', 'Estudo');
  const bms = await rpc('bookmarks.find', { query: 'Guia', limit: 5 }); const old = bms[0];
  await rpc('bookmarks.update', old.id, { tags: [(await rpc('tags.list')).find((t) => t.name === 'Estudo').id], notes: 'nota antiga' });

  // ── popup (aba comum 380×560, aba "atual" simulada)
  await (await getSw()).evaluate((tab) => chrome.storage.session.set({ 'fenix:test-tab': tab }), { url: base + '/guia/v2', title: 'Guia novo', description: 'Descrição nova', selection: 'trecho selecionado' });
  const pop = await ctx.newPage(); await pop.setViewportSize({ width: 380, height: 560 }); pop.on('pageerror', (e) => errors.push('popup: ' + e.message));
  await pop.goto(`chrome-extension://${id}/popup.html`); await wait(1200); await shot(pop, 'popup-add');
  out.popupWidth = await pop.evaluate(() => ({ body: document.body.getBoundingClientRect().width, gutter: getComputedStyle(document.body).scrollbarGutter, overflowX: document.documentElement.scrollWidth <= 380 }));
  out.popupFilled = await pop.evaluate(() => ({ title: document.querySelector('input').value, desc: [...document.querySelectorAll('textarea')].map((t) => t.value) }));
  out.suggestions = await pop.locator('.pop-sug-item').allInnerTexts();
  out.suggestedChip = await pop.locator('.pop-chip[aria-pressed="true"]').allInnerTexts();
  out.sugShowsUrl = (await pop.locator('.pop-sug').innerText()).includes(base + '/guia/v1');
  out.countBeforeMerge = (await rpc('bookmarks.count'));
  await pop.getByRole('button', { name: 'Mesclar neste' }).first().click(); await wait(900); await shot(pop, 'popup-merged');
  const merged = await rpc('bookmarks.get', old.id);
  out.merge = { count: await rpc('bookmarks.count'), title: merged.title, url: merged.url.replace(base, ''), desc: merged.description, notes: merged.notes, tags: merged.tags.length, sameFolder: merged.folderId === old.folderId };
  // novo (sem mesclar)
  await pop.reload(); await wait(1000);
  await pop.getByRole('radio', { name: 'Nenhuma' }).click(); await pop.getByRole('button', { name: 'Salvar como novo' }).click(); await wait(900);
  out.afterCreate = { count: await rpc('bookmarks.count'), msg: await pop.locator('[role=status]').innerText() };
  // navegar + busca
  await pop.reload(); await wait(800); await pop.getByRole('radio', { name: 'Favoritos' }).click(); await wait(500);
  out.browseFolders = await pop.locator('.pop-row').allInnerTexts();
  await pop.getByLabel('Busca rápida').fill('Outro'); await wait(700); out.searchRows = await pop.locator('.pop-row').allInnerTexts(); await shot(pop, 'popup-browse');
  const before = ctx.pages().length; await pop.locator('.pop-row').first().click(); await wait(800); out.openedNewTab = ctx.pages().length - before;

  // ── sessões
  await rpc('settings.update', { sessions: { enabled: true } });
  const urls = ['/s1', '/s2', '/s3'].map((p) => base + p); const tabs = [];
  for (const u of urls) { const p = await ctx.newPage(); await p.goto(u); tabs.push(p); }
  await rpc('sessions.snapshot'); await wait(300);
  const saved = await rpc('sessions.saveNow'); out.savedTabs = saved.tabs.filter((t) => t.url.startsWith(base + '/s')).length;
  await tabs[0].close();
  await page.goto(app + '#/checks/sessions'); await wait(1200); await shot(page, 'sessions');
  out.sessionRows = await page.locator('label.row').count(); out.alreadyOpen = await page.getByText('já aberta').count();
  const tq = async () => (await getSw()).evaluate(async () => (await chrome.tabs.query({})).map((t) => `${t.id}:${t.discarded ? 'D' : ''}${t.active ? 'A' : ''}:${(t.url || t.pendingUrl || '').replace(/^.*\/\/[^/]+/, '')}`));
  out.tabsBefore = await tq();
  await page.getByRole('radio', { name: 'Carregar tudo' }).click();
  const n0 = ctx.pages().length; await page.getByRole('button', { name: 'Abrir todas' }).click(); await wait(1500); out.dbg = { closed: page.isClosed(), pages: ctx.pages().map((p) => p.url().replace(/^.*\/\/[^/]+/, '')) }; out.tabsAfter = await tq();
  out.restoreOpened = ctx.pages().length - n0;
  

  // ── nova aba única
  await page.goto(app + '#/'); await wait(1200);
  const homeBefore = ctx.pages().filter((p) => p.url().startsWith(app)).length;
  await (await getSw()).evaluate(() => chrome.tabs.create({})); await wait(2500);
  out.newTab = { homeBefore, homeAfter: ctx.pages().filter((p) => p.url().startsWith(app)).length };

  // ── grupos abertos pelo worker (monitoramento)
  const g = await rpc('groups.create', 'Estudo', '#3b82f6'); await rpc('groups.addItems', g.id, [{ url: base + '/g1', title: 'G1' }, { url: base + '/g2', title: 'G2' }]);
  const r = await rpc('groups.open', g.id); await wait(800);
  out.groupOpen = r; out.monitored = await (await getSw()).evaluate(async () => Object.keys((await chrome.storage.session.get('fenix:group-tabs'))['fenix:group-tabs'] ?? {}).length);
  await page.goto(app + '#/settings/sessions'); await wait(800); await shot(page, 'settings-sessions');
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await ctx.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0, 500)); console.error(JSON.stringify(globalThis.__out, null, 1)); process.exit(1); });
