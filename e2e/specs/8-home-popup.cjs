// Essencial 8 (0.15.0): seletor de pastas e ícones do popup, Barra de favoritos expandida, carrossel (pastas com miniatura/menu, clique em nova aba), modos de abrir e janela de miniaturas.
const { run } = require('../lib/harness.cjs');
run('homepopup', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.inSw(async (base) => {
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Alfa' }); const A1 = await chrome.bookmarks.create({ parentId: A.id, title: 'Alfa filha 1' }); await chrome.bookmarks.create({ parentId: A1.id, title: 'Neta', });
    await chrome.bookmarks.create({ parentId: A.id, title: 'Alfa filha 2' }); await chrome.bookmarks.create({ parentId: '1', title: 'Beta' });
    const C = await chrome.bookmarks.create({ parentId: '1', title: 'Carrossel' }); const S = await chrome.bookmarks.create({ parentId: C.id, title: 'Sub com favoritos' });
    await chrome.bookmarks.create({ parentId: S.id, title: 'Item sub', url: base + '/ogwide' }); await chrome.bookmarks.create({ parentId: C.id, title: 'Favorito solto', url: base + '/ok' });
    await chrome.bookmarks.create({ parentId: '1', title: 'Local', url: 'http://localhost:3999/x' });
  }, base); await wait(1500);
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: true } });
  await h.rpc('thumbs.start', { urls: [base + '/ogwide'], mode: 'og', redo: 'missing' }); await h.waitThumbs();
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: false } });

  // ---- popup: seletor de pastas na ordem da árvore e com recuo visível
  await h.setTab({ url: base + '/guia/novo', title: 'Guia novo' });
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 396, height: 560 }); await pop.goto(h.popupUrl); await wait(1200);
  must(await pop.locator('select').count() === 0, 'o <select> nativo foi substituído');
  await pop.locator('[data-testid=folder-picker-field]').click();
  const names = async () => (await pop.locator('.fpick-list .pop-row .t').allInnerTexts()).map((t) => t.trim());
  const row = (t) => pop.locator('.fpick-list .pop-row', { hasText: t }).first();
  const marked = () => pop.locator('[role=checkbox][aria-checked=true]');
  const pick = pop.locator('[data-testid=fpick-select]');
  const base0 = await names(); h.out.pickerOpen = base0;
  h.out.pickerField = (await pop.locator('[data-testid=folder-picker-field]').innerText()).replace(/\s+/g, ' '); h.out.checkedAll = await pop.locator('.fpick-list [role=checkbox]').evaluateAll((els) => els.map((e) => e.textContent + ':' + e.getAttribute('aria-checked')));
  const m0 = await marked().count(); h.out.pickerMarkedOnOpen = await marked().locator('.t').allInnerTexts();
  must(m0 === 0 && !(await pick.isEnabled()), 'ao abrir, nenhuma pasta vem marcada e o botão de selecionar está desabilitado');
  await pop.getByLabel('Início').click(); h.out.pickerRoot = await names();
  must(!(await names()).some((n) => /Alfa filha|Neta/.test(n)), 'raiz lista só pastas de topo');
  // entra na Barra com duplo clique: a marcação de antes (a própria Barra) continua
  const pbar = pop.locator('.fpick-list .pop-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first();
  await pop.getByLabel('Início').click();
  await h.shot(pop, 'popup-folder-picker-root');
  await pbar.dblclick(); await wait(200);
  const inBar = await names(); must(inBar.includes('Alfa') && !inBar.includes('Alfa filha 1'), 'duplo clique abre a pasta e lista só os filhos diretos: ' + JSON.stringify(inBar));
  // 1 clique marca (ícone vira caixa) e NÃO fecha; outro clique desmarca (ícone volta)
  const alfa = row(/^\s*Alfa$/);
  must(await alfa.locator('svg').count() >= 1 && await alfa.locator('.fpick-box').count() === 0, 'antes de marcar mostra o ícone de pasta');
  await alfa.click(); await wait(450); // Alfa tem subpastas: o clique espera a intenção (duplo clique?) antes de marcar
  must(await alfa.locator('.fpick-box.is-on').count() === 1 && await marked().count() === 1, 'um clique marca: ícone de pasta vira caixa marcada (uma só marcada)');
  must(await pop.locator('[data-testid=folder-picker-panel]').count() === 1, 'marcar não fecha o seletor');
  must((await pick.innerText()).includes('Alfa') && !(await pick.isDisabled()), 'botão “Selecionar Alfa”'); await h.shot(pop, 'popup-folder-picker');
  await alfa.click(); await wait(450);
  must(await alfa.locator('.fpick-box').count() === 0 && await alfa.locator('svg').count() >= 1 && await pick.isDisabled(), 'clicar de novo desmarca: o ícone de pasta volta e o botão desabilita');
  // duplo clique em pasta com subpastas abre; a marcação de antes (nenhuma) é mantida
  await alfa.dblclick(); await wait(200);
  const inAlfa = await names(); must(inAlfa.join('|').includes('Alfa filha 1') && inAlfa.join('|').includes('Alfa filha 2') && !inAlfa.includes('Neta'), 'subpastas de Alfa aparecem como filhas: ' + JSON.stringify(inAlfa));
  await wait(500); must(await marked().count() === 0, 'o duplo clique abre sem marcar a pasta (nem antes nem depois)');
  // duplo clique em pasta sem subpastas não abre
  const f2 = row('Alfa filha 2'); await f2.dblclick(); await wait(200);
  must((await names()).join('|') === inAlfa.join('|'), 'pasta sem subpastas não abre com duplo clique');
  await f2.click(); await f2.click(); await wait(100); // sem subpastas a marcação é imediata e alterna
  must(await marked().count() === 0, 'em pasta sem subpastas, 2 cliques lentos marcam e desmarcam');
  // marcar uma pasta (neta dentro de Alfa filha 1) e confirmar só pelo botão
  await row('Alfa filha 1').dblclick(); await wait(200);
  const neta = row('Neta'); await neta.click();
  must(await neta.locator('.fpick-box.is-on').count() === 1, 'neta marcada'); await h.shot(pop, 'popup-folder-picker-leaf');
  must(!/Neta/.test(await pop.locator('[data-testid=folder-picker-field]').innerText()), 'o campo só muda ao confirmar');
  await pick.click();
  const fld = (await pop.locator('[data-testid=folder-picker-field]').innerText()).replace(/\s+/g, ' ');
  must(/Alfa filha 1 \/ Neta/.test(fld) && !(await pop.locator('[data-testid=folder-picker-panel]').count()), 'Selecionar confirma, mostra o caminho e fecha: ' + fld);
  await pop.locator('[data-testid=folder-picker-field]').click();
  must(await pop.locator('[role=checkbox][aria-checked=true]').count() === 0 && await pop.locator('.pop-row.is-current', { hasText: 'Neta' }).count() === 1, 'reabrir exibe a pasta confirmada (destacada) sem marcar nada');
  await pop.locator('.fpick-foot').getByRole('button', { name: 'Cancelar' }).click();
  // ---- popup: ícone do mesmo tamanho do texto na navegação
  await pop.getByRole('radio', { name: 'Navegar' }).click(); await wait(500);
  const m = await pop.evaluate(() => { const r = document.querySelector('.pop-row .t'); const row = r.closest('.pop-row'); const ic = row.querySelector('svg, img'); return { font: parseFloat(getComputedStyle(r).fontSize), icon: ic.getBoundingClientRect().height, line: r.getBoundingClientRect().height }; });
  h.out.popupMeasures = m; await h.shot(pop, 'popup-browse');
  must(Math.abs(m.icon - m.font) <= 1.5 || m.icon >= m.font, `ícone (${m.icon}px) não é menor que a fonte (${m.font}px)`);

  // ---- Gerenciar: Barra de favoritos já expandida na primeira abertura
  await page.goto(app + '#/manager'); await wait(1500);
  const bar = page.locator('.tree-row', { hasText: /Barra de favoritos|Bookmarks bar|Bookmarks Bar/ }).first();
  must(await bar.getAttribute('aria-expanded') === 'true', 'Barra de favoritos expandida por padrão');
  must(await page.locator('.tree-row', { hasText: 'Alfa' }).first().isVisible(), 'filhas da Barra aparecem');
  must(await page.locator('.tree-row', { hasText: 'Alfa filha 1' }).count() === 0, 'mas só um nível: o resto continua recolhido');
  // menu de contexto no Gerenciar: nova aba / mesma aba / anônima
  await page.locator('.tree-row', { hasText: 'Carrossel' }).first().click(); await wait(700);
  await page.locator('[role=option]', { hasText: 'Favorito solto' }).first().click({ button: 'right' });
  const mi = await page.getByRole('menuitem').allInnerTexts();
  for (const t of ['Abrir em nova aba', 'Abrir em segundo plano', 'Abrir nesta aba', 'Abrir em janela anônima']) must(mi.includes(t), 'menu do Gerenciar tem "' + t + '": ' + mi);
  await page.keyboard.press('Escape');

  // ---- Homepage: carrossel com miniaturas; pastas com colagem e menu; clique abre em NOVA aba
  const tree = await h.rpc('folders.tree'); const barNode = tree.find((n) => n.chromeFolderId === '1') ?? tree[0];
  await h.rpc('settings.update', { carousels: { items: [{ folderPath: barNode.name + ' / Carrossel', hidden: false, layout: 'comfortable', itemsVisible: 0, thumbs: true, sort: 'default' }] } });
  await page.goto(app + '#/'); await wait(1800);
  must(await page.locator('[data-testid=car-folder]').count() === 1, 'pasta aparece no carrossel');
  must(await page.locator('.ccard-thumb--folder').count() === 1, 'pasta do carrossel recebe miniatura (colagem/espaço reservado)');
  must(await page.locator('.ccard-thumb--folder img').count() >= 1, 'a colagem usa a miniatura do favorito da pasta'); await h.shot(page, 'carousel-folder');
  const fb = await h.boxes('.ccard--folder'); const bb = await h.boxes('.ccard:not(.ccard--folder)'); h.out.cards = { folder: fb[0], bm: bb[0] };
  await page.locator('[data-testid=car-folder]').click({ button: 'right' });
  const fm = await page.getByRole('menuitem').allInnerTexts(); must(fm.join('|') === 'Abrir pasta|Renomear|Editar|Detalhes|Copiar para…|Mover para…|Baixar miniaturas da pasta…|Comparar com outra pasta…|Verificar links quebrados|Excluir', 'menu da pasta: ' + fm);
  await page.getByRole('menuitem', { name: 'Editar' }).click(); await page.getByLabel('Nome').fill('Sub renomeada'); await page.getByRole('button', { name: /Salvar/ }).click(); await wait(800);
  must((await h.native()).some((s) => s.includes('Sub renomeada')), 'editar a pasta pelo menu renomeia no Chrome');
  await page.locator('[data-testid=car-folder]').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Excluir' }).click(); await page.locator('.modal').getByRole('button', { name: 'Excluir' }).click(); await wait(900);
  must(!(await h.native()).some((s) => s.includes('Sub renomeada')) && await page.locator('[data-testid=car-folder]').count() === 0, 'excluir a pasta pelo menu');
  const before = h.ctx.pages().length; const url0 = page.url();
  await page.locator('.ccard-main', { hasText: 'Favorito solto' }).click(); await wait(1000);
  must(h.ctx.pages().length === before + 1 && page.url() === url0, 'clique no favorito do carrossel abre em nova aba (a Homepage fica)');
  await page.locator('.ccard', { hasText: 'Favorito solto' }).click({ button: 'right' });
  const cm = await page.getByRole('menuitem').allInnerTexts(); must(cm.slice(0, 4).join('|') === 'Abrir em nova aba|Abrir em segundo plano|Abrir nesta aba|Abrir em janela anônima', 'menu do favorito no carrossel: ' + cm);
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem').count();

  // ---- janela de miniaturas: um site só que será ignorado + captura com espera
  const loc = (await h.rpc('bookmarks.find', { query: 'Local', limit: 5 }))[0];
  await page.goto(app + '#/manager'); await wait(800);
  const r = await h.rpc('thumbs.plan', { urls: [loc.url] }); must(r.total === 0 && r.blocked[0]?.reason === 'private', 'plan: site local é ignorado pela configuração');
  await page.evaluate(() => { document.title = 'x'; });
  await page.locator('.tree-row', { hasText: 'Carrossel' }).first().click({ button: 'right' }).catch(() => undefined); await page.keyboard.press('Escape');
  await page.locator('[role=option]', { hasText: 'Local' }).first().click({ button: 'right' }).catch(() => undefined);
  await page.keyboard.press('Escape');
  // abre a janela do favorito local pelo menu "Atualizar miniatura" (Gerenciar → barra → item)
  await page.locator('.tree-row', { hasText: /Barra de favoritos|Bookmarks bar|Bookmarks Bar/ }).first().click(); await wait(600);
  await page.locator('[role=option]', { hasText: 'Local' }).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /miniatura/i }).first().click(); await wait(900);
  const modal = page.getByTestId('thumbs-modal'); must(await modal.count() === 1, 'janela de miniaturas abre');
  must(await page.getByTestId('thumbs-single-ignored').count() === 1, 'janela avisa que o site único será ignorado'); must((await page.getByTestId('thumbs-single-ignored').innerText()).includes('rede local'), 'e diz o motivo (rede local)');
  must(await page.locator('.modal-foot').getByRole('button', { name: /Baixar miniaturas/ }).isDisabled(), 'sem nada a baixar o botão fica desativado'); await h.shot(page, 'thumbs-ignored');
  await page.locator('.modal-foot').getByRole('button', { name: 'Cancelar' }).click();
  // captura: opções de espera e efeito real (timeout não espera o carregamento de 4 s)
  await h.inSw(async (base) => { await chrome.bookmarks.create({ parentId: '1', title: 'Pagina lenta', url: base + '/slowload?cap' }); }, base); await wait(800);
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: true } });
  const dur = async (o) => { await h.rpc('thumbs.start', { urls: [base + '/slowload?cap'], mode: 'capture', redo: 'all', ...o }); const s = await h.waitThumbs(); return { ms: s.finishedAt - s.startedAt, ok: s.ok, failed: s.failed }; };
  const quick = await dur({ captureWait: 'timeout', captureDelayMs: 500 }); const slow = await dur({ captureWait: 'load', captureDelayMs: 500 });
  h.out.capture = { quick, slow }; must(slow.ms >= 3500, 'esperar o carregamento leva o tempo da página: ' + slow.ms); must(quick.ms < slow.ms - 1500, 'tempo fixo não espera o carregamento: ' + quick.ms + ' vs ' + slow.ms);
  await page.goto(app + '#/manager'); await wait(800);
  await page.locator('.tree-row', { hasText: /Barra de favoritos|Bookmarks bar|Bookmarks Bar/ }).first().click(); await wait(500);
  await page.locator('[role=option]', { hasText: 'Pagina lenta' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: /miniatura/i }).first().click(); await wait(800);
  await page.getByRole('radio', { name: 'Usar captura de tela' }).click();
  must(await page.getByRole('radio', { name: 'Esperar o site carregar' }).count() === 1 && await page.getByRole('radio', { name: 'Tempo fixo (timeout)' }).count() === 1, 'captura mostra as duas opções de espera');
  await page.getByRole('radio', { name: 'Tempo fixo (timeout)' }).click(); must(await page.getByTestId('capture-seconds').count() === 1, 'campo de segundos'); await h.shot(page, 'thumbs-capture');
});
