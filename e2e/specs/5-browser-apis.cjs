// Essencial 5: APIs do navegador — downloads reais (exportar), seletor de arquivo (importar), desfazer importação, sessões, grupos de abas e nova aba única.
const fs = require('node:fs');
const { run } = require('../lib/harness.cjs');
run('apis', async (h) => {
  const { page, app, wait, must, base } = h;
  fs.mkdirSync('/tmp/e2e-dl', { recursive: true });
  await h.inSw(async () => { const A = await chrome.bookmarks.create({ parentId: '1', title: 'Dev' }); const B = await chrome.bookmarks.create({ parentId: A.id, title: 'Sub' }); await chrome.bookmarks.create({ parentId: A.id, title: 'Guia & Hooks', url: 'https://react.dev/learn' }); await chrome.bookmarks.create({ parentId: B.id, title: 'Vitest', url: 'https://vitest.dev/' }); });
  await page.goto(app + '#/manager'); await wait(1200);
  await page.goto(app + '#/settings/io'); await wait(900);
  const dl = async (name) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]); const p = `/tmp/e2e-dl/${process.pid}-` + d.suggestedFilename(); await d.saveAs(p); return p; };
  const json = await dl('Backup completo (JSON)'), html = await dl('Favoritos (HTML)');
  const bj = JSON.parse(fs.readFileSync(json, 'utf8')); must(bj.format && bj.data.bookmarks.length === 2, 'backup JSON com 2 favoritos');
  must(/Guia &amp; Hooks/.test(fs.readFileSync(html, 'utf8')), 'HTML escapa o título');
  // apagar tudo → importar HTML pelo seletor → desfazer
  await h.inSw(async () => { for (const id of ['1', '2']) for (const n of await chrome.bookmarks.getChildren(id)) await chrome.bookmarks.removeTree(n.id); }); await wait(1500);
  must(!(await h.native()).some((s) => s.includes('Vitest')), 'wipe ok');
  await page.goto(app + '#/settings/io'); await wait(800);
  await page.locator('input[type=file]').setInputFiles(html); await wait(900);
  await page.getByRole('button', { name: 'Importar', exact: true }).click(); await wait(1800);
  must((await h.native()).some((s) => s.includes('Vitest')), 'importar recria os favoritos no Chrome');
  await page.getByRole('button', { name: 'Desfazer importação' }).click(); await wait(1500);
  must(!(await h.native()).some((s) => s.includes('Vitest')), 'desfazer importação remove');
  fs.writeFileSync(`/tmp/e2e-dl/${process.pid}-ruim.json`, '{"format":"fenix-backup","formatVersion":99}');
  await page.locator('input[type=file]').setInputFiles(`/tmp/e2e-dl/${process.pid}-ruim.json`); await wait(700);
  must(await page.getByRole('button', { name: 'Importar', exact: true }).isDisabled(), 'arquivo de versão desconhecida não importa');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // sessões: salvar, fechar uma aba, restaurar tudo
  await h.rpc('settings.update', { sessions: { enabled: true } });
  const tabs = []; for (const p of ['/s1', '/s2']) { const t = await h.ctx.newPage(); await t.goto(base + p); tabs.push(t); }
  await h.rpc('sessions.snapshot'); await wait(300);
  const saved = await h.rpc('sessions.saveNow'); must(saved.tabs.filter((t) => t.url.startsWith(base + '/s')).length === 2, 'sessão guarda as abas abertas');
  // nova aba única: abrir nova aba reaproveita a página do Fenix já aberta
  await page.goto(app + '#/'); await wait(1000);
  const homes = () => h.ctx.pages().filter((p) => p.url().startsWith(app)).length; const b = homes();
  await h.inSw(() => chrome.tabs.create({})); await wait(2500); must(homes() === b, 'nova aba não duplica a página do Fenix');
  // grupo aberto pelo worker é monitorado
  const g = await h.rpc('groups.create', 'Estudo', '#3b82f6'); await h.rpc('groups.addItems', g.id, [{ url: base + '/g1', title: 'G1' }, { url: base + '/g2', title: 'G2' }]);
  await h.rpc('groups.open', g.id); await wait(1000);
  const mon = await h.inSw(async () => Object.keys((await chrome.storage.session.get('fenix:group-tabs'))['fenix:group-tabs'] ?? {}).length);
  must(mon >= 2, 'abas do grupo monitoradas: ' + mon);
}, { manifest: (m) => { m.permissions = [...new Set([...m.permissions, 'tabs'])]; } });
