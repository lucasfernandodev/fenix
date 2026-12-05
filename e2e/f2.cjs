// Verificação em Chromium real da F2 (lista/miniaturas, arraste central, Reorganizar). Uso: NODE_PATH=$(npm root -g) node e2e/f2.cjs
const { chromium } = require('playwright');
const { expandAll } = require('./lib.cjs');
const { execSync } = require('node:child_process');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e');
(async () => {
  const errors = [], out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 800 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  // ordem dos filhos de uma pasta (por título) direto do Chrome
  const kids = (title) => sw.evaluate(async (title) => { const [f] = await chrome.bookmarks.search({ title }); if (!f) return null; return (await chrome.bookmarks.getChildren(f.id)).map((n) => n.title); }, title);
  const count = (title) => sw.evaluate(async (t) => (await chrome.bookmarks.search({ title: t })).length, title);
  await sw.evaluate(async () => {
    const mk = async (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, url: u });
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'A' }); for (const n of ['a1', 'a2', 'a3']) await mk(A.id, n, 'https://a.example.com/' + n);
    const B = await chrome.bookmarks.create({ parentId: '1', title: 'B' }); await mk(B.id, 'b1', 'https://b.example.com/');
    for (const n of ['t1', 't2', 't3', 't4']) await mk('1', n, 'https://t.example.com/' + n);
  });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f2-${n}.png` });
  await page.goto(app + '#/manager'); await wait(1200);
  await page.getByRole('radio', { name: 'Reorganizar' }).click(); await wait(800);
  const L = page.locator('.pane[data-pane=left]'), R = page.locator('.pane[data-pane=right]');
  const row = (pane, name) => pane.locator('.bm-row').filter({ has: page.locator('.bm-title', { hasText: new RegExp('^' + name + '(ignorado)?$') }) }).first();
  // direita entra em A (duplo clique na pasta A)
  await row(R, 'A').dblclick(); await wait(600);
  out.rightPath = await R.locator('.crumbs').innerText();
  out.rightItems = await R.locator('.bm-title').allInnerTexts();
  await shot('reorganize-initial');
  out.toolbarsAligned = await page.evaluate(() => ['.toolbar:not(.toolbar--sel):not(.toolbar--filter)', '.toolbar--filter', '.toolbar--sel'].map((q) => [...document.querySelectorAll('.reorg-panes ' + q)].map((e) => Math.round(e.getBoundingClientRect().height) + '@' + Math.round(e.getBoundingClientRect().y))));
  out.geo = await page.evaluate(() => { const ps = [...document.querySelectorAll('.reorg-panes .pane')].map((p) => { const r = p.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }); return { ps, overflowX: document.documentElement.scrollWidth > innerWidth, gap: ps[1].x - (ps[0].x + ps[0].w) }; });

  // 1) arrastar t1 da esquerda para o corpo da direita (move para A)
  await row(L, 't1').dragTo(R.locator('.pane-body'), { targetPosition: { x: 200, y: (await R.locator('.pane-body').boundingBox()).height - 8 } }); await wait(1000);
  out.afterMove = { A: await kids('A'), toast: await page.locator('.toast').first().innerText().catch(() => null) };
  // desfazer
  await page.getByRole('button', { name: 'Desfazer' }).click(); await wait(900);
  out.afterUndo = { A: await kids('A'), bar: (await kids('Bookmarks bar') || (await sw.evaluate(async () => (await chrome.bookmarks.getChildren('1')).map((n) => n.title)))) };

  // 2) Ctrl + arrastar t2 => copia
  const t2 = row(L, 't2').boundingBox ? await row(L, 't2').boundingBox() : null;
  const dst = await R.locator('.pane-body').boundingBox();
  await page.mouse.move(t2.x + 100, t2.y + t2.height / 2); await page.mouse.down();
  await page.mouse.move(dst.x + 100, dst.y + dst.height - 8, { steps: 12 }); await page.keyboard.down('Control');
  await page.mouse.move(dst.x + 110, dst.y + dst.height - 10, { steps: 3 }); out.copyChip = await L.locator('.chip').innerText().catch(() => null) || await R.locator('.chip').innerText().catch(() => null);
  await shot('ctrl-drag-copy');
  await page.mouse.up(); await page.keyboard.up('Control'); await wait(1000);
  out.afterCopy = { A: await kids('A'), t2count: await count('t2') };

  // 3) reordenar na direita: arrastar a3 para antes de a1
  const before = await kids('A');
  await row(R, 'a3').dragTo(row(R, 'a1'), { targetPosition: { x: 200, y: 3 } }); await wait(1000);
  out.reorder = { before, after: await kids('A') };

  // 4) pasta B para dentro de A, arrastando sobre a linha da pasta A na esquerda (zona do meio)
  const rowA = await row(L, 'A').boundingBox();
  await row(L, 'B').dragTo(row(L, 'A'), { targetPosition: { x: 200, y: rowA.height / 2 } }); await wait(1000);
  out.folderInto = { A: await kids('A') };

  // 5) multisseleção: a1 + ctrl a2 => arrastar para esquerda
  await row(R, 'a1').click(); await row(R, 'a2').click({ modifiers: ['Control'] });
  out.selBar = await R.locator('.toolbar--sel').innerText();
  await row(R, 'a1').dragTo(L.locator('.pane-body'), { targetPosition: { x: 200, y: (await L.locator('.pane-body').boundingBox()).height - 8 } }); await wait(1000);
  out.multi = { A: await kids('A'), bar: await sw.evaluate(async () => (await chrome.bookmarks.getChildren('1')).map((n) => n.title)), toast: await page.locator('.toast').last().innerText().catch(() => null) };

  // 6) cancelar o arraste (Esc) não deixa sobras
  const r1 = await row(L, 't3').boundingBox(); const d2 = await R.locator('.pane-body').boundingBox();
  await page.mouse.move(r1.x + 80, r1.y + 10); await page.mouse.down(); await page.mouse.move(d2.x + 100, d2.y + d2.height - 8, { steps: 10 });
  out.hintDuring = await page.locator('[data-drop]').count();
  await page.keyboard.press('Escape'); await page.mouse.up(); await wait(400);
  out.hintAfterEsc = await page.locator('[data-drop]').count();
  // soltar fora da janela de itens (no cabeçalho)
  await page.mouse.move(r1.x + 80, r1.y + 10); await page.mouse.down(); await page.mouse.move(600, 60, { steps: 10 }); await page.mouse.up(); await wait(400);
  out.hintAfterDropOutside = await page.locator('[data-drop]').count();
  out.t3Unchanged = (await sw.evaluate(async () => (await chrome.bookmarks.getChildren('1')).map((n) => n.title))).includes('t3');

  // 7) F6 e F5 pelo teclado: seleciona t4 na esquerda e F6 move para a pasta aberta na direita
  await row(L, 't4').click(); await page.keyboard.press('F6'); await wait(1000);
  out.f6 = { A: await kids('A') };
  await row(L, 't3').click(); await page.keyboard.press('F5'); await wait(1000);
  out.f5 = { A: await kids('A'), t3count: await count('t3') };

  // 8) abas de local: nova aba, trocar, fechar; tag como local
  await R.getByRole('button', { name: 'Nova aba de local' }).click(); await wait(300);
  out.tabsAfterAdd = await R.locator('.pane-tab').count();
  await R.getByLabel('Tipo de local').selectOption('search'); await R.getByLabel('Buscar nos favoritos').fill('a.example.com/a2'); await R.getByLabel('Buscar nos favoritos').press('Enter'); await wait(700);
  out.searchTab = { tabs: await R.locator('.pane-tab').allInnerTexts(), items: await R.locator('.bm-title').allInnerTexts() };
  await shot('tabs-search');
  await R.getByRole('button', { name: /Fechar aba Busca/ }).click(); await wait(300);
  out.tabsAfterClose = await R.locator('.pane-tab').count();
  // soltar sobre a ABA de outro local (pasta) => vai para aquela pasta
  await R.getByRole('button', { name: 'Nova aba de local' }).click(); await R.getByRole('button', { name: 'Ir para…' }).click();
  await page.getByRole('dialog').getByRole('option', { name: 'B', exact: true }).click(); await page.getByRole('button', { name: 'Abrir' }).click(); await wait(500);
  const firstTab = R.locator('.pane-tab').nth(1);
  const lt = await row(L, 't1').boundingBox(); const ft = await firstTab.boundingBox();
  const leftFirst = 't1';
  await page.mouse.move(lt.x + 100, lt.y + 10); await page.mouse.down(); await page.mouse.move(ft.x + 20, ft.y + 8, { steps: 10 }); await page.mouse.up(); await wait(1000);
  out.dropOnTab = { moved: leftFirst, A: await kids('A'), B: await kids('B') };

  // 9) estreito (<900px): empilha e o arraste continua
  await page.setViewportSize({ width: 800, height: 900 }); await wait(500);
  out.narrow = await page.evaluate(() => { const ps = [...document.querySelectorAll('.reorg-panes .pane')].map((p) => { const r = p.getBoundingClientRect(); return { y: Math.round(r.y), h: Math.round(r.height), w: Math.round(r.width) }; }); return { ps, overflowX: document.documentElement.scrollWidth > innerWidth }; });
  await shot('narrow');
  await page.setViewportSize({ width: 1280, height: 800 }); await wait(300);

  // 10) Lista com árvore + miniaturas
  await page.getByRole('radio', { name: 'Lista' }).click(); await wait(600);
  await expandAll(page);
  const tr = (n) => page.locator('.tree-row').filter({ has: page.getByText(n, { exact: true }) }).first();
  await tr('A').click(); await wait(500);
  await shot('list');
  const srcRow = page.locator('.pane[data-pane=main] .bm-row').first(); const srcName = await srcRow.locator('.bm-title').innerText();
  await srcRow.dragTo(tr('B')); await wait(1000);
  out.treeDrop = { moved: srcName, B: await kids('B') };
  await page.getByRole('radio', { name: 'Miniaturas' }).click(); await wait(700); await shot('thumbs');
  out.thumbs = await page.evaluate(() => { const c = [...document.querySelectorAll('.card-item')].map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }); return { n: c.length, first: c[0], overflowX: document.documentElement.scrollWidth > innerWidth }; });
  // estado persistido do Reorganizar
  await page.getByRole('radio', { name: 'Reorganizar' }).click(); await wait(1200); await page.reload(); await wait(1200);
  out.persistedMode = await page.getByRole('radio', { name: 'Reorganizar' }).getAttribute('aria-checked');
  out.persistedTabsRight = await page.locator('.pane[data-pane=right] .pane-tab').allInnerTexts();
  console.log(JSON.stringify(out, null, 1)); console.log('pageerrors', JSON.stringify(errors));
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
