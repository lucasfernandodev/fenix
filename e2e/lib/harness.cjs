// Base comum dos e2e: abre o Chromium real com a extensão (cópia própria do dist + perfil próprio, então as specs rodam em paralelo).
// Cada spec: `run('nome', async (h) => { ... h.must(cond, 'o que deveria valer') })`. Falhou um `must`, uma exceção, erro de página ou erro do service worker → saída ≠ 0.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process'); const fs = require('node:fs'); const path = require('node:path');
const { startFixtures } = require('./fixtures.cjs');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, t = 1.5) => Math.abs(a - b) <= t;

/** A árvore do Gerenciar começa recolhida: abre todas as pastas. */
async function expandAll(page) {
  for (let k = 0; k < 5; k++) {
    const t = page.locator('.tree-twisty[aria-expanded=false]'); const n = await t.count(); if (!n) break;
    for (let i = n - 1; i >= 0; i--) await t.nth(i).click();
    await wait(150);
  }
}

async function launch(name, { viewport = { width: 1280, height: 900 }, manifest } = {}) {
  const tag = `${name}-${process.pid}`, dir = `/tmp/fenix-e2e-${tag}`, out = '/tmp/e2e-out';
  execSync(`rm -rf ${dir} && cp -r ${path.join(__dirname, '..', '..', 'dist')} ${dir} && mkdir -p ${out}`);
  const mf = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, 'utf8')); mf.host_permissions = ['<all_urls>']; mf.optional_host_permissions = []; // só a CÓPIA é alterada
  if (manifest) manifest(mf); fs.writeFileSync(`${dir}/manifest.json`, JSON.stringify(mf));
  const ctx = await chromium.launchPersistentContext(`/tmp/fx-prof-${tag}`, { headless: false, acceptDownloads: true, args: ['--headless=new', `--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--no-sandbox'], viewport });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errors = [], swErrors = [];
  sw.on('console', (m) => { if (m.type() === 'error') swErrors.push(m.text()); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  const h = {
    ctx, sw, id, page, errors, swErrors, wait, near, expandAll, out: {}, fixtures: await startFixtures(),
    app: `chrome-extension://${id}/app.html`, popupUrl: `chrome-extension://${id}/popup.html`,
    must: (c, msg) => { if (!c) throw new Error('FALHOU: ' + msg); },
    /** Chama a API da extensão (a mesma que a interface usa). */
    rpc: (method, ...args) => page.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [method, args]),
    shot: (pg, n) => pg.screenshot({ path: `${out}/${name}-${n}.png` }),
    boxes: (sel, pg = page) => pg.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })),
    /** Roda código no service worker (chrome.bookmarks, chrome.tabs…). */
    inSw: (fn, arg) => sw.evaluate(fn, arg),
    /** Lista os favoritos nativos do Chrome como `Pasta/Subpasta/Título <url>`. */
    native: () => sw.evaluate(async () => { const t = await chrome.bookmarks.getTree(); const o = []; const w = (n, p) => { for (const c of n.children ?? []) { o.push(p + c.title + (c.url ? ' <' + c.url + '>' : '')); w(c, p + c.title + '/'); } }; w(t[0], ''); return o; }),
    setTab: (t) => sw.evaluate((tab) => chrome.storage.session.set({ 'fenix:test-tab': tab }), t),
    /** Espera o job de miniaturas terminar. */
    waitThumbs: async () => { for (let i = 0; i < 80; i++) { const s = await h.rpc('thumbs.jobStatus'); if (!s.running && s.startedAt) return s; await wait(250); } throw new Error('miniaturas não terminaram'); },
    folderByName: async (name2) => { const find = (n) => { for (const x of n) { if (x.name === name2) return x; const r = find(x.children); if (r) return r; } }; return find(await h.rpc('folders.tree')); },
    close: async () => { await ctx.close(); h.fixtures.close(); execSync(`rm -rf ${dir} /tmp/fx-prof-${tag}`); },
  };
  h.base = h.fixtures.base;
  return h;
}

/** Executa uma spec; imprime o resumo (`out`) e sai com ≠ 0 em qualquer falha. */
async function run(name, fn, opts) {
  let h, failure = null;
  try { h = await launch(name, opts); await fn(h); } catch (e) { failure = e; }
  if (h) {
    const bad = [...h.errors.map((e) => 'página: ' + e), ...h.swErrors.map((e) => 'service worker: ' + e)];
    if (!failure && bad.length) failure = new Error('erros: ' + bad.join(' | '));
    console.log(JSON.stringify(h.out, null, 1));
    await h.close().catch(() => undefined);
  }
  if (failure) { console.error(String(failure.message || failure).slice(0, 700)); process.exit(1); }
}
module.exports = { run, launch, expandAll, wait, near };
