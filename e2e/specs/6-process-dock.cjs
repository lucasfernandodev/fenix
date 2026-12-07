// Essencial 6: botão de processos em andamento (aparece fora da janela/página do processo) e página de duplicadas.
const { run } = require('../lib/harness.cjs');
run('dock', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: true }, links: { allowPrivateHosts: true } });
  await h.inSw(async (base) => {
    const A = await chrome.bookmarks.create({ parentId: '1', title: 'Trabalho' }); const B = await chrome.bookmarks.create({ parentId: A.id, title: 'Projetos antigos' }); const C = await chrome.bookmarks.create({ parentId: B.id, title: 'Referências com um nome bem comprido para quebrar linha' });
    await chrome.bookmarks.create({ parentId: A.id, title: 'Guia React', url: base + '/ok' }); await chrome.bookmarks.create({ parentId: C.id, title: 'Guia React (cópia)', url: base + '/ok' }); await chrome.bookmarks.create({ parentId: '2', title: 'Guia', url: base + '/ok' });
    const S = await chrome.bookmarks.create({ parentId: '2', title: 'Lentos' }); for (let i = 0; i < 8; i++) await chrome.bookmarks.create({ parentId: S.id, title: 'Lento ' + i, url: base + '/slow?' + i });
  }, base); await wait(1500);
  // duplicadas: sem URL repetida; botão "Deletar favorito"; data — caminho completo
  await page.goto(app + '#/checks/duplicates'); await wait(1500);
  const txt = await page.locator('.chk-group').first().innerText();
  must(!/Cópia \d|Deletar favorito|Manter este/.test(txt), 'sem "Cópia N", "Deletar favorito" nem "Manter este"');
  must(txt.split('http://127.0.0.1').length <= 2, 'URL aparece só no cabeçalho do grupo');
  const titles = await page.locator('.dup-title').allInnerTexts(); must(titles.join('|') === 'Guia|Guia React (cópia)|Guia React', 'cópias do mais recente para o mais antigo: ' + titles);
  const crumbs = await page.locator('.crumbs-path').last().innerText(); must(/Bookmarks|Other/.test(crumbs), 'caminho completo: ' + crumbs);
  must(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem horizontal');
  // linha inteira seleciona; barra azul respeita o raio do cartão
  await page.locator('.dup-copy').nth(1).locator('.dup-meta').click(); await wait(200);
  must(await page.locator('.dup-copy input:checked').count() === 1, 'clicar na linha (fora do input) seleciona');
  const rad = await page.evaluate(() => { const t = document.querySelector('.card .toolbar--sel'); const c = getComputedStyle(t); return { bg: c.backgroundColor, tl: c.borderTopLeftRadius, tr: c.borderTopRightRadius, card: getComputedStyle(t.parentElement).borderTopLeftRadius }; });
  must(parseFloat(rad.tl) >= parseFloat(rad.card) - 1.5 && parseFloat(rad.tr) >= parseFloat(rad.card) - 1.5 && parseFloat(rad.tl) > 0, 'toolbar selecionada com cantos arredondados: ' + JSON.stringify(rad)); await h.shot(page, 'dup');
  await page.locator('.dup-copy').nth(1).locator('.dup-title').click(); must(await page.locator('.dup-copy input:checked').count() === 0, 'clicar de novo desmarca');
  await page.locator('.dup-copy').nth(1).click(); await page.getByRole('button', { name: 'Excluir selecionados' }).click(); await page.locator('.modal').getByRole('button', { name: /Excluir/ }).last().click(); await wait(1000);
  must(!(await h.native()).some((s) => s.includes('Guia React (cópia)')), 'excluir selecionados remove a escolhida'); must((await h.native()).filter((s) => s.includes('/ok')).length === 2, 'as outras cópias ficam');
  // miniaturas em andamento + janela fechada → botão aparece
  const S = await h.folderByName('Lentos');
  await h.rpc('thumbs.start', { folderId: S.id, mode: 'og', redo: 'missing' });
  await page.goto(app + '#/groups'); await page.getByTestId('process-dock').waitFor({ timeout: 4000 });
  const dock = page.getByTestId('process-dock'); must(await dock.count() === 1, 'botão de processos aparece');
  await dock.click(); must(await page.getByText('Baixando miniaturas').count() === 1, 'popover mostra as miniaturas'); await h.shot(page, 'dock-open');
  const box = await h.boxes('[data-testid=process-dock]'); const vw = 1280, vh = 900; must(box[0].x + box[0].w > vw - 40 && box[0].y + box[0].h > vh - 40, 'canto inferior direito');
  await page.getByRole('button', { name: 'Abrir janela' }).click(); await wait(600);
  must(await dock.count() === 0, 'com a janela aberta o botão some'); must(await page.getByRole('dialog').getByText(/Baixando…/).count() === 1, 'janela abre direto no progresso');
  await page.locator('.modal-foot').getByRole('button', { name: 'Continuar em segundo plano' }).click(); await wait(1800);
  must(await dock.count() === 1, 'fechando a janela o botão volta');
  // desligar na configuração
  await h.rpc('settings.update', { ui: { processDock: false } }); await wait(800); must(await dock.count() === 0, 'opção desligada esconde o botão');
  await h.rpc('settings.update', { ui: { processDock: true } }); await h.rpc('thumbs.cancel'); await dock.waitFor({ state: 'detached', timeout: 9000 }).catch(() => undefined);
  must(await dock.count() === 0, 'processo cancelado: botão some');
  // verificação de links: botão some na própria página e aparece fora dela, levando de volta para lá
  await h.waitThumbs(); await h.rpc('checks.linkStart'); await page.goto(app + '#/checks/links'); await wait(1800);
  h.out.route = await page.evaluate(() => location.hash); h.out.dock = await dock.allInnerTexts(); h.out.st = [await h.rpc('checks.linkStatus'), await h.rpc('thumbs.jobStatus')].map((x) => x.running); await h.shot(page, 'links'); must(await dock.count() === 0, 'na página de links o botão não aparece'); must((await h.rpc('checks.linkStatus')).running, 'verificação segue rodando');
  await page.goto(app + '#/tags'); await dock.waitFor({ timeout: 4000 }); await dock.click(); must(await page.getByText('Verificando links').count() === 1, 'popover mostra a verificação de links');
  await page.getByRole('button', { name: 'Ir para a página' }).click(); await wait(500); must(page.url().endsWith('#/checks/links'), 'leva à página de links');
  await h.rpc('checks.linkCancel');
});
