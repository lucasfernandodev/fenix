// Essencial 19 (0.25.1): menu sem submenu para grupo de um item; cabeçalho de Grupos numa linha; grade de grupos recolhida sem cortar cards.
const { run } = require('../lib/harness.cjs');
run('groups-clamp-nav', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/checks'); await wait(800);
  const nav = page.getByRole('navigation', { name: 'Verificações' });
  const rec = nav.locator('.side-group-head', { hasText: 'Recursos' });
  must(await rec.count() === 1 && await rec.locator('svg').count() === 0, 'Recursos é item direto, sem chevron');
  await rec.click(); await wait(500);
  must(page.url().endsWith('#/checks/resources') && await nav.locator('.side-item').count() === 0 && await rec.getAttribute('aria-current') === 'page', 'abre a página de Recursos direto, sem sub-item: ' + page.url());
  await h.shot(page, 'nav-recursos');
  // grupos
  await page.goto(app + '#/groups'); await wait(800);
  const lay = await page.evaluate(() => { const r = (id) => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect(); const g = r('groups-section'), s = r('sessions-section'); return { g: [g.top, g.bottom, g.left, g.width], s: [s.top, s.bottom, s.left, s.width], tabs: document.querySelectorAll('.seg').length, h2: [...document.querySelectorAll('h2.gsec-title')].map((e) => e.textContent) }; });
  h.out.lay = lay;
  must(lay.tabs === 0 && JSON.stringify(lay.h2) === JSON.stringify(['Grupos', 'Sessões salvas']), 'duas seções, sem abas: ' + JSON.stringify(lay.h2));
  must(lay.s[0] >= lay.g[1] && Math.abs(lay.s[2] - lay.g[2]) < 1 && Math.abs(lay.s[3] - lay.g[3]) < 1, 'seção de sessões abaixo da de grupos, mesma largura');
  must(await page.getByTestId('groups-section').getByRole('button', { name: 'Novo grupo' }).count() === 1, 'Novo grupo no cabeçalho da seção');
  must(await page.locator('.grp-more').count() === 0, 'poucos grupos: sem botão de expandir');
  for (let i = 1; i <= 30; i++) await h.rpc('groups.create', 'Grupo ' + i, '#4f8cff');
  await page.goto(app + '#/groups'); await wait(1200);
  const meas = () => page.evaluate(() => { const g = document.querySelector('.grp-grid'); const gr = g.getBoundingClientRect(); const cards = [...g.children].map((c) => c.getBoundingClientRect()); const vis = cards.filter((c) => c.bottom <= gr.bottom + 0.5); return { gridH: gr.height, total: cards.length, fully: vis.length, partial: cards.filter((c) => c.top < gr.bottom - 0.5 && c.bottom > gr.bottom + 0.5).length, lastBottom: Math.max(...vis.map((c) => c.bottom)) - gr.top, clipped: g.hasAttribute('data-clipped') }; });
  const a = await meas(); h.out.collapsed = a; await h.shot(page, 'groups-collapsed');
  must(a.clipped && a.gridH <= 440 && a.partial === 0 && a.fully >= 1 && a.fully < a.total, 'recolhido: ≤440px, nenhum card cortado ao meio: ' + JSON.stringify(a));
  must(await page.getByTestId('groups-section').locator('.grp-more').count() === 1, 'botão dentro da seção de grupos'); const btn = page.getByRole('button', { name: /Mostrar todos/ }); must(await btn.count() === 1, 'botão expandir'); await btn.click(); await wait(300);
  const b = await meas(); h.out.expanded = b; await h.shot(page, 'groups-expanded');
  must(!b.clipped && b.fully === b.total && b.gridH > a.gridH, 'expandido mostra todos');
  await page.getByRole('button', { name: 'Mostrar menos' }).click(); await wait(300);
  must((await meas()).clipped, 'recolhe de novo');
  // largura menor: recalcula sem cortar
  await page.setViewportSize({ width: 700, height: 900 }); await wait(500);
  const c = await meas(); h.out.narrow = c; must(c.partial === 0 && c.gridH <= 440, 'janela estreita sem card cortado: ' + JSON.stringify(c));
  // sessões: prévia + ver todas
  await h.rpc('settings.update', { sessions: { enabled: true } }); const tabs = []; for (const q of ['/s1', '/s2']) { const t = await h.ctx.newPage(); await t.goto(base + q); tabs.push(t); } await h.rpc('sessions.snapshot'); await wait(300); await h.rpc('sessions.saveNow').catch((e) => { throw new Error('saveNow: ' + JSON.stringify(e)); }); await h.rpc('sessions.saveNow'); for (const t of tabs) await t.close(); await page.goto(app + '#/groups'); await wait(1000);
  await page.setViewportSize({ width: 1280, height: 900 }); await wait(300);
  const cards = await page.locator('.ses-card').count(); must(cards >= 1 && cards <= 5, 'prévia de sessões: ' + cards);
  await h.shot(page, 'groups-page-full');
  await page.locator('.ses-card').first().click(); await wait(700);
  must(/#\/groups\/sessions\/.+/.test(page.url()) && await page.getByRole('button', { name: /Abrir todas|Abrir \d+ selecionadas/ }).count() === 1, 'card abre a sessão: ' + page.url());
  await page.goto(app + '#/groups'); await wait(700); await page.getByRole('button', { name: 'Ver todas' }).click(); await wait(500);
  must(page.url().endsWith('#/groups/sessions'), 'Ver todas');
}, { manifest: (m) => { m.permissions = [...new Set([...m.permissions, 'tabs'])]; } });
