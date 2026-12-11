// Essencial 10 (0.17.0): popup editando favorito já salvo — pasta salva carregada, botão “Atualizar campo”, “Avançado”, fechar seletor ao perder foco.
const { run } = require('../lib/harness.cjs');
run('popup-edit', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.inSw(async (base) => {
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Alfa' }); const A1 = await chrome.bookmarks.create({ parentId: A.id, title: 'Alfa filha 1' });
    await chrome.bookmarks.create({ parentId: A1.id, title: 'Salvo aqui', url: base + '/ok' }); await chrome.bookmarks.create({ parentId: '1', title: 'Beta' });
  }, base); await wait(1500);
  const saved = (await h.rpc('bookmarks.find', { query: 'Salvo aqui', limit: 5 }))[0];
  await h.rpc('bookmarks.update', saved.id, { description: 'descrição salva', notes: 'nota salva' });
  await h.setTab({ url: base + '/ok', title: 'Título novo da página', description: 'descrição nova da página', selection: 'seleção nova' });
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 396, height: 600 }); pop.on('pageerror', (e) => h.errors.push('popup: ' + e.message));
  await pop.goto(h.popupUrl); await wait(1500);
  must(await pop.getByLabel('Título').inputValue() === 'Salvo aqui' && await pop.getByLabel('Endereço (URL)').inputValue() === base + '/ok', 'carrega a versão salva (título e URL)');
  must(await pop.getByRole('radio', { name: 'Editar' }).count() === 1 && await pop.getByRole('radio', { name: 'Adicionar' }).count() === 0, 'página já salva: abas Navegar / Editar');
  const seg = await pop.locator('.pop-head .seg').boundingBox(); const man = await pop.locator('.pop-head > button:not(.theme-toggle)').boundingBox(); h.out.headGap = { seg, man };
  must(Math.abs((man.x - (seg.x + seg.width)) - 24) <= 1, 'gap de 24 px entre as abas e o botão Gerenciar: ' + (man.x - (seg.x + seg.width)));
  await h.shot(pop, 'popup-header');
  const field = pop.getByTestId('folder-picker-field');
  must(/Alfa \/ Alfa filha 1/.test((await field.innerText()).replace(/\s+/g, ' ')), 'o seletor já vem com a pasta onde foi salvo: ' + await field.innerText());
  must(await pop.getByLabel('Descrição').count() === 0, 'avançado contraído por padrão');
  // botão “Atualizar campo”: centro-direito no input
  const resets = pop.getByTestId('field-reset'); must(await resets.count() === 1, 'botão só no título (diferente da página); a URL é igual: ' + await resets.count());
  const tbtn = pop.locator('.pop-fld', { has: pop.getByLabel('Título') }).locator('.pop-reset');
  const tid = await pop.getByLabel('Título').getAttribute('id'); const [bb] = await h.boxes(`.pop-fld:has([id="${tid}"]) .pop-reset`, pop); const [ib] = await h.boxes(`[id="${tid}"]`, pop);
  h.out.inputBtn = { bb, ib };
  must(await tbtn.getAttribute('title') === 'Atualizar campo' && !(await tbtn.innerText()).trim(), 'ícone sem texto, com title “Atualizar campo”');
  must(Math.abs((bb.y + bb.h / 2) - (ib.y + ib.h / 2)) <= 2 && ib.x + ib.w - (bb.x + bb.w) <= 12 && ib.x + ib.w - (bb.x + bb.w) >= 0, 'botão no centro-direito do input');
  await h.shot(pop, 'popup-edit-saved');
  await tbtn.click(); must(await pop.getByLabel('Título').inputValue() === 'Título novo da página', 'clicar traz o título atual da página');
  must(await pop.locator('.pop-fld', { has: pop.getByLabel('Título') }).locator('.pop-reset').count() === 0, 'botão some quando o campo já é igual');
  // avançado: textarea com o botão no canto inferior direito
  await pop.getByTestId('advanced-toggle').click();
  const d = pop.getByLabel('Descrição'); must(await d.inputValue() === 'descrição salva', 'descrição salva carregada');
  const did = await d.getAttribute('id'); const [rb] = await h.boxes(`.pop-fld:has([id="${did}"]) .pop-reset`, pop); const [tb] = await h.boxes(`[id="${did}"]`, pop); h.out.areaBtn = { rb, tb };
  must(Math.abs((tb.y + tb.h) - (rb.y + rb.h) - 6) <= 3 && Math.abs((tb.x + tb.w) - (rb.x + rb.w) - 6) <= 3, 'botão no canto inferior direito do textarea'); await h.shot(pop, 'popup-edit-advanced');
  await pop.locator('.pop-fld', { has: d }).locator('.pop-reset').click(); must(await d.inputValue() === 'descrição nova da página', 'atualizar descrição');
  // seletor: abre mostrando a pasta salva, sem marcar; clicar fora fecha
  await field.click(); const panel = pop.getByTestId('folder-picker-panel');
  h.out.dbg = { n: await panel.count(), crumbs: await pop.locator('.pop-crumbs').allInnerTexts() };
  must(await panel.count() === 1 && await panel.locator('.pop-crumb-cur', { hasText: 'Alfa' }).count() === 1, 'o painel abre exibindo a pasta salva');
  const names = (await panel.locator('.pop-row .t').allInnerTexts()).map((t) => t.trim()); h.out.panelNames = names;
  must(names.includes('Alfa filha 1') && await panel.locator('.pop-row.is-current').count() === 1 && await panel.locator('[role=checkbox][aria-checked=true]').count() === 0, 'pasta salva visível e destacada, nenhuma marcada');
  await pop.locator('.pop').click({ position: { x: 3, y: 330 } }); await wait(200);
  must(await panel.count() === 0, 'clicar fora fecha o seletor');
  await field.click(); must(await panel.count() === 1, 'reabre'); await pop.getByLabel('Título').focus(); await wait(200);
  must(await panel.count() === 0, 'perder o foco (ir para outro campo) fecha o seletor');
  // trocar de pasta e atualizar
  await field.click(); await pop.getByLabel('Início').click(); await pop.locator('.fpick-list .pop-row', { hasText: /^\s*Bookmarks bar|Barra de favoritos/ }).first().dblclick(); await wait(200);
  await pop.locator('.fpick-list .pop-row', { hasText: /^\s*Beta$/ }).click(); await pop.getByTestId('fpick-select').click(); await wait(200);
  await pop.getByRole('button', { name: 'Atualizar favorito' }).click(); await wait(1200);
  const after = (await h.rpc('bookmarks.find', { query: 'Título novo', limit: 5 }))[0];
  must(after && after.id === saved.id && after.title === 'Título novo da página' && (await h.folderByName('Beta')).id === after.folderId && after.description === 'descrição nova da página', 'salvar atualiza o mesmo favorito (título, descrição e pasta nova)');
});
