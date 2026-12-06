// F11 (0.12.0): miniaturas normalizadas (16:10), espaço reservado colorido e centralizado, cards por linha, colagem nas pastas. Chromium real.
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
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f11-${n}.png` });
  const near = (a, b, t = 1.5) => Math.abs(a - b) <= t;
  const boxes = (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));

  await page.goto(app + '#/manager'); await wait(1500);
  await rpc('settings.update', { manager: { viewMode: 'thumbs' }, thumbnails: { allowPrivateHosts: true } });
  await sw.evaluate(async (base) => {
    const P = await chrome.bookmarks.create({ parentId: '1', title: 'Pasta Teste' });
    for (const [t, p] of [['Larga', '/ogwide'], ['Alta', '/ogtall'], ['Quadrada', '/ogsq'], ['Sem imagem A', '/semA'], ['Sem imagem B', '/semB']]) await chrome.bookmarks.create({ parentId: P.id, title: t, url: base + p });
    const C = await chrome.bookmarks.create({ parentId: '1', title: 'Colagem' });
    for (const [t, p] of [['c1', '/ogwide?1'], ['c2', '/ogtall?2'], ['c3', '/semC'], ['c4', '/semD'], ['c5', '/semE']]) await chrome.bookmarks.create({ parentId: C.id, title: t, url: base + p });
    const S = await chrome.bookmarks.create({ parentId: '1', title: 'SoPastas' }); await chrome.bookmarks.create({ parentId: S.id, title: 'Filha' });
    await chrome.bookmarks.create({ parentId: '1', title: 'Vazia' });
  }, base);
  await wait(1200);
  const tree = await rpc('folders.tree'); const find = (n, name) => { for (const x of n) { if (x.name === name) return x; const r = find(x.children, name); if (r) return r; } };
  const pasta = find(tree, 'Pasta Teste'), colagem = find(tree, 'Colagem'), bar = { id: pasta.parentId };
  for (const f of [pasta, colagem]) { await rpc('thumbs.start', { folderId: f.id, mode: 'og', redo: 'missing' }); for (let i = 0; i < 60; i++) { const s = await rpc('thumbs.jobStatus'); if (!s.running && s.startedAt) break; await wait(300); } await wait(400); }

  // ── 1. tamanho normalizado
  await page.goto(app + '#/manager?folder=' + encodeURIComponent(pasta.id)); await wait(1500); await shot('normalizado');
  const bs = await boxes('[role=option] .tb'); out.pastaBoxes = bs.map((b) => [Math.round(b.w), Math.round(b.h)]);
  must(bs.length === 5, '5 cards com .tb'); must(bs.every((b) => near(b.w, bs[0].w) && near(b.h, bs[0].h)), 'todas as miniaturas têm o mesmo tamanho'); must(near(bs[0].w / bs[0].h, 1.6, 0.03), 'proporção 16:10');
  const imgs = await page.locator('[role=option] .tb-img').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(), p = e.parentElement.getBoundingClientRect(); return { w: r.width, h: r.height, pw: p.width, ph: p.height, fit: getComputedStyle(e).objectFit, nw: e.naturalWidth, nh: e.naturalHeight }; }));
  out.imgs = imgs.map((i) => `${i.nw}x${i.nh}→${Math.round(i.w)}x${Math.round(i.h)} ${i.fit}`); must(imgs.length === 3 && imgs.every((i) => near(i.w, i.pw) && near(i.h, i.ph) && i.fit === 'cover'), 'imagens de formatos diferentes preenchem o quadro (cover)');

  // ── 2. espaço reservado: centralizado + fundo gerado
  const ph = await page.locator('[data-testid=tb-placeholder]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const g = e.firstElementChild?.getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, gx: g ? g.x + g.width / 2 : null, gy: g ? g.y + g.height / 2 : null, bg: getComputedStyle(e).backgroundImage, hue: e.dataset.hue }; }));
  out.placeholders = ph.length; must(ph.length >= 2, 'há espaços reservados'); out.phBg = ph.map((p) => p.bg.slice(0, 70));
  must(ph.every((p) => p.gx !== null && near(p.cx, p.gx) && near(p.cy, p.gy)), 'ícone centralizado no quadro'); must(ph.every((p) => /linear-gradient/.test(p.bg)), 'fundo em gradiente gerado');

  // ── 3. cards por linha
  const perRow = async () => { const b = await boxes('[role=option]'); return b.filter((x) => near(x.y, b[0].y, 2)).length; };
  out.auto = await perRow();
  await page.getByLabel('Cards por linha').selectOption('3'); await wait(600); out.row3 = await perRow(); must(out.row3 === 3, '3 por linha'); await shot('3-por-linha');
  const w3 = (await boxes('[role=option]'))[0].w; await page.getByLabel('Cards por linha').selectOption('5'); await wait(600); out.row5 = await perRow(); must(out.row5 === 5, '5 por linha'); const w5 = (await boxes('[role=option]'))[0].w; must(w5 < w3, 'cards menores com mais colunas'); await shot('5-por-linha');
  must((await rpc('settings.get')).manager.cardsPerRow === 5, 'opção gravada');
  await page.setViewportSize({ width: 560, height: 900 }); await wait(700); out.row5narrow = await perRow(); must(out.row5narrow < 5 && out.row5narrow >= 1, 'janela estreita reduz as colunas: ' + out.row5narrow);
  const nb = await boxes('[role=option]'); must(nb.every((b) => b.w >= 90), 'cards nunca ficam menores que ~96px'); const pr = await boxes('.pane-body'); must(nb.every((b) => b.x + b.w <= pr[0].x + pr[0].w + 1), 'sem estourar o painel'); await shot('5-estreito');
  await page.setViewportSize({ width: 1280, height: 900 }); await wait(500);
  await page.getByLabel('Cards por linha').selectOption('0'); await wait(500); out.autoAgain = await perRow(); must(out.autoAgain === out.auto, 'automático volta');
  await page.getByLabel('Cards por linha').selectOption('8'); await wait(500); await shot('8-por-linha'); out.row8 = await perRow(); await page.getByLabel('Cards por linha').selectOption('0');

  // ── 4. colagem das pastas
  await page.goto(app + '#/manager?folder=' + encodeURIComponent(bar.id)); await wait(1600); await shot('colagem');
  const cards = page.locator('[role=option]', { hasText: 'Colagem' }).first();
  const col = cards.locator('[data-testid=tb-collage]'); must(await col.count() === 1, 'pasta com favoritos tem colagem');
  out.collageN = await col.getAttribute('data-n'); must(out.collageN === '4', 'colagem usa 4 (de 5)');
  const cb = (await col.boundingBox()), badge = (await col.locator('.tb-folder-badge').boundingBox());
  must(badge.x - cb.x < 14 && (cb.y + cb.height) - (badge.y + badge.height) < 14, 'ícone da pasta no canto inferior esquerdo'); out.badge = [Math.round(badge.x - cb.x), Math.round(cb.y + cb.height - badge.y - badge.height)];
  const tiles = await col.locator('.tb-tile').count(); const withImg = await col.locator('.tb-tile .tb-img').count(); out.tiles = [tiles, withImg]; must(tiles === 4 && withImg === 2, '2 com miniatura + 2 só ícone');
  out.collageSize = Math.round(cb.width) + 'x' + Math.round(cb.height); const regular = (await boxes('[role=option]:has-text("Larga") .tb'))[0]; void regular;
  const soP = page.locator('[role=option]', { hasText: 'SoPastas' }).first(); must(await soP.locator('[data-testid=tb-collage]').count() === 0, 'pasta só com pastas: ícone'); must(await soP.locator('.tb-ph svg').count() === 1, 'ícone de pasta no espaço reservado');
  must(await page.locator('[role=option]', { hasText: 'Vazia' }).first().locator('[data-testid=tb-collage]').count() === 0, 'pasta vazia: ícone');
  const sizes = await boxes('[role=option] .tb'); must(sizes.every((b) => near(b.w, sizes[0].w) && near(b.h, sizes[0].h)), 'colagem, ícone e miniaturas têm o mesmo tamanho');
  // tema claro
  await rpc('settings.update', { appearance: { theme: 'light' } }); await wait(800); await shot('colagem-claro');
  const lightBg = await page.locator('[data-testid=tb-placeholder]').first().evaluate((e) => getComputedStyle(e).backgroundImage); const lum = lightBg.match(/\d+/g).slice(1, 4).map(Number); out.lightBg = lightBg; must(Math.min(...lum) > 140, 'gradiente claro no tema claro: ' + lightBg.slice(0, 80)); await rpc('settings.update', { appearance: { theme: 'dark' } });
  // desativar
  await rpc('settings.update', { manager: { folderPreviews: false } }); await wait(900); out.collageOff = await page.locator('[data-testid=tb-collage]').count(); must(out.collageOff === 0, 'sem colagem quando desativada'); await shot('colagem-desligada');
  await page.goto(app + '#/settings/manager'); await wait(900); out.settingsUi = [await page.getByLabel('Cards por linha (modo Miniaturas)').count(), await page.getByText('Prévia do conteúdo nas pastas').count()]; must(out.settingsUi[0] === 1 && out.settingsUi[1] === 1, 'opções nas configurações'); await shot('config');
  await rpc('settings.update', { manager: { folderPreviews: true } });
  out.errors = errors; must(!errors.length, 'sem erros de página: ' + errors.join('|'));
  console.log(JSON.stringify(out, null, 1)); await ctx.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0, 500)); console.error(JSON.stringify(globalThis.__out, null, 1)); process.exit(1); });
