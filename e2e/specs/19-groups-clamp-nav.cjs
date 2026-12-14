// Essencial 19 (0.25.1, ajustado na 0.27.0): menu sem submenu para grupo de um item; cabeçalho de Grupos numa linha; grade de grupos recolhida sem cortar cards.
const { run } = require('../lib/harness.cjs');
run('groups-clamp-nav', async (h) => {
  const { page, app, wait, must } = h;
  await page.goto(app + '#/checks'); await wait(800);
  const nav = page.getByRole('navigation', { name: 'Verificações' });
  const rec = nav.locator('.side-group-head', { hasText: 'Recursos' });
  must(await rec.count() === 1 && await rec.locator('svg').count() === 0, 'Recursos é item direto, sem chevron');
  await rec.click(); await wait(500);
  must(page.url().endsWith('#/checks/resources') && await nav.locator('.side-item').count() === 0 && await rec.getAttribute('aria-current') === 'page', 'abre a página de Recursos direto, sem sub-item: ' + page.url());
  await h.shot(page, 'nav-recursos');
  // grupos
  await page.goto(app + '#/groups'); await wait(800);
  const lay = await page.evaluate(() => ({ h1: [...document.querySelectorAll('h1')].map((e) => e.textContent), headH1: !!document.querySelector('.page-head h1'), toolbar: !!document.querySelector('[data-testid=groups-section] > .toolbar'), tabs: document.querySelectorAll('.seg').length}));
  h.out.lay = lay;
  must(lay.tabs === 0 && JSON.stringify(lay.h1) === JSON.stringify(['Grupos']) && lay.headH1 && lay.toolbar, 'mesmo padrão das outras páginas (título + barra de ferramentas no card): ' + JSON.stringify(lay));
  must(await page.getByTestId('groups-section').getByRole('button', { name: 'Novo grupo' }).count() === 1, 'Novo grupo na barra de ferramentas do card');
  must(await page.locator('.grp-more').count() === 0, 'poucos grupos: sem botão de expandir');
  for (let i = 1; i <= 30; i++) await h.rpc('groups.create', 'Grupo ' + i, '#4f8cff');
  await page.goto(app + '#/groups'); await wait(1200);
  const radius = await page.evaluate(() => getComputedStyle(document.querySelector('.grp-card')).borderTopLeftRadius); must(parseFloat(radius) >= 8, 'cards de grupo com cantos arredondados: ' + radius);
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
  await page.setViewportSize({ width: 1280, height: 900 }); await wait(300);
  await h.shot(page, 'groups-page-full');
});
