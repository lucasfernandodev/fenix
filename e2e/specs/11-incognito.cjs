// Essencial 11 (0.18.0): destaque alaranjado no modo anônimo (todas as telas) e nova aba anônima → página inicial do Fenix.
const { chromium } = require('playwright'); const { execSync } = require('node:child_process'); const fs = require('node:fs');
const { run } = require('../lib/harness.cjs');
run('incognito', async (h) => {
  const { page, app, popupUrl, wait, must } = h;
  const acc = (pg) => pg.evaluate(() => ({ attr: document.documentElement.getAttribute('data-incognito'), accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), btn: (() => { const b = document.querySelector('.btn--primary'); return b ? getComputedStyle(b).backgroundColor : null; })() }));

  // janela normal: cor escolhida (padrão azul), sem marca de anônimo
  await page.goto(app + '#/settings/general'); await wait(1200);
  let n = await acc(page); must(n.attr === null && n.accent.toLowerCase() === '#6ea8fe', 'normal usa a cor escolhida: ' + JSON.stringify(n));
  await h.rpc('settings.update', { appearance: { accent: '#22aa55' } }); await wait(500);
  n = await acc(page); must(n.accent.toLowerCase() === '#22aa55', 'normal segue a cor escolhida pelo usuário: ' + n.accent);

  // simula janela anônima (inIncognitoContext = true) antes de qualquer script da página
  const stub = () => { try { Object.defineProperty(chrome.extension, 'inIncognitoContext', { get: () => true, configurable: true }); } catch (e) {} };
  for (const theme of ['dark', 'light']) {
    await h.rpc('settings.update', { appearance: { theme } });
    const pg = await h.ctx.newPage(); await pg.addInitScript(stub); await pg.setViewportSize({ width: 1280, height: 800 });
    for (const [name, url] of [['app', app + '#/'], ['settings', app + '#/settings/general'], ['popup', popupUrl]]) {
      await pg.goto(url); await wait(1300);
      const a = await acc(pg); const want = theme === 'dark' ? '#ff8a3d' : '#d9480f';
      must(a.attr === 'true' && a.accent.toLowerCase() === want, `${name}/${theme}: laranja do anônimo (e não a cor escolhida): ${JSON.stringify(a)}`);
      await h.shot(pg, `${name}-${theme}`);
    }
    await pg.close();
  }
  await h.rpc('settings.update', { appearance: { theme: 'dark', accent: '#6ea8fe' } });
  h.out.accent = 'ok';

  // nova aba anônima de verdade: precisa de "Permitir no modo anônimo" (gravado no perfil) e da permissão tabs
  const dir = '/tmp/fx-inc-ext-' + process.pid, prof = '/tmp/fx-inc-prof-' + process.pid;
  execSync(`rm -rf ${dir} ${prof} && cp -r ${__dirname}/../../dist ${dir}`);
  const mf = JSON.parse(fs.readFileSync(dir + '/manifest.json', 'utf8')); mf.optional_permissions = mf.optional_permissions.filter((p) => p !== 'tabs'); mf.permissions.push('tabs'); fs.writeFileSync(dir + '/manifest.json', JSON.stringify(mf));
  const launch = () => chromium.launchPersistentContext(prof, { headless: false, args: ['--headless=new', `--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--no-sandbox'] });
  let ctx = await launch(); let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker'); const id = sw.url().split('/')[2]; await ctx.close();
  const pf = `${prof}/Default/Preferences`, j = JSON.parse(fs.readFileSync(pf, 'utf8')); j.extensions.settings[id].incognito = true; fs.writeFileSync(pf, JSON.stringify(j));
  ctx = await launch(); sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  try {
    must(await sw.evaluate(() => chrome.extension.isAllowedIncognitoAccess()), 'extensão permitida no anônimo');
    await sw.evaluate(async () => { await chrome.windows.create({ incognito: true, url: 'chrome://newtab/' }); }); await wait(3500);
    const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).filter((t) => t.incognito).map((t) => t.url));
    must(tabs.length === 1 && tabs[0] === `chrome-extension://${id}/app.html`, 'nova aba anônima foi para a página inicial: ' + JSON.stringify(tabs));
    await sw.evaluate(async () => { await chrome.windows.create({ incognito: true, url: 'https://example.com/' }); }); await wait(1500);
    const other = await sw.evaluate(async () => (await chrome.tabs.query({})).filter((t) => t.incognito).map((t) => t.url));
    must(other.some((u) => /^https:\/\/example\.com/.test(u || '') || (u || '').startsWith('chrome-error')), 'link aberto no anônimo NÃO é redirecionado: ' + JSON.stringify(other));
    h.out.incognitoNewTab = 'ok';
  } finally { await ctx.close(); execSync(`rm -rf ${dir} ${prof}`); }
});
