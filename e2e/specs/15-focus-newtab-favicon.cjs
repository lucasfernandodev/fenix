// Essencial 15 (0.22.0): captura em segundo plano, "Uma só nova aba" e quadro do favicon.
const { run } = require('../lib/harness.cjs');
run('focus-newtab-favicon', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1200);

  // 1) captura: nada é ativado nas abas/janela da pessoa; a janela da captura abre sem foco e some no fim
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: true, captureDelayMs: 400 }, links: { allowPrivateHosts: true } });
  await h.inSw(() => { globalThis.__ev = []; chrome.tabs.onActivated.addListener((i) => globalThis.__ev.push(['act', i.tabId, i.windowId])); chrome.windows.onFocusChanged.addListener((w) => globalThis.__ev.push(['focus', w])); chrome.windows.onCreated.addListener((w) => globalThis.__ev.push(['win', w.id, w.focused])); });
  const before = await h.inSw(async () => ({ wins: (await chrome.windows.getAll()).map((w) => w.id), tabs: (await chrome.tabs.query({})).map((t) => [t.id, t.active, t.windowId]) }));
  await h.rpc('thumbs.start', { urls: [base + '/noog'], mode: 'capture', redo: 'all' }); await h.waitThumbs();
  const st = await h.rpc('thumbs.status', [base + '/noog']); must(st[base + '/noog']?.status === 'ok' && st[base + '/noog'].source === 'capture', 'a captura continua funcionando');
  const after = await h.inSw(async () => ({ wins: (await chrome.windows.getAll()).map((w) => w.id), tabs: (await chrome.tabs.query({})).map((t) => [t.id, t.active, t.windowId]), ev: globalThis.__ev }));
  h.out.focus = { before, after: { wins: after.wins, ev: after.ev } };
  must(JSON.stringify(after.wins) === JSON.stringify(before.wins), 'janela da captura fechada no fim');
  must(JSON.stringify(after.tabs) === JSON.stringify(before.tabs), 'nenhuma aba da pessoa mudou (ativa/fechada/criada)');
  const capWin = after.ev.find((e) => e[0] === 'win' && !before.wins.includes(e[1])); must(capWin, 'a captura usou uma janela própria'); must(capWin[2] === false, 'janela nasce sem foco');
  must(!after.ev.some((e) => e[0] === 'focus' && e[1] === capWin[1]), 'o foco nunca foi para a janela da captura');
  must(!after.ev.some((e) => e[0] === 'act' && before.tabs.some((t) => t[0] === e[1])), 'nenhuma aba existente foi ativada');

  // 2) uma só nova aba: a nova (Homepage) fecha e a aba vazia que já existia ganha o foco
  await h.rpc('settings.update', { general: { reuseNewTab: true } });
  const oldTab = (await h.inSw(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0])).id;
  const nt = await h.inSw(async () => (await chrome.tabs.create({ url: 'chrome://newtab/' })).id); await wait(2500);
  const ids = await h.inSw(async () => (await chrome.tabs.query({})).map((t) => [t.id, t.active]));
  must(!ids.some((t) => t[0] === nt), 'nova aba fechada (opção ligada)'); must(ids.some((t) => t[0] === oldTab && t[1]), 'a aba que já existia ficou em foco');
  await h.rpc('settings.update', { general: { reuseNewTab: false } });
  const nt2 = await h.inSw(async () => (await chrome.tabs.create({ url: 'chrome://newtab/' })).id); await wait(2500);
  must(await h.inSw(async (id) => !!(await chrome.tabs.get(id).catch(() => null)), nt2), 'opção desligada: a nova aba permanece');
  await h.inSw(async (id) => { await chrome.tabs.remove(id); }, nt2);

  // 3) favicon: o tom é analisado uma vez, guardado, e o quadro depende do tema
  await h.inSw(async () => { await chrome.bookmarks.create({ parentId: '1', title: 'Ícone', url: 'https://exemplo.test/' }); });
  await h.rpc('settings.update', { manager: { viewMode: 'list' } }); await page.bringToFront(); await page.goto(app + '#/manager'); await wait(1000); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first().click(); await wait(800);
  const tone = async () => page.evaluate(() => document.querySelector('.fav-img')?.getAttribute('data-tone'));
  await page.waitForFunction(() => document.querySelector('.fav-img')?.getAttribute('data-tone'), null, { timeout: 5000 }).catch(() => {});
  const t1 = await tone(); must(['light', 'dark', 'mid'].includes(t1), 'tom detectado: ' + t1);
  const saved = await page.evaluate(async () => (await chrome.storage.local.get('fenix:favicon-tones'))['fenix:favicon-tones']);
  must(saved && saved['exemplo.test'] && saved['exemplo.test'].t === t1, 'tom guardado por site: ' + JSON.stringify(saved)); const at = saved['exemplo.test'].at;
  await page.reload(); await wait(1500); await page.locator('.tree-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first().click().catch(() => {}); await wait(800);
  const saved2 = await page.evaluate(async () => (await chrome.storage.local.get('fenix:favicon-tones'))['fenix:favicon-tones']);
  must(saved2['exemplo.test'].at === at, 'não reprocessou depois de recarregar'); must(await tone() === t1, 'tom reaproveitado do que foi guardado');
  // regra visual: força o tom e mede o quadro nos dois temas
  const frame = async (theme, tn) => page.evaluate(([th, tn]) => { document.documentElement.setAttribute('data-theme', th); const i = document.querySelector('.fav-img'); i.setAttribute('data-tone', tn); const c = getComputedStyle(i); return { bg: c.backgroundColor, sh: c.boxShadow !== 'none' }; }, [theme, tn]);
  const lightOnLight = await frame('light', 'light'), darkOnLight = await frame('light', 'dark'), darkOnDark = await frame('dark', 'dark'), lightOnDark = await frame('dark', 'light'), mid = await frame('dark', 'mid');
  h.out.frames = { lightOnLight, darkOnLight, darkOnDark, lightOnDark, mid };
  must(lightOnLight.bg === 'rgb(38, 45, 56)' && lightOnLight.sh, 'tema claro + ícone claro → quadro escuro');
  must(darkOnDark.bg === 'rgb(229, 232, 237)' && darkOnDark.sh, 'tema escuro + ícone escuro → quadro claro');
  must(darkOnLight.bg === 'rgba(0, 0, 0, 0)' && lightOnDark.bg === 'rgba(0, 0, 0, 0)' && mid.bg === 'rgba(0, 0, 0, 0)', 'sem quadro nos outros casos');
  await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); document.querySelector('.fav-img').setAttribute('data-tone', 'dark'); }); await page.locator('.fav-img').first().locator('xpath=ancestor::*[@role="option"][1]').screenshot({ path: '/tmp/e2e-out/fav-row-dark.png' });
  await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'light'); document.querySelector('.fav-img').setAttribute('data-tone', 'light'); }); await page.locator('.fav-img').first().locator('xpath=ancestor::*[@role="option"][1]').screenshot({ path: '/tmp/e2e-out/fav-row-light.png' });
});
