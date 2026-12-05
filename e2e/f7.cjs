// F7: miniaturas (og, captura, manual, lote), grupos de sites. Chromium real + servidor local.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const http = require('node:http'); const fs = require('node:fs'); const zlib = require('node:zlib');
execSync('rm -rf /tmp/fenix-e2e && cp -r dist /tmp/fenix-e2e && mkdir -p /tmp/e2e-out');
const mf = JSON.parse(fs.readFileSync('/tmp/fenix-e2e/manifest.json', 'utf8')); mf.host_permissions = ['<all_urls>']; mf.permissions = [...new Set([...mf.permissions, 'tabs'])]; mf.optional_host_permissions = []; fs.writeFileSync('/tmp/fenix-e2e/manifest.json', JSON.stringify(mf));
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (w, h, rgb) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0]; raw[o + 1] = (rgb[1] + x * 2) & 255; raw[o + 2] = rgb[2]; } } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const hits = [];
const server = http.createServer((req, res) => {
  hits.push(req.method + ' ' + req.url); const u = req.url.split('?')[0];
  if (u === '/og') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html><head><script>var s="</head>";</script><meta property="og:image" content="/img.png"><title>og</title></head><body>og</body></html>'); }
  if (u === '/icononly') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html><head><link rel="icon" href="/ico.png" sizes="32x32"></head><body>x</body></html>'); }
  if (u === '/cap') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html><body style="margin:0;background:linear-gradient(135deg,#c33,#36c);color:#fff;font:700 64px sans-serif"><h1>CAPTURA</h1></body></html>'); }
  if (u === '/cf') { res.writeHead(403, { 'cf-mitigated': 'challenge' }); return res.end('challenge'); }
  if (u === '/img.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(600, 315, [200, 60, 90])); }
  if (u === '/ico.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(32, 32, [20, 120, 220])); }
  if (u === '/manual.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(300, 300, [30, 180, 90])); }
  res.writeHead(404); res.end('no');
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const errors = [], out = (globalThis.__out = {}), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = await chromium.launchPersistentContext('/tmp/fx-prof-' + Date.now(), { headless: false, args: ['--headless=new', '--disable-extensions-except=/tmp/fenix-e2e', '--load-extension=/tmp/fenix-e2e', '--no-sandbox'], viewport: { width: 1280, height: 900 } });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const app = `chrome-extension://${sw.url().split('/')[2]}/app.html`;
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const rpc = (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]);
  const shot = (n) => page.screenshot({ path: `/tmp/e2e-out/f7-${n}.png` });
  const job = async () => { for (let i = 0; i < 80; i++) { const s = await rpc('thumbs.jobStatus'); if (!s.running && s.startedAt) return s; await wait(300); } };
  const fid = await sw.evaluate(async (base) => {
    const T = await chrome.bookmarks.create({ parentId: '2', title: 'Pasta T' });
    for (const [t, p] of [['Com og', '/og'], ['Só ícone', '/icononly'], ['Para captura', '/cap'], ['Bloqueado', '/cf'], ['Quebrado', '/gone']]) await chrome.bookmarks.create({ parentId: T.id, title: t, url: base + p });
    return T.id;
  }, base);
  await page.goto(app + '#/manager'); await wait(1200);
  await rpc('settings.update', { thumbnails: { allowPrivateHosts: true, captureDelayMs: 500 }, manager: { viewMode: 'thumbs' }, links: { allowPrivateHosts: true } });
  const tree = await rpc('folders.tree'); const flat = (ns) => ns.flatMap((n) => [n, ...flat(n.children)]); const T = flat(tree).find((n) => n.name === 'Pasta T');
  await page.goto(app + `#/manager?folder=${T.id}`); await wait(1200);
  out.viewButtons = await page.getByRole('button', { name: /miniaturas/i }).allInnerTexts();

  // ── lote og (auto = og, cai na captura)
  await page.getByRole('button', { name: 'Baixar miniaturas' }).click(); await wait(300); await page.getByRole('switch', { name: 'Usar captura de tela' }).click(); // og + captura = auto
  await page.locator('.modal-foot').getByRole('button', { name: 'Baixar miniaturas' }).click(); await wait(400); await shot('running');
  out.job = await job(); await wait(800); await page.locator('.modal-foot').getByRole('button', { name: 'Fechar' }).click(); await wait(300); await shot('thumbs-view');
  const st = await rpc('thumbs.status', ['/og', '/icononly', '/cap', '/cf', '/gone'].map((p) => base + p));
  out.status = Object.fromEntries(Object.entries(st).map(([u, v]) => [u.replace(base, ''), v.status + ':' + (v.source || '-') + (v.reason ? ' (' + v.reason + ')' : '')]));
  out.attemptsGone = st[base + '/gone']?.attempts;
  out.cards = await page.locator('.card-item').count(); out.thumbImgs = await page.locator('.card-item-thumb').count();
  out.thumbGeo = await page.evaluate(() => [...document.querySelectorAll('.card-item-thumb')].map((i) => ({ w: i.naturalWidth, h: i.naturalHeight, boxW: Math.round(i.getBoundingClientRect().width), boxH: Math.round(i.getBoundingClientRect().height) })));
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  out.hitsPaths = hits.reduce((m, h) => { const k = h.split(' ')[1].split('?')[0]; m[k] = (m[k] || 0) + 1; return m; }, {});

  // ── manual: link da imagem pelo diálogo de edição
  await page.locator('.card-item', { hasText: 'Quebrado' }).getByRole('button', { name: /Editar/ }).click(); await wait(300);
  await page.getByRole('radio', { name: 'Link da imagem' }).click(); await page.getByLabel('Endereço da imagem').fill(base + '/manual.png'); await shot('edit-dialog');
  await page.locator('.modal').getByRole('button', { name: 'Salvar' }).click(); await wait(1500);
  out.manualStatus = (await rpc('thumbs.status', [base + '/gone']))[base + '/gone']?.source;
  // refazer falhas não troca imagem boa; captura feita não é trocada por og
  await rpc('thumbs.start', { folderId: T.id, mode: 'og', redo: 'all' }); out.redoJob = await job();
  out.afterRedo = Object.fromEntries(Object.entries(await rpc('thumbs.status', ['/og', '/cap', '/gone'].map((p) => base + p))).map(([u, v]) => [u.replace(base, ''), v.status + ':' + v.source]));

  // ── settings
  await page.goto(app + '#/settings/thumbnails'); await wait(900); await shot('settings');
  out.usageText = await page.locator('.card p').filter({ hasText: 'miniaturas' }).first().innerText();
  await page.getByLabel('Endereço para testar').fill(base + '/cf'); await page.getByRole('button', { name: 'Ver resposta' }).click(); await wait(400);
  out.respModal = (await page.locator('.modal').innerText()).slice(0, 120).replace(/\n/g, ' | '); await page.locator('.modal-foot').getByRole('button', { name: 'Fechar' }).click();

  // ── carrossel com miniaturas
  await rpc('home.setCarousels', [{ folderPath: 'Other bookmarks / Pasta T', hidden: false, layout: 'comfortable', itemsVisible: 0, thumbs: true, sort: 'default' }]).catch(async () => { await rpc('settings.update', { carousels: { items: [{ folderPath: 'Other bookmarks / Pasta T', hidden: false, layout: 'comfortable', itemsVisible: 0, thumbs: true, sort: 'default' }] } }); });
  await page.goto(app + '#/'); await wait(1500); await shot('home-carousel');
  out.carouselThumbs = await page.locator('.ccard-thumb').count();

  // ── grupos
  await page.goto(app + '#/groups'); await wait(600); await shot('groups-empty');
  await page.getByRole('button', { name: 'Novo grupo' }).first().click(); await page.getByLabel('Nome').fill('Estudo de teste'); await page.locator('.modal').getByRole('button', { name: 'Salvar' }).click(); await wait(800);
  out.groupUrl = page.url();
  const extra = await ctx.newPage(); await extra.goto(base + '/og'); await page.bringToFront();
  await page.getByRole('button', { name: 'Adicionar sites' }).click(); await wait(600); await shot('add-tabs');
  out.tabRows = await page.locator('.grp-pick-row').allInnerTexts();
  await page.locator('.grp-pick-row', { hasText: '/og' }).first().locator('input').check().catch(() => undefined);
  await page.getByRole('radio', { name: 'Favoritos' }).click(); await page.getByLabel('Buscar favoritos').fill('Para captura'); await wait(600);
  await page.locator('.grp-pick-row').first().locator('input').check(); await shot('add-bookmarks');
  await page.locator('.modal').getByRole('button', { name: /^Adicionar/ }).click(); await wait(900);
  out.items = await page.locator('.list-row .chk-title').allInnerTexts();
  await page.getByRole('button', { name: 'Adicionar sites' }).click(); await wait(500); await page.getByRole('radio', { name: 'Favoritos' }).click(); await page.getByLabel('Buscar favoritos').fill('Para captura'); await wait(600);
  out.lockedRow = await page.locator('.grp-pick-row[data-present]').allInnerTexts(); await page.locator('.modal-foot').getByRole('button', { name: 'Cancelar' }).click();
  await page.locator('.page-head').getByRole('button', { name: /^Baixar miniaturas/ }).click(); await wait(300); await page.getByRole('switch', { name: 'Usar captura de tela' }).click();
  await page.locator('.modal-foot').getByRole('button', { name: 'Baixar miniaturas' }).click(); out.gJob = await job(); await wait(800); await page.locator('.modal-foot').getByRole('button', { name: 'Fechar' }).click(); await wait(300); await shot('group-detail');
  const before = (await ctx.pages()).length; await page.getByRole('button', { name: 'Abrir todos' }).click(); await wait(1500); out.tabsOpened = (await ctx.pages()).length - before;
  await page.goto(app + '#/groups'); await wait(900); await shot('groups-list'); out.collageImgs = await page.locator('.grp-collage img').count();
  await page.getByRole('button', { name: 'Duplicar Estudo de teste' }).click({ force: true }); await wait(600); out.groupCount = await page.locator('.grp-card').count();
  out.errors = errors; console.log(JSON.stringify(out, null, 1)); await ctx.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0, 400)); console.error(JSON.stringify(globalThis.__out, null, 1)); process.exit(1); });
