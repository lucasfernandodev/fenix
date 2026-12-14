// Essencial 12 (0.19.0): menu de contexto único de pastas e favoritos (árvore, painel, carrossel).
const { run } = require('../lib/harness.cjs');
const FOLDER = 'Abrir pasta|Renomear|Editar|Detalhes|Copiar para…|Mover para…|Baixar miniaturas da pasta…|Comparar com outra pasta…|Verificar links quebrados|Excluir';
run('context-menus', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000); await h.rpc('settings.update', { links: { allowPrivateHosts: true } });
  await h.inSw(async (base) => {
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Alfa' }); await chrome.bookmarks.create({ parentId: A.id, title: 'Alfa 1', url: base + '/ok?a' });
    const B = await chrome.bookmarks.create({ parentId: '1', title: 'Beta' }); await chrome.bookmarks.create({ parentId: B.id, title: 'Beta 1', url: base + '/ok?b' });
    await chrome.bookmarks.create({ parentId: '1', title: 'Solto', url: base + '/ok?solto' });
  }, base); await wait(1500);
  const items = async () => page.getByRole('menuitem').allInnerTexts();
  const native = async () => h.native();

  // ---- árvore do Gerenciar
  await page.goto(app + '#/manager'); await wait(1200); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: 'Alfa' }).first().click({ button: 'right' });
  must((await items()).join('|') === FOLDER.replace('Abrir pasta|', 'Abrir pasta|Nova pasta aqui…|'), 'menu da pasta na árvore (com “Nova pasta aqui…”): ' + (await items()).join('|')); await h.shot(page, 'tree-menu');
  await page.getByRole('menuitem', { name: 'Detalhes' }).click();
  const det = page.locator('.modal'); must((await det.innerText()).includes('Favoritos nesta pasta') && (await det.innerText()).includes('Subpastas'), 'detalhes da pasta'); await h.shot(page, 'folder-details');
  await det.getByRole('button', { name: 'Fechar', exact: true }).last().click();
  await page.locator('.tree-row', { hasText: 'Alfa' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Renomear' }).click();
  await page.getByLabel('Novo nome').fill('Alfa2'); await page.getByRole('button', { name: 'Renomear' }).click(); await wait(1000);
  must((await native()).some((s) => s.startsWith('Barra') && s.includes('Alfa2')) || (await native()).some((s) => /\/Alfa2$/.test(s) || s.endsWith('Alfa2')), 'renomear pasta pelo menu da árvore: ' + (await native()).filter((s) => s.includes('Alf')));
  // pasta de topo do Chrome: itens que alteram ficam desativados
  await page.locator('.tree-row', { hasText: /Barra de favoritos|Bookmarks bar|Bookmarks Bar/ }).first().click({ button: 'right' });
  const dis = await page.getByRole('menuitem').evaluateAll((els) => els.filter((e) => e.disabled).map((e) => e.textContent));
  must(['Renomear', 'Editar', 'Mover para…', 'Excluir'].every((l) => dis.includes(l)) && !dis.includes('Copiar para…'), 'pasta de topo: renomear/editar/mover/excluir desativados: ' + dis); await page.keyboard.press('Escape');

  // ---- painel: duas pastas → Comparar pastas
  await page.locator('.tree-row', { hasText: /Barra de favoritos|Bookmarks bar|Bookmarks Bar/ }).first().click(); await wait(800);
  await page.locator('[role=option]', { hasText: 'Alfa2' }).first().click(); await page.locator('[role=option]', { hasText: 'Beta' }).first().click({ modifiers: ['Control'] });
  await page.locator('[role=option]', { hasText: 'Beta' }).first().click({ button: 'right' });
  const two = await items(); must(two.includes('Comparar pastas') && !two.includes('Comparar com outra pasta…') && !two.includes('Renomear') && !two.includes('Detalhes'), 'duas pastas: Comparar pastas, sem Renomear/Detalhes: ' + two.join('|'));
  await page.getByRole('menuitem', { name: 'Comparar pastas' }).click(); await wait(1500);
  must(page.url().includes('/checks/compare') && page.url().includes('a=') && page.url().includes('b='), 'abre o comparador com as duas pastas: ' + page.url());
  const cmp = await page.locator('main, section').first().innerText(); must(cmp.includes('Alfa2') && cmp.includes('Beta'), 'comparador mostra as duas pastas'); await h.shot(page, 'compare-two');

  // ---- painel: favorito
  await page.goto(app + '#/manager'); await wait(1000); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: /Barra de favoritos|Bookmarks bar|Bookmarks Bar/ }).first().click(); await wait(800);
  await page.locator('[role=option]', { hasText: 'Solto' }).first().click({ button: 'right' });
  const bm = await items(); must(['Renomear', 'Editar', 'Detalhes', 'Copiar para…', 'Mover para…', 'Baixar miniatura', 'Verificar links quebrados', 'Excluir'].every((l) => bm.includes(l)), 'menu do favorito: ' + bm.join('|')); await h.shot(page, 'bookmark-menu');
  await page.getByRole('menuitem', { name: 'Renomear' }).click(); await page.getByLabel('Novo nome').fill('Solto renomeado'); await page.getByRole('button', { name: 'Renomear' }).click(); await wait(1000);
  must((await native()).some((s) => s.includes('Solto renomeado <')), 'renomear favorito pelo menu');
  await page.locator('[role=option]', { hasText: 'Solto renomeado' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Detalhes' }).click();
  must((await page.locator('.modal').innerText()).includes('Endereço'), 'detalhes do favorito'); await page.locator('.modal').getByRole('button', { name: 'Fechar', exact: true }).last().click();
  await page.locator('[role=option]', { hasText: 'Solto renomeado' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Verificar links quebrados' }).click(); await wait(2500);
  must(page.url().includes('/checks/links'), 'verificar links leva à tela de links: ' + page.url());
  const st = await h.rpc('checks.linkStatus'); must(st.startedAt > 0 && st.total === 1, 'verificação iniciada só para o favorito: ' + JSON.stringify(st));
  // pasta: verifica todos os favoritos dentro dela (e subpastas)
  for (let i = 0; i < 40 && (await h.rpc('checks.linkStatus')).running; i++) await wait(300);
  await page.goto(app + '#/manager'); await wait(1000); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: 'Beta' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Verificar links quebrados' }).click(); await wait(2500);
  const st2 = await h.rpc('checks.linkStatus'); must(st2.total === 1, 'verificar pasta: só os favoritos dela: ' + JSON.stringify(st2));

  // ---- Homepage: carrossel
  const tree = await h.rpc('folders.tree'); const barNode = tree.find((n) => n.chromeFolderId === '1') ?? tree[0];
  await h.rpc('settings.update', { carousels: { items: [{ folderPath: barNode.name, hidden: false, layout: 'comfortable', itemsVisible: 0, thumbs: false, sort: 'default' }] } });
  await page.goto(app + '#/'); await wait(1800);
  await page.locator('.ccard:not(.ccard--folder)').first().click({ button: 'right' });
  const car = await items(); must(['Abrir em nova aba', 'Renomear', 'Editar', 'Detalhes', 'Copiar para…', 'Mover para…', 'Baixar miniatura', 'Verificar links quebrados', 'Excluir', 'Ver local do favorito'].every((l) => car.includes(l)), 'carrossel (favorito): ' + car.join('|')); await page.keyboard.press('Escape');
  await page.locator('[data-testid=car-folder]').first().click({ button: 'right' }); must((await items()).join('|') === FOLDER, 'carrossel (pasta): ' + (await items()).join('|'));
  await page.getByRole('menuitem', { name: 'Copiar para…' }).click(); await wait(500); must(await page.locator('.modal').count() === 1, 'Copiar para… abre o seletor de pasta'); await h.shot(page, 'carousel-copy');
});
