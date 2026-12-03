// Verificação em Chromium real da F5: exportar (downloads reais), apagar, importar pelo seletor de arquivo, backups.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
execSync('rm -rf /tmp/fenix-e2e /tmp/e2e-dl && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-dl /tmp/e2e-out');
(async () => {
  const errors = [], out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, acceptDownloads: true, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 900 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f5-${n}.png` });
  const native = () => sw.evaluate(async () => { const t = await chrome.bookmarks.getTree(); const out = []; const w = (n, p) => { for (const c of n.children ?? []) { out.push(p + c.title + (c.url ? ' <' + c.url + '>' : '')); w(c, p + c.title + '/'); } }; w(t[0], ''); return out; });
  await sw.evaluate(async () => {
    const mk = (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, url: u });
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Dev' }); const B = await chrome.bookmarks.create({ parentId: A.id, title: 'Sub' });
    await mk(A.id, 'Guia & Hooks', 'https://react.dev/learn'); await mk(B.id, 'Vitest', 'https://vitest.dev/'); await mk('2', 'Receita', 'https://cozinha.example.com/a');
  });
  await page.goto(app + '#/manager'); await wait(1200);
  await rpc('tags.create', 'Estudo', '#7ee0a8'); const tags = await rpc('tags.list'); const g = (await rpc('bookmarks.find', { query: 'hooks' }))[0];
  await rpc('bookmarks.update', g.id, { notes: 'nota importante', description: 'desc', tags: [tags[0].id] });
  await page.goto(app + '#/settings/io'); await wait(900); await shot('io');
  out.exportButtons = await page.locator('.card button').allInnerTexts();
  const dl = async (name) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]); const p = '/tmp/e2e-dl/' + d.suggestedFilename(); await d.saveAs(p); return p; };
  const jsonPath = await dl('Backup completo (JSON)'); const htmlPath = await dl('Favoritos (HTML)'); const setPath = await dl('Configurações (JSON)');
  out.files = [jsonPath, htmlPath, setPath].map((p) => p.split('/').pop() + ' ' + fs.statSync(p).size + 'B');
  const bj = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); out.backup = { format: bj.format, v: bj.formatVersion, bms: bj.data.bookmarks.length, folders: bj.data.folders.length, tags: bj.data.tags.length, hasBackgroundKey: JSON.stringify(bj).includes('"background"') };
  // apaga tudo no Chrome (o Fenix vai para a lixeira) e importa o HTML pelo seletor
  await sw.evaluate(async () => { for (const id of ['1', '2']) { const c = await chrome.bookmarks.getChildren(id); for (const n of c) await chrome.bookmarks.removeTree(n.id); } });
  await wait(1500); out.afterWipe = await native();
  await page.goto(app + '#/settings/io'); await wait(800);
  await page.locator('input[type=file]').setInputFiles(htmlPath); await wait(900); await shot('import-html');
  out.modal = (await page.locator('.modal').innerText()).replace(/\n+/g, ' | ').slice(0, 400);
  out.modalHasModes = await page.getByRole('radio', { name: /Em uma pasta nova/ }).count();
  await page.getByRole('button', { name: 'Importar', exact: true }).click(); await wait(1800);
  out.afterHtml = await native(); out.lastCard = await page.getByRole('region', { name: 'Última importação' }).innerText().catch(() => null); await shot('last-import');
  out.undoToast = await page.locator('.toast', { hasText: 'Desfazer' }).count();
  // desfazer: some a pasta importada; refaz
  await page.getByRole('button', { name: 'Desfazer importação' }).click(); await wait(1500); out.afterUndo = await native(); out.lastCardGone = await page.getByRole('region', { name: 'Última importação' }).count();
  await page.locator('input[type=file]').setInputFiles(htmlPath); await wait(900); await page.getByRole('button', { name: 'Importar', exact: true }).click(); await wait(1800); out.afterHtml = await native();
  const g2 = (await rpc('bookmarks.find', { query: 'hooks' }))[0]; // invalida o desfazer ao editar
  await rpc('bookmarks.update', g2.id, { notes: 'mudei depois' }); await wait(2200); await page.reload(); await wait(900); out.undoAfterEdit = await page.getByRole('button', { name: 'Desfazer importação' }).count(); out.restoredMeta = g2 && { notes: g2.notes, description: g2.description, tags: g2.tags.length };
  // reimporta o JSON com Ignorar duplicatas: nada novo
  await page.locator('input[type=file]').setInputFiles(jsonPath); await wait(900);
  await page.getByRole('radio', { name: 'Mesclar nas pastas existentes' }).click(); await shot('merge-mode'); out.modalGeo = await page.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(), f = document.querySelector('.modal-foot').getBoundingClientRect(), b = document.querySelector('.modal-body'); const seg = [...document.querySelectorAll('.modal .seg')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }); return { modal: [Math.round(m.top), Math.round(m.bottom)], foot: [Math.round(f.top), Math.round(f.bottom)], seg, bodyScroll: b ? [b.scrollHeight, b.clientHeight] : null }; }); await page.locator('.modal').getByRole('radio', { name: 'Ignorar duplicatas' }).click();
  await page.getByRole('button', { name: 'Importar', exact: true }).click(); await wait(1800);
  out.afterJsonSkip = (await native()).length; out.toast = await page.locator('.toast').last().innerText().catch(() => '');
  // arquivo ruim
  fs.writeFileSync('/tmp/e2e-dl/ruim.json', '{"format":"fenix-backup","formatVersion":99}');
  await page.locator('input[type=file]').setInputFiles('/tmp/e2e-dl/ruim.json'); await wait(700); out.badModal = (await page.locator('.modal').innerText()).replace(/\n+/g, ' | ').slice(0, 200); out.importDisabled = await page.getByRole('button', { name: 'Importar', exact: true }).isDisabled();
  await shot('import-bad'); await page.getByRole('button', { name: 'Cancelar' }).click();
  // configurações
  await page.locator('input[type=file]').setInputFiles(setPath); await wait(800); await shot('import-settings'); out.setModal = (await page.locator('.modal').innerText()).replace(/\n+/g, ' | ').slice(0, 200); await page.getByRole('button', { name: 'Cancelar' }).click();
  // backups
  await page.goto(app + '#/settings/backups'); await wait(900);
  await page.getByRole('button', { name: 'Criar backup agora' }).click(); await wait(900);
  out.backupRows = await page.locator('.list-row').count(); await page.getByRole('button', { name: 'Verificar' }).first().click(); await wait(600);
  out.verified = await page.locator('.list-row').first().innerText().then((t) => t.replace(/\n+/g, ' | ')); await shot('backups');
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await ctx.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
