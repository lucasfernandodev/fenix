// Essencial 17 (0.24.0): selo “link quebrado” (corrente partida) nas miniaturas, mesmo estilo/posição do selo de pasta.
const { run } = require('../lib/harness.cjs');
run('broken-badge', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/manager'); await wait(1000);
  await h.rpc('settings.update', { manager: { viewMode: 'thumbs' }, thumbnails: { allowPrivateHosts: true, captureDelayMs: 400 }, links: { allowPrivateHosts: true } });
  await h.inSw(async (base) => {
    const T = await chrome.bookmarks.create({ parentId: '1', title: 'Sel' });
    await chrome.bookmarks.create({ parentId: T.id, title: 'Funciona', url: base + '/ogwide' });
    await chrome.bookmarks.create({ parentId: T.id, title: 'Quebrado', url: base + '/gone' });
    await chrome.bookmarks.create({ parentId: T.id, title: 'Quebrado com foto', url: base + '/gone?foto=1' });
  }, base); await wait(1500);
  const T = await h.folderByName('Sel');   await h.rpc('thumbs.start', { urls: [base + '/gone?foto=1', base + '/ogwide'], mode: 'capture', redo: 'all' }); await h.waitThumbs();
  const ids = []; for (const q of ['Funciona', 'Quebrado']) for (const r of await h.rpc('bookmarks.find', { query: q, limit: 5 })) if (r.url.startsWith(base)) ids.push(r.id);
  await h.rpc('checks.linkStart', [...new Set(ids)], true);
  for (let i = 0; i < 60; i++) { await wait(500); const st = await h.rpc('checks.linkStatus'); if (!st || st.state === 'done' || st.running === false || st.finishedAt) break; }
  await wait(800); h.out.statuses = (await h.rpc('bookmarks.inFolder', T.id)).map((x) => [x.title, x.status]);
  await page.goto(app + '#/manager'); await wait(1000); await h.expandAll(page); await page.locator('.tree-row', { hasText: /^\s*Sel/ }).first().click(); await wait(1200);
  const card = (t) => page.locator('.card-item', { hasText: t }).first();
  must(await page.getByTestId('broken-badge').count() === 2, 'selo só nos 2 quebrados: ' + await page.getByTestId('broken-badge').count());
  must(await card('Funciona').getByTestId('broken-badge').count() === 0, 'funcionando não tem selo');
  const m = await card('Quebrado').evaluate((el) => { const tb = el.querySelector('.tb').getBoundingClientRect(); const b = el.querySelector('[data-testid=broken-badge]'); const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); const af = getComputedStyle(el.querySelector('.tb'), '::after'); return { left: r.left - tb.left, bottom: tb.bottom - r.bottom, w: r.width, h: r.height, bg: cs.backgroundImage.slice(0, 40), radius: cs.borderRadius, grad: af.backgroundImage.slice(0, 60), svg: !!b.querySelector('svg path'), label: b.getAttribute('aria-label') }; });
  h.out.badge = m;
  must(Math.abs(m.left - 6) <= 1 && Math.abs(m.bottom - 6) <= 1 && m.w === 30 && m.h === 30, 'canto inferior esquerdo, 6px de margem, 30×30');
  must(m.grad.startsWith('linear-gradient') && m.bg.startsWith('linear-gradient') && m.radius === '8px', 'mesmo degradê e estilo do selo de pasta');
  must(m.svg && m.label === 'Link quebrado', 'ícone e rótulo acessível');
  // referência: selo de pasta (mesmo estilo)
  await page.locator('.tree-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first().click(); await wait(800);
  const f = await page.locator('.tb-folder-badge:not(.tb-broken-badge)').first().evaluate((b) => { const cs = getComputedStyle(b); const r = b.getBoundingClientRect(); return { bg: cs.backgroundImage.slice(0, 40), radius: cs.borderRadius, w: r.width }; });
  must(f.bg === m.bg && f.radius === m.radius && f.w === m.w, 'idêntico ao selo de pasta');
  await page.locator('.tree-row', { hasText: /^\s*Sel/ }).first().click(); await wait(800); await card('Quebrado com foto').scrollIntoViewIfNeeded();
  await card('Quebrado').screenshot({ path: '/tmp/e2e-out/badge-card-broken-ph.png' }); await card('Quebrado com foto').screenshot({ path: '/tmp/e2e-out/badge-card-broken.png' });
  for (const th of ['light']) { await h.rpc('settings.update', { appearance: { theme: th } }); await wait(600); await card('Quebrado').screenshot({ path: '/tmp/e2e-out/badge-card-broken-light.png' }); }
  await h.rpc('settings.update', { appearance: { theme: 'dark' } });

  // carrossel da Homepage (comfortable, com miniaturas)
  const tree = await h.rpc('folders.tree'); const barNode = tree.find((n) => n.chromeFolderId === '1') ?? tree[0];
  await h.rpc('settings.update', { carousels: { items: [{ folderPath: barNode.name + ' / Sel', hidden: false, layout: 'comfortable', itemsVisible: 0, thumbs: true, sort: 'default' }] } });
  await page.goto(app + '#/'); await wait(1800);
  const cc = page.locator('.ccard:not(.ccard--folder)'); h.out.cards = await cc.count();
  const withBadge = page.locator('.ccard [data-testid=broken-badge]'); const nB = await withBadge.count();
  must(nB >= 1, 'carrossel mostra o selo em favorito quebrado com miniatura: ' + nB);
  must(await page.locator('.ccard', { hasText: 'Funciona' }).locator('[data-testid=broken-badge]').count() === 0, 'sem selo no que funciona');
  const cm = await withBadge.first().evaluate((b) => { const w = b.parentElement.getBoundingClientRect(); const r = b.getBoundingClientRect(); return { left: r.left - w.left, bottom: w.bottom - r.bottom, w: r.width }; }); must(Math.abs(cm.left - 6) <= 1 && Math.abs(cm.bottom - 6) <= 1 && cm.w === 30, 'mesma posição no carrossel: ' + JSON.stringify(cm));
  await page.locator('.ccard', { hasText: 'Quebrado com foto' }).first().screenshot({ path: '/tmp/e2e-out/badge-carousel.png' });
});
