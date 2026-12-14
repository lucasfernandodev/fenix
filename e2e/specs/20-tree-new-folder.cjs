// Essencial 20 (0.27.0): “Nova pasta aqui…” no menu da árvore do Gerenciar; texto da opção de foco; padding de .side-group; Grupos com cards arredondados e miniatura vazia.
const { run } = require('../lib/harness.cjs');
run('tree-new-folder', async (h) => {
  const { page, app, wait, must } = h;
  await page.goto(app + '#/'); await wait(800);
  await h.inSw(async () => { await chrome.bookmarks.create({ parentId: '1', title: 'Mae' }); }); await wait(1500);
  await page.goto(app + '#/manager'); await wait(1200); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: 'Mae' }).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Nova pasta aqui…' }).click(); await wait(300);
  must(await page.locator('.modal').getByText('Nova pasta').count() >= 1, 'abre o diálogo Nova pasta');
  await page.locator('.modal input').first().fill('Filha'); await h.shot(page, 'new-folder-dialog');
  await page.locator('.modal').getByRole('button', { name: 'Salvar' }).click(); await wait(1200);
  const mae = await h.folderByName('Mae'); const filha = await h.folderByName('Filha');
  must(filha && mae && filha.parentId === mae.id, 'pasta criada dentro de “Mae”: ' + JSON.stringify(filha && filha.parentId));
  const nativeOk = await h.inSw(async () => { const r = await chrome.bookmarks.search({ title: 'Filha' }); return r.length === 1 && !r[0].url; }); must(nativeOk, 'pasta também existe no Chrome');
  must(await page.locator('.tree-row', { hasText: 'Filha' }).count() === 1, 'aparece na árvore (pai expandido)');
  await page.locator('.tree-row', { hasText: 'Mae' }).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Nova pasta aqui…' }).click(); await wait(300);
  must(await page.locator('.modal').getByRole('button', { name: 'Salvar' }).isDisabled(), 'sem nome, Salvar fica desativado');
  await page.keyboard.press('Escape'); await wait(300);
  must(await page.locator('.modal').count() === 0, 'Escape fecha sem criar');
  // texto da opção de foco
  await page.goto(app + '#/settings/general'); await wait(900);
  const t = await page.content();
  must(t.includes('Novas abas sem tirar o foco') && t.includes('recebe o foco'), 'texto novo da opção de foco');
  // padding do grupo do menu lateral
  await page.goto(app + '#/checks'); await wait(800);
  const pad = await page.evaluate(() => getComputedStyle(document.querySelector('.side-group')).padding);
  must(pad === '4px', '.side-group com padding de 4px: ' + pad);
  await h.shot(page, 'side-group-padding');
  // Grupos: miniatura vazia
  await h.rpc('groups.create', 'Vazio', '#30a46c'); await page.goto(app + '#/groups'); await wait(900);
  const e = await page.evaluate(() => { const c = document.querySelector('.grp-collage[data-empty]'); const cs = getComputedStyle(c); return { n: !!c, text: c && c.textContent, bg: cs.backgroundImage.includes('gradient'), border: cs.borderTopStyle, r: getComputedStyle(document.querySelector('.grp-card')).borderTopLeftRadius }; });
  must(e.n && e.text === 'Sem sites' && e.bg && e.border === 'dashed' && parseFloat(e.r) >= 8, 'miniatura vazia nova: ' + JSON.stringify(e));
  await h.shot(page, 'groups-empty-thumb');
});
