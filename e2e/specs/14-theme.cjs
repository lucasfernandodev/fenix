// Essencial 14 (0.21.0): tema claro completo — botão de alternar, seletor em Configurações, "Sistema" ao vivo e contraste do texto em todas as telas.
const { run } = require('../lib/harness.cjs');

/** Contraste (WCAG) de todo texto visível contra o fundo efetivo; devolve o resumo e os piores casos. */
const audit = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= .99) break; } } let base = { r: 255, g: 255, b: 255 }; if (!layers.length || layers[layers.length - 1].a < .99) base = parse(getComputedStyle(document.documentElement).backgroundColor) ?? base; for (let i = layers.length - 1; i >= 0; i--) { const l = layers[i]; base = { r: l.r * l.a + base.r * (1 - l.a), g: l.g * l.a + base.g * (1 - l.a), b: l.b * l.a + base.b * (1 - l.a) }; } return base; };
  const bad = []; let n = 0;
  for (const el of document.querySelectorAll('body *')) {
    const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()); if (!own) continue;
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const fg = parse(cs.color); if (!fg) continue; const bg = bgOf(el); const L1 = lum({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05); n++;
    if (ratio < 3) bad.push({ t: el.textContent.trim().slice(0, 30), cls: String(el.className).slice(0, 40), ratio: +ratio.toFixed(2) });
  }
  return { n, bad: bad.slice(0, 6), count: bad.length, bg: getComputedStyle(document.body).backgroundColor, theme: document.documentElement.getAttribute('data-theme') };
};

run('theme', async (h) => {
  const { page, app, wait, must } = h;
  await h.inSw(async () => { const L = await chrome.bookmarks.create({ parentId: '1', title: 'Livros' }); await chrome.bookmarks.create({ parentId: L.id, title: 'Exemplo', url: 'https://exemplo.test/' }); await chrome.bookmarks.create({ parentId: '1', title: 'Outro', url: 'https://outro.test/' }); });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(app + '#/'); await wait(1200);
  const attr = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const stored = async () => (await h.rpc('settings.get')).appearance.theme;

  // 1) botão: escuro (padrão) → claro → escuro, e persiste
  must(await attr() === 'dark', 'começa escuro');
  const tg = page.getByTestId('theme-toggle'); must(await tg.count() === 1 && /claro/.test(await tg.getAttribute('aria-label')), 'botão oferece o tema claro');
  await tg.click(); await wait(600); must(await attr() === 'light' && await stored() === 'light', 'botão → claro (e salvo)');
  must(/escuro/.test(await tg.getAttribute('aria-label')), 'rótulo muda');
  await page.reload(); await wait(1000); must(await attr() === 'light', 'continua claro depois de recarregar');
  await tg.click(); await wait(600); must(await attr() === 'dark', 'botão → escuro'); await tg.click(); await wait(600);

  // 2) varredura de contraste em todas as telas, no claro
  const routes = ['#/', '#/manager', '#/tags', '#/groups', '#/trash', '#/settings', '#/checks'];
  for (const r of routes) {
    await page.goto(app + r); await wait(1100); if (r === '#/manager') { await h.expandAll(page); await wait(300); }
    const a = await page.evaluate(audit); h.out[r] = a;
    must(a.theme === 'light' && a.count === 0, `contraste ${r}: ${JSON.stringify(a.bad)}`);
    await h.shot(page, 'light' + r.replace('#/', '-').replace(/-$/, '-home'));
  }
  // subtelas de Configurações e Verificações
  for (const base of ['#/settings', '#/checks']) {
    await page.goto(app + base); await wait(900);
    const heads = await page.locator('.side-group-head').count();
    for (let g = 0; g < heads; g++) {
      const head = page.locator('.side-group-head').nth(g); if (await head.getAttribute('aria-expanded') !== 'true') await head.click(); await wait(100);
      const labels = await page.locator('.side-group').nth(g).locator('.side-item').allInnerTexts();
      for (const label of labels) {
        const gh = page.locator('.side-group-head').nth(g); if (await gh.getAttribute('aria-expanded') !== 'true') await gh.click();
        await page.locator('.side-group').nth(g).locator('.side-item', { hasText: label }).first().click(); await wait(450);
        const a = await page.evaluate(audit); h.out[base + ':' + label] = { n: a.n, count: a.count };
        must(a.count === 0, `contraste ${base} › ${label}: ${JSON.stringify(a.bad)}`);
      }
    }
  }
  // menu de contexto e modal no claro
  await page.goto(app + '#/manager'); await wait(1000); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first().click(); await wait(700);
  await page.locator('[role=option]', { hasText: 'Livros' }).first().click({ button: 'right' }); await wait(300);
  const am = await page.evaluate(audit); must(am.count === 0, 'contraste do menu de contexto: ' + JSON.stringify(am.bad)); await h.shot(page, 'light-ctx-menu');
  await page.getByRole('menuitem', { name: 'Renomear' }).click(); await wait(300);
  const ad = await page.evaluate(audit); must(ad.count === 0, 'contraste do modal: ' + JSON.stringify(ad.bad)); await h.shot(page, 'light-modal'); await page.keyboard.press('Escape');

  // 3) seletor em Configurações: Escuro/Claro/Sistema e "Sistema" segue o sistema ao vivo
  await page.goto(app + '#/settings/appearance'); await wait(1000);
  const seg = page.getByRole('radiogroup', { name: 'Tema' }).or(page.locator('[aria-label="Tema"]')).first();
  await seg.getByText('Sistema', { exact: true }).click(); await wait(600); must(await stored() === 'system', 'Sistema salvo');
  await page.emulateMedia({ colorScheme: 'dark' }); await wait(400); must(await attr() === 'dark', 'Sistema + SO escuro → escuro');
  await page.emulateMedia({ colorScheme: 'light' }); await wait(400); must(await attr() === 'light', 'Sistema + SO claro → claro, ao vivo');
  must(/escuro/.test(await tg.getAttribute('aria-label')), 'botão reflete o tema efetivo no modo Sistema');
  await page.emulateMedia({ colorScheme: 'dark' }); await wait(400); must(await attr() === 'dark', 'Sistema acompanha de volta ao escuro');
  await tg.click(); await wait(500); must(await stored() === 'light', 'botão a partir de Sistema+escuro fixa o claro');
  await seg.getByText('Escuro', { exact: true }).click(); await wait(500); must(await attr() === 'dark' && await stored() === 'dark', 'Escuro');
  await seg.getByText('Claro', { exact: true }).click(); await wait(500); must(await attr() === 'light', 'Claro pelo seletor');

  // 4) popup
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 396, height: 560 }); await pop.goto(h.popupUrl); await wait(1200);
  must(await pop.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'popup claro');
  must(await pop.getByTestId('theme-toggle').count() === 1, 'popup tem o botão');
  const ap = await pop.evaluate(audit); must(ap.count === 0, 'contraste do popup: ' + JSON.stringify(ap.bad)); await h.shot(pop, 'light-popup');
  await pop.getByTestId('theme-toggle').click(); await wait(600); must(await pop.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'botão do popup → escuro');
  await page.bringToFront(); await wait(800); must(await attr() === 'dark', 'a página do app acompanha a troca feita no popup');
});
