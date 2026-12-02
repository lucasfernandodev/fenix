// Árvore recolhível, contagem recursiva e botão Voltar por painel.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e');
(async () => {
  const errors = [], out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 800 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  await sw.evaluate(async () => {
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'A' }); await chrome.bookmarks.create({ parentId: A.id, title: 'a1', url: 'https://a.example.com/1' });
    const A2 = await chrome.bookmarks.create({ parentId: A.id, title: 'A2' }); await chrome.bookmarks.create({ parentId: A2.id, title: 'x', url: 'https://x.example.com/' }); await chrome.bookmarks.create({ parentId: A2.id, title: 'y', url: 'https://y.example.com/' });
    const A3 = await chrome.bookmarks.create({ parentId: A2.id, title: 'A3' }); await chrome.bookmarks.create({ parentId: A3.id, title: 'z', url: 'https://z.example.com/' });
    await chrome.bookmarks.create({ parentId: '1', title: 'B' });
  });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f2b-${n}.png` });
  await page.goto(app + '#/manager'); await wait(1200);
  const rows = () => page.locator('.tree-row').allInnerTexts().then((a) => a.map((s) => s.replace(/\n+/g, ' | ')));
  out.initialTree = await rows(); await shot('tree-collapsed');
  const tw = (n) => page.getByRole('button', { name: new RegExp(`^(Expandir|Recolher) ${n}$`) });
  await tw('Bookmarks bar').click(); out.afterExpandBar = await rows();
  await tw('A').click(); out.afterExpandA = await rows();
  await tw('A').click(); out.afterCollapseA = await rows();
  // clicar no nome seleciona sem expandir/recolher; seleção revela ancestrais
  await tw('A').click(); await tw('A2').click(); await page.locator('.tree-row').filter({ has: page.getByText('A3', { exact: true }) }).click(); await wait(300);
  out.crumbs = await page.locator('.pane[data-pane=main] .crumbs').innerText();
  await shot('tree-expanded');
  out.paneRows = await page.locator('.pane[data-pane=main] .bm-row').allInnerTexts().then((a) => a.map((s) => s.replace(/\n+/g, ' | ')));
  // Voltar na Lista: A3 -> A2 (duplo clique) etc.
  const P = page.locator('.pane[data-pane=main]');
  out.backDisabledAtStart = await P.getByRole('button', { name: 'Voltar para o local anterior' }).isDisabled();
  await P.getByRole('button', { name: 'Subir um nível' }).click(); await wait(300);
  out.afterUp = await P.locator('.crumbs').innerText();
  await P.getByRole('button', { name: 'Voltar para o local anterior' }).click(); await wait(300);
  out.afterBack = await P.locator('.crumbs').innerText();
  // Reorganizar: histórico independente por painel
  await page.getByRole('radio', { name: 'Reorganizar' }).click(); await wait(800);
  const L = page.locator('.pane[data-pane=left]'), R = page.locator('.pane[data-pane=right]');
  const open = async (pane, n) => { await pane.locator('.bm-row').filter({ has: page.locator('.bm-title', { hasText: new RegExp('^' + n + '$') }) }).first().dblclick(); await wait(400); };
  await open(L, 'A'); await open(L, 'A2'); await open(R, 'A');
  out.crumbsLR = [await L.locator('.crumbs').innerText(), await R.locator('.crumbs').innerText()];
  const back = (p) => p.getByRole('button', { name: 'Voltar para o local anterior' });
  out.backEnabled = [await back(L).isEnabled(), await back(R).isEnabled()];
  await back(L).click(); await wait(300);
  out.afterBackLeft = [await L.locator('.crumbs').innerText(), await R.locator('.crumbs').innerText()];
  await back(L).click(); await wait(300); out.leftBackDisabledAtOrigin = await back(L).isDisabled();
  out.rightStillEnabled = await back(R).isEnabled();
  await shot('reorganize-back');
  out.folderSubtitle = await L.locator('.bm-row').first().innerText();
  console.log(JSON.stringify(out, null, 1)); console.log('pageerrors', JSON.stringify(errors));
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
