// Essencial 16 (0.23.0): copiar para a mesma pasta pergunta; lote com duplicados parciais; Ctrl+C/X/V próprios; seletor do popup flutuante.
const { run } = require('../lib/harness.cjs');
run('clipboard-samefolder-picker', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.rpc('settings.update', { manager: { viewMode: 'list' } });
  await h.inSw(async () => {
    const O = await chrome.bookmarks.create({ parentId: '1', title: 'Origem' });
    await chrome.bookmarks.create({ parentId: O.id, title: 'Alpha', url: 'https://alpha.test/' }); await chrome.bookmarks.create({ parentId: O.id, title: 'Beta', url: 'https://beta.test/' });
    await chrome.bookmarks.create({ parentId: O.id, title: 'Gama', url: 'https://gama.test/' }); await chrome.bookmarks.create({ parentId: O.id, title: 'SubPasta' });
    const D = await chrome.bookmarks.create({ parentId: '1', title: 'Destino' }); await chrome.bookmarks.create({ parentId: D.id, title: 'Beta', url: 'https://beta.test/' });
    await chrome.bookmarks.create({ parentId: '1', title: 'Vazia' });
  }); await wait(1500);
  const names = async (title) => { const f = await h.inSw(async (t) => { const r = await chrome.bookmarks.search({ title: t }); const d = r.find((x) => !x.url); return (await chrome.bookmarks.getChildren(d.id)).map((c) => c.title); }, title); return f.sort(); };
  const openFolder = async (name) => { await page.goto(app + '#/manager'); await wait(900); await h.expandAll(page); await page.locator('.tree-row', { hasText: new RegExp('^\\s*' + name) }).first().click(); await wait(700); };
  const row = (t) => page.locator('[role=option]', { hasText: t }).first();
  const conflict = page.getByTestId('conflict-modal');

  // 1) Ctrl+C / Ctrl+V na MESMA pasta → modal "Copiar para a mesma pasta"; substituir desativado
  await openFolder('Origem'); await row('Alpha').click(); await page.keyboard.press('Control+C'); await wait(400);
  must(/copiado/.test(await page.locator('.toast').last().innerText().catch(() => '')), 'Ctrl+C avisa (toast)');
  await page.keyboard.press('Control+V'); await wait(700);
  must(await conflict.count() === 1, 'copiar para a mesma pasta abre o modal'); must(/mesma pasta/.test(await page.locator('.modal').innerText()), 'título do modal: mesma pasta');
  must(await page.getByTestId('conflict-replace').isDisabled(), 'substituir desativado'); await h.shot(page, 'same-folder-modal');
  await page.keyboard.press('Escape'); await wait(300); must(!(await names('Origem')).includes('Alpha (2)'), 'Esc cancela: nada criado');
  await page.keyboard.press('Control+V'); await wait(700); await page.getByTestId('conflict-both').click(); await wait(900);
  must((await names('Origem')).includes('Alpha (2)'), 'manter os dois numera a cópia');

  // 2) lote: Alpha + Beta + Gama copiados para Destino (que já tem Beta) → "Pular duplicados" copia só os novos
  await row('Alpha').click(); await row('Gama').click({ modifiers: ['Control'] }); await row('Beta').click({ modifiers: ['Control'] }); await page.keyboard.press('Control+C'); await wait(300);
  await openFolder('Destino'); await page.locator('[role=option]').first().click(); await page.locator('.pane').first().focus(); await page.keyboard.press('Control+V'); await wait(800);
  must(await conflict.count() === 1, 'lote com repetido: modal'); const skipBtn = page.getByRole('button', { name: 'Pular duplicados' }); must(await skipBtn.count() === 1, 'botão "Pular duplicados" no lote parcial');
  await skipBtn.click(); await wait(1000);
  const dest = await names('Destino'); must(JSON.stringify(dest) === JSON.stringify(['Alpha', 'Beta', 'Gama']), 'só os não duplicados foram colados: ' + dest);

  // 3) recortar: nada sai do lugar até colar; depois do Ctrl+V a área é limpa
  await openFolder('Origem'); await row('Gama').click(); await page.keyboard.press('Control+X'); await wait(400);
  must((await names('Origem')).includes('Gama'), 'recortar não move ainda'); must(await page.locator('[data-cut]').count() === 1, 'item recortado esmaecido');
  await openFolder('Vazia'); await page.locator('.pane').first().focus(); await page.keyboard.press('Control+V'); await wait(1000);
  must((await names('Vazia')).join() === 'Gama' && !(await names('Origem')).includes('Gama'), 'colar move');
  await openFolder('Origem'); await page.locator('.pane').first().focus(); const n0 = (await names('Origem')).length; await page.keyboard.press('Control+V'); await wait(700);
  must((await names('Origem')).length === n0 && await conflict.count() === 0, 'recorte vale uma vez só');

  // 4) segurança: texto de outro lugar (selo/texto diferente) não cola nada; campo de texto não é sequestrado
  await row('Beta').click(); await page.keyboard.press('Control+C'); await wait(300);
  await openFolder('Vazia'); await page.locator('.pane').first().focus();
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'texto copiado em outro lugar'); document.querySelector('.pane').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }); await wait(700);
  must((await names('Vazia')).join() === 'Gama', 'área de transferência trocada: nada colado'); must(/mudou/.test(await page.locator('.toast').last().innerText()), 'avisa que mudou');
  await row('Gama').click().catch(() => {}); await page.locator('.pane').first().focus();
  const filter = page.getByPlaceholder('Filtrar aqui…'); await filter.fill('texto'); await filter.press('Control+A'); await filter.press('Control+C'); await wait(300);
  must(!/copiado/.test(await page.locator('.toast').last().innerText().catch(() => '')) , 'Ctrl+C num campo de texto fica com o navegador');

  // 5) seletor do popup: flutua (não empurra os campos) e cabe na janela
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 396, height: 480 }); await h.setTab({ url: base + '/novo-fav', title: 'Novo', description: '', selection: '' });
  await pop.goto(h.popupUrl); await wait(1500);
  const next = pop.getByLabel('Título'); const y0 = (await next.boundingBox()).y; const field = pop.getByTestId('folder-picker-field');
  const urlBox = pop.getByLabel('Endereço (URL)'); const yU0 = (await urlBox.boundingBox()).y;
  await field.click(); await wait(400); const panel = pop.getByTestId('folder-picker-panel'); const pb = await panel.boundingBox();
  const sy = await pop.evaluate(() => document.querySelector('.popup-body').scrollTop);
  const y1 = (await next.boundingBox()).y; const yU1 = (await urlBox.boundingBox()).y; h.out.picker = { y0, y1, yU0, yU1, sy, pb };
  must(Math.abs((y1 + sy) - (y0)) <= 1 && Math.abs((yU1 + sy) - yU0) <= 1, 'os campos do formulário não se mexeram (flutua)');
  must(await panel.evaluate((e) => getComputedStyle(e).position) === 'absolute', 'painel posicionado por cima');
  const vh = await pop.evaluate(() => window.innerHeight); must(pb.y >= 0 && pb.y + pb.height <= vh + 1, `painel inteiro visível na janela (${pb.y}+${pb.height} ≤ ${vh})`);
  await h.shot(pop, 'popup-picker-floating'); await pop.getByLabel('Título').focus(); await wait(200); must(await panel.count() === 0, 'fecha ao sair');
});
