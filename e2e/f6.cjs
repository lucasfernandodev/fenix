// Verificação em Chromium real da F6: duplicatas, comparar pastas, links (servidor local), classificador, menu de contexto.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-out');
// O prompt de permissão do Chrome não é automatizável: na CÓPIA de teste, <all_urls> vira permissão fixa (o caminho de fetch é o real).
const mf = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); mf.host_permissions = ['<all_urls>']; mf.optional_host_permissions = []; fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(mf));
const hits = [];
const server = http.createServer((req, res) => {
  hits.push(req.method + ' ' + req.url);
  const u = req.url.split('?')[0];
  if (u === '/ok') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('ok'); }
  if (u === '/gone') { res.writeHead(404); return res.end('nope'); }
  if (u === '/boom') { res.writeHead(500); return res.end('boom'); }
  if (u === '/old') { res.writeHead(301, { location: '/ok' }); return res.end(); }
  if (u === '/forbidden') { res.writeHead(403); return res.end('no'); }
  if (u === '/cf') { res.writeHead(403, { 'cf-mitigated': 'challenge', server: 'cloudflare' }); return res.end('challenge'); }
  if (u === '/nohead') { if (req.method === 'HEAD') { res.writeHead(405); return res.end(); } res.writeHead(200); return res.end('ok'); }
  if (u === '/slow') { return setTimeout(() => { res.writeHead(200); res.end('slow'); }, 1500); }
  res.writeHead(200); res.end('x');
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const errors = [], out = (globalThis.__out = {}), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 900 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f6-${n}.png` });
  await sw.evaluate(async (base) => {
    const mk = (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, url: u });
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Pasta A' }); const B = await chrome.bookmarks.create({ parentId: '1', title: 'Pasta B' });
    await mk(A.id, 'Título muito longo para testar o corte em trinta e dois caracteres', 'https://exemplo.com/artigo/um?utm_source=x'); await mk(A.id, 'Artigo repetido', 'http://www.exemplo.com/artigo/um#topo'); await mk(A.id, 'Só em A', 'https://so-a.com/');
    await mk(B.id, 'Artigo na B', 'https://exemplo.com/artigo/um'); await mk(B.id, 'Só em B', 'https://so-b.com/');
    for (const p of ['ok', 'gone', 'boom', 'old', 'forbidden', 'cf', 'nohead', 'slow']) await mk('2', 'L ' + p, `${base}/${p}`);
    await mk('2', 'Foto', 'https://img.example.com/foto.png'); await mk('2', 'Relatório', 'https://docs.example.com/r.pdf');
  }, base);
  await page.goto(app + '#/manager'); await wait(1200);
  await rpc('settings.update', { links: { allowPrivateHosts: true } });

  // ── Duplicatas
  await page.getByRole('button', { name: 'Verificações' }).click(); await wait(800);
  out.url = page.url(); out.navGroups = await page.locator('.side-group-head').allInnerTexts();
  await shot('dups');
  out.groupsNormalized = await page.locator('.chk-group').count();
  out.rowsFirstGroup = await page.locator('.chk-group').first().locator('.list-row').count();
  const titleEl = page.locator('.chk-title').first(); out.clippedTitle = await titleEl.innerText(); out.fullTitleTooltip = await titleEl.locator('span').getAttribute('title');
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.getByRole('radio', { name: 'URL idêntica' }).click(); await wait(500); out.groupsIdentical = await page.locator('.chk-group').count();
  await page.getByRole('radio', { name: 'Normalizada' }).click(); await wait(500);
  await page.getByRole('button', { name: 'Comparar lado a lado' }).first().click(); await wait(300); await shot('side-by-side');
  out.sideGeo = await page.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); return { w: Math.round(m.width), over: [...document.querySelectorAll('.modal *')].filter((e) => e.getBoundingClientRect().right > m.right + 1).length }; });
  await page.locator('.modal-foot').getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('button', { name: 'Manter este' }).first().click(); await wait(300); await shot('keep-confirm');
  out.keepText = (await page.locator('.modal').innerText()).replace(/\n+/g, ' | ').slice(0, 260);
  await page.locator('.modal').getByRole('button', { name: /^Excluir/ }).click(); await wait(1500);
  out.afterKeep = await page.locator('.chk-group').count(); out.toast = await page.locator('.toast').last().innerText().catch(() => '');
  out.trashCount = await rpc('trash.count');
  await page.getByRole('button', { name: 'Desfazer' }).click(); await wait(1500); out.afterUndoGroups = await page.locator('.chk-group').count();

  // ── Comparar
  await page.getByRole('button', { name: 'Entre duas pastas' }).click().catch(async () => { await page.locator('.side-group-head', { hasText: 'Duplicatas' }).click(); await page.getByRole('button', { name: 'Entre duas pastas' }).click(); }); await wait(500);
  await page.goto(app + '#/manager'); await wait(900);
  await page.getByRole('button', { name: /^Expandir Bookmarks/ }).click(); await wait(200);
  await page.getByRole('treeitem', { name: /Pasta A/ }).click({ button: 'right' }); await wait(300); await shot('folder-menu');
  out.folderMenu = await page.getByRole('menuitem').allInnerTexts();
  await page.getByRole('menuitem', { name: /Comparar com outra pasta/ }).click(); await wait(800);
  out.compareUrl = page.url(); out.aPreset = (await page.locator('.chk-pair button').first().innerText()).trim();
  await page.locator('.chk-pair button').nth(2).click(); await wait(300);
  await page.locator('.modal').getByRole('option', { name: /Pasta B/ }).dblclick(); await wait(900); await shot('compare');
  out.tabs = await page.locator('.seg [role=radio], .seg button').allInnerTexts();
  await page.getByRole('button', { name: 'Trocar A e B' }).click(); await wait(600); out.afterSwap = (await page.locator('.chk-pair button').allInnerTexts()).map((s) => s.trim());
  await page.getByRole('radio', { name: 'Mesma página' }).click(); await wait(500); out.samePageTabs = await page.locator('.seg').nth(1).innerText().catch(() => '');

  // ── Links
  await page.goto(app + '#/checks/links'); await wait(800);
  await page.evaluate(() => { chrome.permissions.request = () => Promise.resolve(true); }); // concessão real exige clique humano no prompt do Chrome: simulada aqui
  await page.getByRole('button', { name: 'Verificar todos os links' }).click(); await wait(300); await shot('links-running');
  out.progress = await page.getByRole('status').filter({ hasText: /Verificando|Concluída/ }).innerText().catch(() => '');
  for (let i = 0; i < 40; i++) { const s = await rpc('checks.linkStatus'); if (!s.running && s.startedAt) { out.job = s; break; } await wait(300); }
  await wait(800); await page.getByRole('button', { name: /^Todos/ }).click(); await wait(300); await shot('links-all');
  const rep = await rpc('checks.linkReport');
  out.states = Object.fromEntries(rep.rows.map((r) => [r.bookmark.title, r.result.state + (r.result.code ? ':' + r.result.code : '') + ' [' + r.result.attempts.join('>') + ']']));
  out.serverHits = [...new Set(hits)].length; out.hitsByPath = hits.reduce((m, h) => { const k = h.split(' ')[1]; m[k] = (m[k] || 0) + 1; return m; }, {});
  out.filterCounts = await page.locator('.chip').allInnerTexts();
  await page.getByRole('button', { name: /^Com problema/ }).click(); await wait(300); out.problemRows = await page.locator('.list-row').count(); await shot('links-problem');
  await page.getByRole('button', { name: /^Bloquearam/ }).click(); await wait(300); out.blockedRows = await page.locator('.list-row').allInnerTexts();
  await page.getByRole('button', { name: /^Redirecionados/ }).click(); await wait(300);
  await page.locator('.list-row').first().click({ button: 'right' }); await wait(300); await shot('links-menu'); out.linkMenu = await page.getByRole('menuitem').allInnerTexts(); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Detalhes de/ }).first().click(); await wait(300); await shot('links-details'); out.details = (await page.locator('.modal').innerText()).replace(/\n+/g, ' | ').slice(0, 400);
  await page.locator('.modal').getByRole('button', { name: 'Usar URL final' }).click(); await wait(900);
  out.afterUseFinal = (await rpc('bookmarks.find', { query: 'L old' }))[0].url;

  // ── Excluídos nunca geram requisição
  const bms = await rpc('bookmarks.find', { query: 'L ' });
  const ex = bms.find((b) => b.title === 'L gone'); await rpc('checks.setExcludedMany', [ex.id], true);
  const asset = (await rpc('bookmarks.find', { query: 'Foto' }))[0]; await rpc('checks.markAssets', [asset.id]);
  hits.length = 0; await rpc('checks.linkStart'); for (let i = 0; i < 40; i++) { const s = await rpc('checks.linkStatus'); if (!s.running) break; await wait(300); }
  out.excludedHit = hits.some((h) => h.includes('/gone')); out.afterExclusionHits = hits.length;

  // ── Classificador
  await page.goto(app + '#/checks/classifier'); await wait(900); await shot('classifier');
  out.candidates = await page.locator('.list-row .badge').allInnerTexts();
  await page.locator('.list-row input[type=checkbox]').first().check(); await page.getByRole('button', { name: 'Adicionar marcador assets' }).click(); await wait(900);
  out.afterMark = await page.locator('.toast').last().innerText().catch(() => ''); out.tags = (await rpc('tags.list')).filter((t) => t.system).map((t) => t.name + ':' + t.count);
  out.sideNavCurrent = await page.locator('.side-item[aria-current=page]').innerText();
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await ctx.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0,300)); console.error(JSON.stringify(globalThis.__out, null, 1)); process.exit(1); });
