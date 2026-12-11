// Essencial 13 (0.20.0): "já existe no destino" ao copiar/mover (pastas pelo nome; favoritos por URL+título).
const { run } = require('../lib/harness.cjs');
run('conflicts', async (h) => {
  const { page, app, wait, must } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.inSw(async () => {
    const bar = '1', outros = '2';
    const L = await chrome.bookmarks.create({ parentId: bar, title: 'Livros' }); await chrome.bookmarks.create({ parentId: L.id, title: 'Novo', url: 'https://novo.test/' });
    const O = await chrome.bookmarks.create({ parentId: outros, title: 'Livros' }); await chrome.bookmarks.create({ parentId: O.id, title: 'Velho', url: 'https://velho.test/' });
    await chrome.bookmarks.create({ parentId: bar, title: 'Site', url: 'https://s.test/a' });
    await chrome.bookmarks.create({ parentId: outros, title: 'Site', url: 'https://s.test/a' });
    await chrome.bookmarks.create({ parentId: bar, title: 'Outro título', url: 'https://s.test/a' });
    await chrome.bookmarks.create({ parentId: outros, title: 'Vazia' });
  }); await wait(1500);
  const inOutros = async (name) => (await h.native()).filter((s) => s.startsWith('Other bookmarks/') || s.startsWith('Outros favoritos/')).filter((s) => s.includes(name));
  const rowOf = (text) => page.locator('[role=option]', { hasText: text }).first();
  const pick = async (label) => { await page.locator('.modal [role=option]', { hasText: /Other bookmarks|Outros favoritos/ }).first().click(); await page.getByRole('button', { name: label }).click(); };

  await page.goto(app + '#/manager'); await wait(1200); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first().click(); await wait(800);

  // 1) pasta: copiar "Livros" para onde já existe "Livros" → modal; Esc cancela tudo
  await rowOf('Livros').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Copiar para…' }).click(); await pick('Copiar aqui'); await wait(700);
  const modal = page.getByTestId('conflict-modal'); must(await modal.count() === 1, 'modal de conflito aberto');
  const txt = await modal.innerText(); must(txt.includes('Livros') && txt.includes('Substituir') , 'modal lista o item');
  await h.shot(page, 'conflict-modal');
  const names = await page.locator('.modal [role=dialog], .modal').last().innerText(); must(/Não copiar/.test(names) && /Copiar mas manter os dois/.test(names) && /Substituir/.test(names), 'três opções: ' + names);
  await page.keyboard.press('Escape'); await wait(500);
  must((await inOutros('Livros')).length === 2, 'Esc cancela tudo: ' + (await inOutros('Livros')).join(' | ')); // Livros + Livros/Velho

  // 2) substituir: a antiga vai para a lixeira e a nova ocupa o lugar
  await rowOf('Livros').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Copiar para…' }).click(); await pick('Copiar aqui'); await wait(600);
  await page.getByTestId('conflict-replace').click(); await wait(1500);
  const after = await inOutros('Livros'); must(after.some((s) => s.includes('Novo')) && !after.some((s) => s.includes('Velho')), 'substituída: só o conteúdo novo: ' + after.join(' | '));
  must((await h.rpc('trash.list')).length === 1, 'a antiga está na lixeira');
  must((await page.locator('.toast').allInnerTexts()).join(' ').includes('lixeira'), 'aviso menciona a lixeira');

  // 3) favoritos: mesma URL e título conflita; mesma URL com título diferente NÃO; "manter os dois"
  await page.goto(app + '#/manager'); await wait(1000); await h.expandAll(page);
  await page.locator('.tree-row', { hasText: /Bookmarks bar|Barra de favoritos/ }).first().click(); await wait(800);
  await rowOf('Outro título').click(); await page.locator('[role=option]', { hasText: /^Site|Site\b/ }).first().click({ modifiers: ['Control'] });
  await page.locator('[role=option]', { hasText: 'Outro título' }).first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Mover para…' }).click(); await pick('Mover aqui'); await wait(700);
  must(await modal.count() === 1, 'favoritos: modal aberto'); const t2 = await modal.innerText(); must(t2.includes('Site') && !t2.includes('Outro título'), 'só “Site” conflita (título diferente não): ' + t2);
  await page.getByTestId('conflict-both').click(); await wait(1500);
  const sites = (await inOutros('s.test/a')); must(sites.length === 3, 'manter os dois: 2 “Site” + o de outro título: ' + sites.join(' | '));
  // 4) pergunta nenhuma quando não há conflito
  await rowOf('Livros').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Copiar para…' }).click();
  await page.locator('.modal [role=option]', { hasText: 'Vazia' }).first().click(); await page.getByRole('button', { name: 'Copiar aqui' }).click(); await wait(1000);
  must(await modal.count() === 0, 'sem conflito não pergunta');
});
