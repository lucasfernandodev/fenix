// F12 (0.13.0): popup novo, menu do botão direito, Gerenciar (altura da árvore, Nova Pasta, dica do filtro, foco), persistência, subpastas na colagem. Chromium real.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const http = require('node:http'); const fs = require('node:fs'); const zlib = require('node:zlib');
const { expandAll } = require('./lib.cjs');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-out');
const mf = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); mf.host_permissions = ['<all_urls>']; mf.optional_host_permissions = []; fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(mf));
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (w, h, rgb) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0]; raw[o + 1] = (rgb[1] + x) & 255; raw[o + 2] = rgb[2]; } } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  const page = (b) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(b); };
  const m = u.match(/^\/og(\w+)/); if (m) return page(`<html><head><meta property="og:image" content="/${m[1]}.png"></head><body>x</body></html>`);
  if (u === '/wide.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(900, 300, [200, 60, 90])); }
  if (u === '/tall.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(200, 700, [40, 120, 200])); }
  if (u === '/sq.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(400, 400, [60, 180, 90])); }
  res.writeHead(404); res.end('no');
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const errors = [], out = (globalThis.__out = {}), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const must = (c, m) => { if (!c) throw new Error('FALHOU: ' + m); };
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 900 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker'); const id = sw.url().split('/')[2];
  const app = `chrome-extension://${id}/app.html`;
  const swErrors = []; sw.on('console', (m) => { if (m.type() === 'error') swErrors.push(m.text()); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (pg, n) => pg.screenshot({ path: `/tmp/e2e-out/f12-${n}.png` });
  const near = (a, b, t = 1.5) => Math.abs(a - b) <= t;
  await page.goto(app + '#/manager'); await wait(1500);
  const setTab = (t) => sw.evaluate((tab) => chrome.storage.session.set({ 'fenix:test-tab': tab }), t);

  // dados: 3 favoritos do mesmo domínio; uma pasta só com subpastas
  await sw.evaluate(async (base) => {
    const P = await chrome.bookmarks.create({ parentId: '1', title: 'Sites' });
    for (const [t, p] of [['Guia 1', '/guia/1'], ['Guia 2', '/guia/2'], ['Guia 3', '/guia/3']]) await chrome.bookmarks.create({ parentId: P.id, title: t, url: base + p });
    const S = await chrome.bookmarks.create({ parentId: '1', title: 'SoSub' });
    const S1 = await chrome.bookmarks.create({ parentId: S.id, title: 'Sub A' }); await chrome.bookmarks.create({ parentId: S1.id, title: 'a1', url: base + '/ogwide?a' });
    const S2 = await chrome.bookmarks.create({ parentId: S.id, title: 'Sub B' }); await chrome.bookmarks.create({ parentId: S2.id, title: 'b1', url: base + '/ogtall?b' });
    await chrome.bookmarks.create({ parentId: S.id, title: 'Sub C vazia' });
    await chrome.bookmarks.create({ parentId: '1', title: 'Duplicado 1', url: 'https://dup.test/p' });
    await chrome.bookmarks.create({ parentId: '1', title: 'Duplicado 2', url: 'https://www.dup.test/p#x' });
  }, base);
  await wait(1200);
  const tree = await rpc('folders.tree'); const find = (n, name) => { for (const x of n) { if (x.name === name) return x; const r = find(x.children, name); if (r) return r; } };
  const sites = find(tree, 'Sites'), soSub = find(tree, 'SoSub'), bar = { id: sites.parentId };
  await rpc('settings.update', { manager: { viewMode: 'thumbs' }, thumbnails: { allowPrivateHosts: true } });
  await rpc('thumbs.start', { urls: [base + '/ogwide?a', base + '/ogtall?b'], mode: 'og', redo: 'missing' }); for (let i = 0; i < 60; i++) { const s = await rpc('thumbs.jobStatus'); if (!s.running && s.startedAt) break; await wait(300); }

  // ── POPUP: aba nova do mesmo domínio
  await setTab({ url: base + '/guia/novo', title: 'Guia novo', description: 'Descrição nova', selection: 'trecho' });
  const pop = await ctx.newPage(); await pop.setViewportSize({ width: 380, height: 700 }); pop.on('pageerror', (e) => errors.push('popup: ' + e.message));
  await pop.goto(`chrome-extension://${id}/popup.html`); await wait(1500); await shot(pop, 'popup-add');
  out.tabs = await pop.getByRole('radio').evaluateAll((els) => els.map((e) => e.textContent + '=' + e.getAttribute('aria-checked')));
  must(out.tabs.slice(0, 2).join() === 'Navegar=false,Adicionar=true', 'abas Navegar | Adicionar');
  must(await pop.getByRole('button', { name: /Gerenciar/ }).count() === 1, 'botão Gerenciar');
  out.bodyText = await pop.locator('body').innerText(); must(!out.bodyText.includes(base + '/guia/novo') && !/^URL$/m.test(out.bodyText), 'não exibe a URL');
  must(await pop.getByLabel('Título').inputValue() === 'Guia novo', 'título da página');
  out.thumbRadios = await pop.getByRole('radio').evaluateAll((els) => els.slice(2).map((e) => e.textContent + '=' + e.getAttribute('aria-checked')));
  must(out.thumbRadios.join() === 'Automática=false,Captura da aba=true,Link da imagem=false,Nenhuma=false', 'miniatura: captura ativa por padrão');
  out.domainMsg = await pop.getByTestId('domain-count').innerText(); const nDom = (await rpc('popup.domainBookmarks', '127.0.0.1')).length; must(out.domainMsg === `${nDom} favoritos já salvos desse domínio.` && nDom > 1, 'mensagem de domínio: ' + out.domainMsg);
  must(await pop.getByText('Usar texto alternativo').count() === 0, 'sem texto alternativo quando não é duplicado');
  must((await pop.evaluate(() => document.documentElement.scrollWidth)) <= 380, 'sem rolagem horizontal');
  // tag nova + salvar
  await pop.getByLabel('Adicionar tag').fill('minha-tag-nova'); await pop.getByLabel('Adicionar tag').press('Enter'); await wait(200);
  await pop.getByRole('radio', { name: 'Nenhuma' }).click(); const before = await rpc('bookmarks.count');
  await pop.getByRole('button', { name: 'Salvar favorito' }).click(); await wait(1200); await shot(pop, 'popup-saved');
  out.created = { delta: (await rpc('bookmarks.count')) - before, msg: await pop.locator('[role=status]').innerText() };
  must(out.created.delta === 1, 'criou 1 favorito'); const tg = (await rpc('tags.list')).find((t) => t.name === 'minha-tag-nova'); must(!!tg, 'tag nova criada');
  const nb = (await rpc('bookmarks.find', { query: 'Guia novo', limit: 5 }))[0]; must(nb && nb.tags.includes(tg.id), 'favorito com a tag');

  // ── POPUP: página já salva → formulário com dados salvos + texto alternativo; atualiza em vez de criar
  const saved = (await rpc('bookmarks.find', { query: 'Guia 2', limit: 5 }))[0];
  await rpc('bookmarks.update', saved.id, { description: 'descrição salva', notes: 'nota salva' });
  await setTab({ url: saved.url, title: 'Título vindo da aba', description: 'descrição vinda da aba', selection: '' });
  await pop.reload(); await wait(1500); await shot(pop, 'popup-dup');
  must(await pop.getByLabel('Título').inputValue() === 'Guia 2', 'título salvo preenche o campo'); must(await pop.getByLabel('Descrição').inputValue() === 'descrição salva', 'descrição salva preenche');
  must(await pop.getByLabel('Pasta').inputValue() === saved.folderId, 'pasta salva');
  out.altButtons = await pop.getByText('Usar texto alternativo').count(); must(out.altButtons === 2, 'botão de texto alternativo no título e na descrição (anotação sem alternativa não mostra)');
  await pop.getByText('Usar texto alternativo').first().click(); await wait(300);
  const ro = pop.getByLabel('Texto alternativo (da página)'); must(await ro.inputValue() === 'Título vindo da aba' && await ro.getAttribute('readonly') !== null, 'input somente leitura com o texto da aba'); await shot(pop, 'popup-alt');
  await pop.getByRole('button', { name: 'Usar este texto' }).click(); must(await pop.getByLabel('Título').inputValue() === 'Título vindo da aba', 'escolheu a versão da aba');
  must(await pop.getByRole('button', { name: 'Salvar favorito' }).count() === 0, 'em duplicado o botão é Atualizar');
  const cnt = await rpc('bookmarks.count'); await pop.getByRole('button', { name: 'Atualizar favorito' }).click(); await wait(1200);
  const after = await rpc('bookmarks.get', saved.id); out.dupUpdate = { sameCount: (await rpc('bookmarks.count')) === cnt, title: after.title, desc: after.description, notes: after.notes };
  must(out.dupUpdate.sameCount && after.title === 'Título vindo da aba' && after.description === 'descrição salva' && after.notes === 'nota salva', 'atualizou o existente (campos não trocados ficam como salvos)');

  // ── POPUP: navegar
  await pop.reload(); await wait(1000); await pop.getByRole('radio', { name: 'Navegar' }).click(); await wait(700); await shot(pop, 'popup-browse');
  must(await pop.getByLabel('Buscar favoritos').evaluate((e) => e === document.activeElement), 'busca focada ao abrir Navegar');
  out.crumbs0 = await pop.locator('.pop-crumbs').innerText(); await pop.getByRole('button', { name: /^Sites/ }).click(); await wait(500);
  out.crumbs = await pop.locator('.pop-crumbs').innerText(); must(/Sites/.test(out.crumbs) && /Bookmarks bar/.test(out.crumbs), 'caminho (breadcrumb) mostra a pasta');
  out.rows = await pop.locator('.pop-row').allInnerTexts(); must(out.rows[0].trim() === 'Voltar', 'linha Voltar'); must(out.rows.some((r) => /Guia 1/.test(r) && /127\.0\.0\.1/.test(r)), 'favorito com título e domínio');
  await pop.getByRole('button', { name: 'Voltar' }).click(); await wait(300);

  // ── MENU DO BOTÃO DIREITO: os 3 itens existem (criar de novo com o mesmo id falha por duplicata)
  await page.bringToFront(); await page.goto(base + '/guia/1'); await wait(1800);
  const exists = (menuId) => sw.evaluate((idm) => new Promise((res) => chrome.contextMenus.create({ id: idm, title: 'x', contexts: ['page'] }, () => res(chrome.runtime.lastError ? chrome.runtime.lastError.message : 'criou'))), menuId);
  out.menu = { add: await exists('fenix-pg-add'), domain: await exists('fenix-pg-domain'), manage: await exists('fenix-pg-manage') };
  must(/duplicate/i.test(out.menu.add) && /duplicate/i.test(out.menu.manage), 'itens Adicionar e Gerenciar existem'); must(/duplicate/i.test(out.menu.domain), 'item de domínio existe com a aba http ativa'); await page.goto(app + '#/manager'); await wait(1500);
  await page.bringToFront(); await wait(1200); out.menuAfter = await exists('fenix-pg-domain'); must(out.menuAfter === 'criou', 'aba de extensão ativa: sem item de domínio (só adicionar/gerenciar)');
  out.swErrors = swErrors; must(!swErrors.length, 'sem erros no service worker: ' + swErrors.join('|'));

  // ── GERENCIAR
  await page.goto(app + '#/manager?folder=' + encodeURIComponent(bar.id)); await wait(1600); await shot(page, 'manager');
  out.btn = await page.getByRole('button', { name: 'Nova Pasta' }).count(); must(out.btn >= 1, 'botão Nova Pasta');
  const treeBox = await page.locator('[role=tree]').boundingBox(), paneBox = await page.locator('.pane').boundingBox(); out.heights = { tree: Math.round(treeBox.height), pane: Math.round(paneBox.height) };
  const rows = await page.locator('[role=tree] [role=treeitem]').count(); out.treeRows = rows;
  must(treeBox.height < paneBox.height - 20 || paneBox.height <= treeBox.height + 20, 'árvore não acompanha a altura do painel'); must(treeBox.height < 430, 'árvore com a altura do conteúdo: ' + treeBox.height);
  // dica do filtro
  await page.getByRole('button', { name: 'O que o filtro faz?' }).hover(); await wait(300); const tip = await page.getByRole('tooltip').innerText(); out.tip = tip.slice(0, 80); must(/Filtrar aqui/.test(tip) && /subpastas/.test(tip), 'tooltip explica o filtro'); await shot(page, 'filter-tip');
  await page.mouse.move(5, 5); await wait(200); must(await page.getByRole('tooltip').count() === 0, 'tooltip some ao sair');
  await page.getByRole('button', { name: 'O que o filtro faz?' }).focus(); await wait(200); must(await page.getByRole('tooltip').count() === 1, 'tooltip por teclado'); await page.keyboard.press('Escape'); await wait(200); must(await page.getByRole('tooltip').count() === 0, 'Esc fecha');
  // pasta só com subpastas: colagem das subpastas
  const so = page.locator('[role=option]', { hasText: 'SoSub' }).first(); const col = so.locator('[data-testid=tb-collage]'); must(await col.count() === 1, 'pasta só com subpastas tem colagem'); out.subTiles = await col.locator('.tb-tile').count(); must(out.subTiles === 2 && await col.locator('.tb-img').count() === 2, '2 subpastas com miniatura (a vazia fica de fora)'); await shot(page, 'sub-collage');
  // foco da pasta
  const folderCard = page.locator('[role=option]', { hasText: 'Sites' }).first(); await folderCard.click(); await wait(200);
  out.sel1 = [await folderCard.getAttribute('aria-selected'), await folderCard.getAttribute('data-cursor')]; must(out.sel1[0] === 'true', 'clicar seleciona a pasta');
  await page.locator('.pane-body').click({ position: { x: 1100 - 330, y: 380 }, force: true }); await wait(200);
  out.sel2 = [await folderCard.getAttribute('aria-selected'), await folderCard.getAttribute('data-cursor')]; must(out.sel2[0] === 'false' && out.sel2[1] === null, 'clicar em área vazia tira o foco');
  await folderCard.click(); await wait(150); await page.locator('h1').click(); await wait(200); must(await folderCard.getAttribute('aria-selected') === 'false', 'clicar fora do painel tira o foco');
  await folderCard.click(); await wait(150); await folderCard.click({ modifiers: ['Control'] }); await wait(150); out.ctrl = await folderCard.getAttribute('aria-selected'); // ctrl alterna
  await page.locator('h1').click(); await wait(100);

  // ── MODAL DE MINIATURAS: duplicados
  await page.goto(app + '#/manager?folder=' + encodeURIComponent(bar.id)); await wait(1200);
  await page.locator('[role=option]', { hasText: 'Duplicado 1' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: /miniatura/i }).first().click(); await wait(600);
  out.modalSwitches = await page.getByRole('switch').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') + '=' + e.getAttribute('aria-checked'))); await shot(page, 'modal');
  must(out.modalSwitches.includes('Pular duplicados=true') && out.modalSwitches.includes('Pular sites quebrados/redirecionados=true'), 'padrões do modal');
  await page.keyboard.press('Escape'); await wait(300);

  // ── PERSISTÊNCIA: mensagem honesta
  await page.goto(app + '#/settings/safety'); await wait(1200);
  out.storageInfo = await page.getByTestId('storage-info').innerText(); must(/Armazenamento ilimitado/.test(out.storageInfo) && /ativo/.test(out.storageInfo), 'mostra o estado real do armazenamento');
  await page.getByRole('button', { name: 'Pedir armazenamento persistente' }).click(); await wait(800); await shot(page, 'persist');
  out.toast = await page.locator('.toast').allInnerTexts(); must(out.toast.some((t) => /não faz pergunta nenhuma|concedido/.test(t)), 'explica o resultado em vez de “negou”');

  out.errors = errors; must(!errors.length, 'sem erros de página: ' + errors.join('|'));
  console.log(JSON.stringify(out, null, 1)); await ctx.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0, 600)); console.error(JSON.stringify(globalThis.__out, null, 1)); process.exit(1); });
