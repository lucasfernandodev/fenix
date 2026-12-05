// F10 (0.11.0): status de links, classificador/Recursos, tags do sistema, janela de miniaturas, captura reaproveitando aba,
// recentes só nas Configurações, contagem da lixeira em tempo real, menu de contexto no Gerenciar, 1ª instalação. Chromium real.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const http = require('node:http'); const fs = require('node:fs'); const zlib = require('node:zlib');
const { expandAll } = require('./lib.cjs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-out');
const mf = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); mf.host_permissions = ['<all_urls>']; mf.permissions = [...new Set([...mf.permissions, 'tabs'])]; mf.optional_host_permissions = []; fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(mf));
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (w, h, rgb) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0]; raw[o + 1] = (rgb[1] + x * 2) & 255; raw[o + 2] = rgb[2]; } } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const hits = []; let ogFail = false;
const server = http.createServer((req, res) => {
  hits.push(req.method + ' ' + req.url); const u = req.url.split('?')[0];
  const page = (b) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(b); };
  if (u === '/og' || u === '/og2') { if (ogFail) { res.writeHead(500); return res.end('x'); } return page('<html><head><meta property="og:image" content="/img.png"><title>og</title></head><body>og</body></html>'); }
  if (u === '/cap' || u === '/cap2') return page('<html><body style="margin:0;background:linear-gradient(135deg,#c33,#36c);color:#fff;font:700 64px sans-serif"><h1>CAPTURA</h1></body></html>');
  if (u === '/page') return page('<html><body>texto</body></html>');
  if (u === '/login.pdf') return page('<html><body>login</body></html>');
  if (u === '/file.pdf') { res.writeHead(200, { 'content-type': 'application/pdf' }); return res.end('%PDF-1.4'); }
  if (u === '/dl') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="clip.mp4"' }); return res.end('x'); }
  if (u === '/moved') { res.writeHead(302, { location: '/page' }); return res.end(); }
  if (u === '/img.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(600, 315, [200, 60, 90])); }
  res.writeHead(404); res.end('no');
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const errors = [], out = (globalThis.__out = {}), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const must = (c, m) => { if (!c) throw new Error('FALHOU: ' + m); };
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 900 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f10-${n}.png` });
  const foot = (name) => page.locator('.modal-foot').getByRole('button', { name });
  let lastJob = 0;
  const waitThumbs = async () => { for (let i = 0; i < 100; i++) { const s = await rpc('thumbs.jobStatus'); if (!s.running && s.startedAt > lastJob) { lastJob = s.startedAt; return s; } await wait(300); } throw new Error('thumbs timeout'); };

  await page.goto(app + '#/manager'); await wait(1500);
  // 1ª instalação: o Gerenciar abre em miniaturas
  out.firstInstallView = (await rpc('settings.get')).manager.viewMode; must(out.firstInstallView === 'thumbs', 'padrão de 1ª instalação = miniaturas');
  await rpc('settings.update', { thumbnails: { allowPrivateHosts: true, captureDelayMs: 400 }, links: { allowPrivateHosts: true } });

  await sw.evaluate(async (base) => {
    const P = await chrome.bookmarks.create({ parentId: '2', title: 'Pasta P' });
    for (const [t, p] of [['Com og', '/og'], ['Captura', '/cap'], ['Captura nova aba', '/cap2'], ['PDF', '/file.pdf'], ['Download', '/dl'], ['Página', '/page'], ['PDF falso', '/login.pdf'], ['Quebrado', '/gone'], ['Redirecionado', '/moved']]) await chrome.bookmarks.create({ parentId: P.id, title: t, url: base + p });
    const S = await chrome.bookmarks.create({ parentId: P.id, title: 'Sub S' }); await chrome.bookmarks.create({ parentId: S.id, title: 'Dentro', url: base + '/og2' });
    const Q = await chrome.bookmarks.create({ parentId: '2', title: 'Pasta Q' }); await chrome.bookmarks.create({ parentId: Q.id, title: 'Solo', url: base + '/og?solo' });
  }, base);
  await wait(1200);
  const all = async () => { const t = await rpc('folders.tree'); const ids = []; const w = (n) => n.forEach((x) => { ids.push(x.id); w(x.children); }); w(t); return (await Promise.all(ids.map((i) => rpc('bookmarks.inFolder', i)))).flat(); };
  const by = async (title) => (await all()).find((b) => b.title === title);
  const treeFind = async (name) => { const f = (ns) => ns.flatMap((n) => [n, ...f(n.children)]); return f(await rpc('folders.tree')).find((n) => n.name === name); };

  // ── status dos links
  await rpc('checks.linkStart'); for (let i = 0; i < 60; i++) { const s = await rpc('checks.linkStatus'); if (!s.running && s.startedAt) break; await wait(300); }
  out.status = Object.fromEntries((await all()).filter((b) => b.url.startsWith(base)).map((b) => [b.title, b.status]));
  must(out.status['Com og'] === 'working' && out.status['Quebrado'] === 'broken' && out.status['Redirecionado'] === 'redirect', 'status working/broken/redirect: ' + JSON.stringify(out.status));
  await rpc('checks.setExcludedMany', [(await by('Solo')).id], true);

  // ── Classificador (UI)
  await page.goto(app + '#/checks/classifier'); await wait(900);
  out.classifierFilters = await page.getByRole('switch').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') + '=' + e.getAttribute('aria-checked')));
  await shot('classifier-before');
  await page.getByRole('button', { name: 'Classificar favoritos' }).click(); await page.getByTestId('classifier-result').waitFor(); await wait(1500);
  out.classifierText = await page.getByTestId('classifier-result').innerText(); await shot('classifier-after');
  const tag = (await rpc('tags.list')).find((t) => t.system === 'resources');
  const tagged = (await all()).filter((b) => b.tags.includes(tag.id)).map((b) => b.title).sort(); out.tagged = tagged;
  must(JSON.stringify(tagged) === JSON.stringify(['Download', 'PDF', 'Redirecionado'].sort()) || (tagged.includes('Download') && tagged.includes('PDF') && !tagged.includes('Página') && !tagged.includes('PDF falso') && !tagged.includes('Quebrado')), 'resources aplicado só aos recursos: ' + tagged);
  const solo = await by('Solo'); must(!solo.tags.includes(tag.id), 'excluído não é classificado');

  // ── Recursos
  await page.goto(app + '#/checks/resources'); await wait(900); await shot('resources');
  out.resCats = await page.locator('.res-cat').allInnerTexts();
  const n0 = await page.locator('.list-row input[type=checkbox]').count(); const pdf = await by('PDF'); const urlBefore = pdf.url;
  await page.locator('.list-row', { hasText: 'PDF' }).first().getByRole('button', { name: 'Não é recurso' }).click(); await wait(900);
  const n1 = await page.locator('.list-row input[type=checkbox]').count(); must(n1 === n0 - 1, 'remover tag tira a linha'); const pdf2 = await by('PDF'); must(pdf2.url === urlBefore && !pdf2.tags.includes(tag.id), 'favorito e URL intactos');
  await shot('resources-after-remove');

  // ── Tags do sistema
  await page.goto(app + '#/tags'); await wait(900);
  out.mineHasResources = (await page.locator('.list-row').allInnerTexts()).some((t) => /resources/.test(t)); must(!out.mineHasResources, 'Minhas tags não lista a do sistema');
  await page.getByRole('tab', { name: 'Tags do sistema' }).click(); await wait(500);
  const sysRow = page.getByTestId('system-tag-resources'); out.sysRow = await sysRow.innerText(); must(/somente leitura/.test(out.sysRow), 'somente leitura');
  out.sysButtons = await sysRow.getByRole('button').allInnerTexts(); must(!out.sysButtons.some((t) => /exclu|renom|edit/i.test(t)), 'sem excluir/renomear');
  await sysRow.getByRole('button', { name: 'Ver arquivos' }).click(); await wait(500); await shot('system-tags');
  const users = await page.getByRole('region', { name: /Favoritos com a tag resources/ }).locator('.list-row').count(); must(users === (await rpc('tags.bookmarksOf', tag.id)).length, 'lista os arquivos da tag');
  await page.getByRole('region', { name: /Favoritos com a tag resources/ }).getByRole('button', { name: 'Remover tag' }).first().click(); await wait(700);
  out.afterRemoveCount = (await rpc('tags.list')).find((t) => t.system === 'resources').count;
  for (const b of await rpc('tags.bookmarksOf', tag.id)) await rpc('tags.apply', [b.id], [], [tag.id]); await wait(600);
  must((await rpc('tags.list')).some((t) => t.system === 'resources'), 'a tag continua existindo sem favoritos');

  // ── Gerenciar: menu de contexto
  const P = await treeFind('Pasta P');
  await page.goto(app + `#/manager?folder=${P.id}`); await wait(1200);
  const rows = page.locator('[role=option]'); out.rows = await rows.count();
  await rows.filter({ hasText: 'Com og' }).first().click({ button: 'right' }); await wait(300); await shot('ctx-bookmark');
  out.ctxBookmark = await page.getByRole('menuitem').allInnerTexts(); must(out.ctxBookmark.some((t) => /Atualizar miniatura/.test(t)) && out.ctxBookmark.includes('Editar') && out.ctxBookmark.includes('Excluir'), 'menu do favorito');
  await page.keyboard.press('Escape');
  await rows.filter({ hasText: 'Sub S' }).first().click({ button: 'right' }); await wait(300); await shot('ctx-folder');
  out.ctxFolder = await page.getByRole('menuitem').allInnerTexts(); must(out.ctxFolder.some((t) => /Baixar miniaturas/.test(t)), 'menu da pasta com Baixar miniaturas');
  await page.keyboard.press('Escape');
  await expandAll(page);
  await page.locator('.tree-row', { hasText: 'Pasta P' }).first().click({ button: 'right' }); await wait(300);
  out.ctxTree = await page.getByRole('menuitem').allInnerTexts(); must(out.ctxTree.some((t) => /Baixar miniaturas/.test(t)), 'menu da árvore com Baixar miniaturas');
  await page.getByRole('menuitem', { name: /Baixar miniaturas/ }).click(); await wait(800);

  // ── janela de miniaturas (pasta com subpastas)
  out.defaults = await page.getByRole('switch').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') + '=' + e.getAttribute('aria-checked')));
  must(out.defaults.includes('Baixar og:image=true') && out.defaults.includes('Usar captura de tela=false'), 'og:image marcado por padrão');
  must(out.defaults.some((d) => d.startsWith('Baixar miniaturas também em subpastas')), 'opção de subpastas aparece em pasta com subpastas');
  await shot('thumbs-modal-config');
  await page.getByRole('switch', { name: /também em subpastas/ }).click(); await wait(600);
  await rpc('checks.setExcludedMany', [(await by('Dentro')).id], true); await wait(900);
  out.excludedList = await page.getByTestId('thumbs-excluded').innerText().catch(() => ''); must(/Dentro/.test(out.excludedList) && /ignorados e não terão miniaturas/.test(out.excludedList), 'lista dos de verificação automática desativada');
  await shot('thumbs-modal-excluded');
  await page.getByRole('switch', { name: /Pular sites quebrados/ }).click();
  await page.getByRole('switch', { name: 'Baixar og:image' }).click(); await page.getByRole('switch', { name: 'Baixar og:image' }).click(); // continua independente
  await foot('Baixar miniaturas').click(); await wait(500); out.phaseRun = await page.getByTestId('thumbs-modal').getAttribute('data-phase');
  const j = await waitThumbs(); await wait(600); await shot('thumbs-modal-done');
  out.job = j; must(j.skippedStatus >= 1 && j.skippedExcluded === 1, 'pulou quebrado/redirecionado e o excluído');
  must(await page.getByTestId('thumbs-errors').count() === 1 && /Refazer miniaturas falhadas/.test(await foot(/Refazer/).innerText()), 'erros e botão Refazer aparecem');
  out.counters = await page.getByTestId('thumbs-counters').innerText();
  // refazer só os falhados
  await foot(/Refazer miniaturas falhadas/).click(); const j2 = await waitThumbs(); out.retry = { total: j2.total, failed: j2.failed }; must(j2.total === j.failures.filter((f) => f.kind === 'failed').length, 'refazer só os falhados');
  await foot('Fechar').click();

  // ── atualizar: falha preserva a miniatura anterior
  const comOg = await by('Com og'); const st0 = (await rpc('thumbs.status', [comOg.url]))[comOg.url]; must(st0 && st0.status === 'ok', 'tinha miniatura');
  ogFail = true; await rows.filter({ hasText: 'Com og' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: /Atualizar miniatura/ }).click(); await wait(500);
  out.singleSwitches = await page.getByRole('switch').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))); must(!out.singleSwitches.some((l) => /subpastas/.test(l)), 'sem opção de subpastas para favorito');
  await page.getByRole('switch', { name: 'Atualizar miniaturas' }).click(); await foot('Atualizar miniaturas').click(); await waitThumbs(); await wait(500);
  out.preservedText = await page.getByTestId('thumbs-errors').innerText(); must(/anterior foi mantida/.test(out.preservedText), 'aviso de miniatura anterior mantida'); await shot('thumbs-modal-preserved');
  const st1 = (await rpc('thumbs.status', [comOg.url]))[comOg.url]; must(st1.status === 'ok' && st1.createdAt === st0.createdAt, 'miniatura anterior intacta');
  ogFail = false; await foot('Fechar').click();

  // ── captura: aba já aberta é reaproveitada; sem aba abre uma e fecha
  const opened = await ctx.newPage(); await opened.goto(base + '/cap'); await wait(600); const tabs0 = ctx.pages().length; hits.length = 0;
  await rpc('settings.update', { thumbnails: { captureDelayMs: 400 } });
  await page.bringToFront();
  const cap = await by('Captura'); const target = page.locator('[role=option]', { hasText: 'Captura' }).first(); await target.click({ button: 'right' }); await page.getByRole('menuitem', { name: /Atualizar miniatura/ }).click(); await wait(400);
  await page.getByRole('switch', { name: 'Baixar og:image' }).click(); await page.getByRole('switch', { name: 'Usar captura de tela' }).click();
  await foot('Baixar miniaturas').click(); await waitThumbs(); await wait(600); await shot('thumbs-capture-existing-tab');
  out.capExistingHits = hits.filter((h) => h.includes('/cap') && !h.includes('/cap2')).length; out.tabsAfterExisting = ctx.pages().length - tabs0;
  must(out.tabsAfterExisting === 0, 'aba existente reaproveitada: nenhuma aba nova ficou aberta'); must(out.capExistingHits === 0, 'não recarregou a URL (só a aba existente foi usada; hits=' + out.capExistingHits + ')');
  must(((await rpc('thumbs.status', [cap.url]))[cap.url] || {}).status === 'ok' && ((await rpc('thumbs.status', [cap.url]))[cap.url] || {}).source === 'capture', 'capturou a aba existente');
  await foot('Fechar').click();
  hits.length = 0; const tabs1 = ctx.pages().length;
  const cap2 = await by('Captura nova aba'); await page.locator('[role=option]', { hasText: 'Captura nova aba' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: /Atualizar miniatura/ }).click(); await wait(400);
  await page.getByRole('switch', { name: 'Baixar og:image' }).click(); await page.getByRole('switch', { name: 'Usar captura de tela' }).click(); await foot('Baixar miniaturas').click(); await waitThumbs(); await wait(500);
  out.cap2Hits = hits.filter((h) => h.includes('/cap2')).length; out.tabsAfterNew = ctx.pages().length - tabs1;
  must(out.cap2Hits >= 1, 'sem aba aberta: abriu uma nova'); must(out.tabsAfterNew === 0, 'aba temporária foi fechada'); must(((await rpc('thumbs.status', [cap2.url]))[cap2.url] || {}).source === 'capture', 'captura da aba nova ok');
  await foot('Fechar').click();

  // ── edição de favorito: botão de baixar miniatura abre a mesma janela
  await page.locator('[role=option]', { hasText: 'Página' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Editar' }).click(); await wait(500);
  await page.getByRole('button', { name: 'Baixar miniatura…' }).click(); await wait(500); out.dialogOpensModal = await page.getByTestId('thumbs-modal').count(); must(out.dialogOpensModal === 1, 'edição abre a janela única'); await shot('edit-dialog-thumb');
  await page.locator('.modal-foot').last().getByRole('button', { name: 'Cancelar' }).click(); await wait(300); await page.keyboard.press('Escape'); await wait(300);

  // ── Pesquisas recentes: fora da Homepage, dentro de Configurações › Busca › Histórico
  await rpc('search.addRecent', 'termo-um'); await rpc('search.addRecent', 'termo-dois');
  await page.goto(app + '#/'); await wait(1200); out.homeHasRecent = await page.getByText('Pesquisas recentes').count(); must(out.homeHasRecent === 0, 'Homepage sem pesquisas recentes');
  await page.goto(app + '#/settings/search'); await wait(900); await shot('settings-history');
  const rec = page.getByTestId('recent-searches'); must(/termo-um/.test(await rec.innerText()), 'histórico em Configurações');
  await rec.getByRole('button', { name: 'Ocultar lista' }).click(); await wait(500); out.hiddenText = await rec.innerText(); must(!/termo-um/.test(out.hiddenText) && /nada foi apagado/.test(out.hiddenText), 'lista oculta');
  must((await rpc('search.recent')).length === 2, 'ocultar não apaga o histórico'); await shot('settings-history-hidden');
  await rec.getByRole('button', { name: 'Mostrar lista' }).click();

  // ── lixeira em tempo real
  await page.goto(app + '#/'); await wait(1000); out.trash0 = await page.getByTestId('trash-count').count();
  const victim = await by('Página'); await rpc('bookmarks.delete', [victim.id]); await wait(900);
  out.trash1 = await page.getByTestId('trash-count').innerText(); must(out.trash1 === '1', 'contador da lixeira atualiza sem recarregar'); await shot('trash-count');

  out.errors = errors; must(!errors.length, 'sem erros de página: ' + errors.join('|'));
  console.log(JSON.stringify(out, null, 1)); await ctx.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0, 400)); console.error(JSON.stringify(globalThis.__out, null, 1)); process.exit(1); });
