// Essencial 4: pipeline de miniaturas com rede real (servidor local): og:image, captura de tela, falhas, duplicadas e reaproveitamento.
const { run } = require('../lib/harness.cjs');
run('thumbs', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/manager'); await wait(1000);
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: true, captureDelayMs: 500 }, links: { allowPrivateHosts: true } });
  await h.inSw(async (base) => { const T = await chrome.bookmarks.create({ parentId: '2', title: 'Pasta T' }); for (const [t, p] of [['Com og', '/ogwide'], ['Dup', '/ogwide'], ['Sem og', '/noog'], ['Quebrado', '/gone']]) await chrome.bookmarks.create({ parentId: T.id, title: t, url: base + p }); }, base);
  await wait(1200); const T = await h.folderByName('Pasta T');
  const plan = await h.rpc('thumbs.plan', { folderId: T.id }); must(plan.duplicates >= 1, 'plano detecta duplicadas');
  await h.rpc('thumbs.start', { folderId: T.id, mode: 'auto', redo: 'missing', skipDuplicates: true }); const job = await h.waitThumbs();
  must(job.skippedDuplicates >= 1, 'job conta a duplicada pulada'); const st = await h.rpc('thumbs.status', ['/ogwide', '/noog', '/gone'].map((p) => base + p));
  must(st[base + '/ogwide']?.status === 'ok' && st[base + '/ogwide'].source === 'og', 'og:image baixada');
  must(st[base + '/noog']?.status === 'ok' && st[base + '/noog'].source === 'capture', 'sem og cai na captura de tela real');
  must(st[base + '/gone']?.status !== 'ok', 'página 404 não gera miniatura');
  must((h.fixtures.hits['/wide.png'] || 0) === 1, 'com "pular duplicadas", a repetida não baixa de novo: ' + h.fixtures.hits['/wide.png']);
  // refazer não troca imagem boa nem apaga captura
  await h.rpc('thumbs.start', { folderId: T.id, mode: 'og', redo: 'all' }); await h.waitThumbs();
  const st2 = await h.rpc('thumbs.status', [base + '/noog', base + '/ogwide']);
  must(st2[base + '/noog'].status === 'ok' && st2[base + '/ogwide'].status === 'ok', 'refazer preserva miniaturas boas');
  // manual: link de imagem em favorito quebrado pela interface
  await h.rpc('settings.update', { manager: { viewMode: 'thumbs' } });
  await page.goto(app + `#/manager?folder=${T.id}`); await wait(1500);
  const imgs = await page.locator('.tb .tb-img').count(); must(imgs >= 2, 'cards mostram as imagens (' + imgs + ')');
  await page.locator('[role=option]', { hasText: 'Quebrado' }).first().getByRole('button', { name: /Editar/ }).click(); await wait(300);
  await page.getByRole('radio', { name: 'Link da imagem' }).click(); await page.getByLabel('Endereço da imagem').fill(base + '/sq.png');
  await page.locator('.modal').getByRole('button', { name: 'Salvar' }).click(); await wait(1500);
  must((await h.rpc('thumbs.status', [base + '/gone']))[base + '/gone']?.status === 'ok', 'link manual de imagem vira miniatura');
});
