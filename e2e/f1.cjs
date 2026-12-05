// Verificação em Chromium real da F1. Uso: NODE_PATH=$(npm root -g) node e2e/f1.cjs  (depois de `npm run build`)
const { chromium } = require('playwright');
const { expandAll } = require('./lib.cjs');
const { execSync } = require('node:child_process');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e');
(async () => {
  const errors = [], out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 800 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const chromeFind = (q) => sw.evaluate(async (q) => (await chrome.bookmarks.search(q)).map((n) => ({ t: n.title, u: n.url, p: n.parentId })), q);
  await sw.evaluate(async () => { const f = await chrome.bookmarks.create({ parentId: '1', title: 'Estudos' }); await chrome.bookmarks.create({ parentId: f.id, title: 'MDN', url: 'https://developer.mozilla.org/' }); await chrome.bookmarks.create({ parentId: '1', title: 'Outra' }); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f1-${n}.png` });
  await page.goto(app + '#/tags'); await wait(1200);
  // Tags: criar
  await page.getByRole('button', { name: 'Nova tag' }).click(); await page.getByLabel('Nome').fill('estudo');
  await page.getByRole('radio', { name: '#7ee0a8' }).click(); await shot('tag-dialog');
  await page.getByRole('button', { name: 'Salvar' }).click(); await wait(500);
  out.tagsList = (await page.locator('.list-row').allInnerTexts()).map((s) => s.replace(/\n+/g, ' | '));
  // Gerenciar
  await page.goto(app + '#/manager'); await wait(800);
  await expandAll(page); await page.locator('.tree-row', { hasText: 'Estudos' }).click(); await wait(400);
  await page.getByRole('button', { name: 'Favorito' }).first().click();
  await page.getByLabel('Endereço').fill('https://novo.example.com/p'); await page.getByLabel('Título').fill('Novo site');
  await page.getByRole('button', { name: 'estudo', exact: true }).click(); await shot('bookmark-dialog');
  out.modalGeo = await page.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); return { x: Math.round(m.x), y: Math.round(m.y), w: Math.round(m.width), h: Math.round(m.height), vw: innerWidth }; });
  await page.getByRole('button', { name: 'Salvar' }).click(); await wait(800);
  out.chromeAfterCreate = await chromeFind('Novo site');
  await shot('manager-after-create');
  out.rows = await page.evaluate(() => [...document.querySelectorAll('.bm-row')].map((r) => { const b = r.getBoundingClientRect(); return { h: Math.round(b.height), w: Math.round(b.width), txt: r.innerText.replace(/\n+/g, ' | ') }; }));
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  // Editar
  await page.getByRole('button', { name: 'Editar Novo site' }).click(); await page.getByLabel('Título').fill('Site renomeado');
  await page.getByRole('button', { name: 'Salvar' }).click(); await wait(800);
  out.chromeAfterEdit = await chromeFind('Site renomeado');
  // Chrome → Fenix
  await sw.evaluate(async () => { const [f] = await chrome.bookmarks.search({ title: 'Estudos' }); await chrome.bookmarks.create({ parentId: f.id, title: 'Veio do Chrome', url: 'https://chrome.example.com/' }); });
  await wait(1500);
  out.fromChrome = await page.locator('.bm-title').allInnerTexts();
  // Mover pelo seletor + desfazer
  await page.getByRole('button', { name: 'Mover Veio do Chrome' }).click(); await shot('move-picker');
  await page.getByRole('option', { name: 'Outra' }).click(); await page.getByRole('button', { name: 'Mover aqui' }).click(); await wait(900);
  out.movedChrome = await chromeFind('Veio do Chrome');
  out.toast = await page.locator('.toast').first().innerText();
  await shot('toast-move');
  await page.getByRole('button', { name: 'Desfazer' }).click(); await wait(1000);
  out.undoMoveChrome = await chromeFind('Veio do Chrome');
  // Excluir com confirmação, desfazer pelo toast
  await page.getByRole('button', { name: 'Excluir Veio do Chrome' }).click(); await shot('confirm-delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click(); await wait(900);
  out.deletedChrome = await chromeFind('Veio do Chrome');
  await page.getByRole('button', { name: 'Desfazer' }).click(); await wait(1200);
  out.restoredChrome = await chromeFind('Veio do Chrome');
  // Excluir no Chrome → lixeira (origem chrome)
  await sw.evaluate(async () => { const [n] = await chrome.bookmarks.search({ title: 'MDN' }); await chrome.bookmarks.remove(n.id); });
  await wait(1500);
  await page.goto(app + '#/trash'); await wait(800); await shot('trash');
  out.trash = (await page.locator('.list-row').allInnerTexts()).map((s) => s.replace(/\n+/g, ' | '));
  await page.getByRole('button', { name: 'Restaurar' }).first().click(); await wait(1200);
  out.mdnBack = await chromeFind('MDN');
  // Pasta: criar com "não verificar", editar, excluir
  await page.goto(app + '#/manager'); await wait(800);
  await page.getByRole('button', { name: 'Pasta' }).first().click(); await page.getByLabel('Nome').fill('Sub'); await page.getByRole('switch').click();
  await page.getByRole('button', { name: 'Salvar' }).click(); await wait(900);
  await expandAll(page); out.tree = await page.locator('.tree-row').allInnerTexts();
  out.subInChrome = await chromeFind('Sub');
  // Configurações novas
  await page.goto(app + '#/settings/sync'); await wait(800); await shot('settings-sync');
  await page.getByLabel('Conferência periódica (minutos)').fill('10'); await page.getByLabel('Conferência periódica (minutos)').blur(); await wait(500);
  await page.goto(app + '#/settings/trash'); await wait(600);
  await page.getByLabel('Guardar por (dias)').fill('9999'); await page.getByLabel('Guardar por (dias)').blur(); await wait(500);
  out.retention = await page.getByLabel('Guardar por (dias)').inputValue();
  await shot('settings-trash');
  await page.reload(); await wait(800);
  out.retentionAfterReload = await page.getByLabel('Guardar por (dias)').inputValue();
  console.log(JSON.stringify(out, null, 1)); console.log('pageerrors', JSON.stringify(errors));
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
