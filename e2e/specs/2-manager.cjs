// Essencial 2: layout real do Gerenciar (medidas no navegador) e arrastar-e-soltar real no modo Reorganizar.
const { run, near } = require('../lib/harness.cjs');
run('manager', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/manager'); await wait(1200);
  await h.rpc('settings.update', { manager: { viewMode: 'thumbs' }, thumbnails: { allowPrivateHosts: true } });
  const ids = await h.inSw(async (base) => {
    const P = await chrome.bookmarks.create({ parentId: '1', title: 'Pasta Teste' });
    for (const [t, p] of [['Larga', '/ogwide'], ['Alta', '/ogtall'], ['Quadrada', '/ogsq'], ['Sem A', '/noog?a'], ['Sem B', '/noog?b']]) await chrome.bookmarks.create({ parentId: P.id, title: t, url: base + p });
    return P.id;
  }, base); await wait(1200);
  const pasta = await h.folderByName('Pasta Teste');
  await h.rpc('thumbs.start', { folderId: pasta.id, mode: 'og', redo: 'missing' }); await h.waitThumbs(); await wait(400);
  await page.goto(app + '#/manager?folder=' + encodeURIComponent(pasta.id)); await wait(1500);
  // miniaturas: mesmo tamanho, 16:10, imagens preenchem (cover), espaços reservados centralizados com gradiente
  const bs = await h.boxes('[role=option] .tb');
  must(bs.length === 5 && bs.every((b) => near(b.w, bs[0].w) && near(b.h, bs[0].h)), 'miniaturas com o mesmo tamanho');
  must(near(bs[0].w / bs[0].h, 1.6, 0.03), 'proporção 16:10');
  const fit = await page.locator('.tb .tb-img').evaluateAll((els) => els.map((e) => getComputedStyle(e).objectFit)); must(fit.length === 3 && fit.every((f) => f === 'cover'), 'imagens cobrem o quadro');
  const ph = await page.locator('.tb-ph').evaluateAll((els) => els.map((e) => ({ bg: getComputedStyle(e).backgroundImage, ok: !!e.querySelector('svg, .tb-emoji, span') })));
  must(ph.length === 2 && ph.every((p) => /linear-gradient/.test(p.bg)), 'placeholders com gradiente');
  // cards por linha
  const perRow = async () => { const b = await h.boxes('[role=option]'); return b.filter((x) => near(x.y, b[0].y, 2)).length; };
  await page.getByLabel('Cards por linha').selectOption('3'); await wait(500); must(await perRow() === 3, '3 por linha');
  await page.getByLabel('Cards por linha').selectOption('5'); await wait(500); must(await perRow() === 5, '5 por linha');
  await page.setViewportSize({ width: 560, height: 900 }); await wait(600); const n = await perRow(); must(n >= 1 && n < 5, 'janela estreita reduz colunas');
  const nb = await h.boxes('[role=option]'), pb = (await h.boxes('.pane-body'))[0]; must(nb.every((b) => b.w >= 90 && b.x + b.w <= pb.x + pb.w + 1), 'cards ≥96px e sem estourar o painel');
  await h.shot(page, 'narrow'); await page.setViewportSize({ width: 1280, height: 900 });

  // arrastar e soltar real (Reorganizar)
  await h.inSw(async () => { const A = await chrome.bookmarks.create({ parentId: '1', title: 'A' }); for (const n of ['a1', 'a2', 'a3']) await chrome.bookmarks.create({ parentId: A.id, title: n, url: 'https://a.example.com/' + n }); for (const n of ['t1', 't2']) await chrome.bookmarks.create({ parentId: '1', title: n, url: 'https://t.example.com/' + n }); });
  await h.rpc('settings.update', { manager: { viewMode: 'list' } });
  await page.goto(app + '#/manager'); await wait(1000);
  await page.getByRole('radio', { name: 'Reorganizar' }).click(); await wait(700);
  const L = page.locator('.pane[data-pane=left]'), R = page.locator('.pane[data-pane=right]');
  const row = (p, name) => p.locator('.bm-row').filter({ has: page.locator('.bm-title', { hasText: new RegExp('^' + name + '$') }) }).first();
  await row(R, 'A').dblclick(); await wait(600);
  await row(L, 't1').dragTo(R.locator('.pane-body'), { targetPosition: { x: 200, y: (await R.locator('.pane-body').boundingBox()).height - 8 } }); await wait(1000);
  const kids = (t) => h.inSw(async (t) => { const [f] = await chrome.bookmarks.search({ title: t }); return (await chrome.bookmarks.getChildren(f.id)).map((n) => n.title); }, t);
  must((await kids('A')).includes('t1'), 'arrastar entre painéis move no Chrome');
  await row(R, 'a3').dragTo(row(R, 'a1'), { targetPosition: { x: 200, y: 3 } }); await wait(1000);
  must((await kids('A')).indexOf('a3') < (await kids('A')).indexOf('a1'), 'arrastar dentro do painel reordena');
  await page.getByRole('button', { name: 'Desfazer' }).last().click(); await wait(1000);
  must((await kids('A')).indexOf('a1') < (await kids('A')).indexOf('a3'), 'desfazer reverte a ordem');
});
