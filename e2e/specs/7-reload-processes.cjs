// Essencial 7 (0.15.0): aviso de recarregar a extensão, botões flutuantes empilhados, concluídos no botão de processos e saída da página com o segundo plano desligado.
const { run } = require('../lib/harness.cjs');
const overlap = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
run('reload', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.rpc('settings.update', { thumbnails: { allowPrivateHosts: true }, links: { allowPrivateHosts: true } });
  await h.inSw(async (base) => {
    const S = await chrome.bookmarks.create({ parentId: '2', title: 'Lentos' }); for (let i = 0; i < 3; i++) await chrome.bookmarks.create({ parentId: S.id, title: 'Lento ' + i, url: base + '/slow?' + i });
  }, base); await wait(1200);
  const S = await h.folderByName('Lentos');

  // ---- aviso de recarregar (o manifesto carregado é 0.0.1; o pacote é o da versão atual)
  await page.goto(app + '#/groups'); const notice = page.getByTestId('reload-notice'); await notice.waitFor({ timeout: 5000 });
  const vw = 1280, vh = 900; let nb = (await h.boxes('[data-testid=reload-notice]'))[0];
  must(nb.x + nb.w > vw - 40 && nb.y + nb.h > vh - 40, 'aviso no canto inferior direito: ' + JSON.stringify(nb));
  await notice.click(); await wait(300); const modal = page.getByTestId('reload-modal');
  must(await modal.getAttribute('data-reason') === 'new-version' && /0\.0\.1/.test(await modal.innerText()), 'modal explica a nova versão: ' + await modal.innerText()); await h.shot(page, 'reload-modal');
  await page.getByRole('button', { name: 'Agora não' }).click();
  const pop = await h.ctx.newPage(); await pop.setViewportSize({ width: 396, height: 560 }); await h.setTab({ url: base + '/ok', title: 'ok' }); await pop.goto(h.popupUrl); await wait(1000);
  const banner = await pop.getByTestId('popup-reload').boundingBox(); const head = await pop.locator('.pop-head').boundingBox();
  must(!!banner && banner.y + banner.height <= head.y + 1, 'no popup o aviso fica ACIMA do cabeçalho'); await h.shot(pop, 'popup-reload'); await pop.close();

  // ---- botões flutuantes empilhados, sem se cobrir, em qualquer canto
  await h.rpc('thumbs.start', { folderId: S.id, mode: 'og', redo: 'missing' });
  const dock = page.getByTestId('process-dock'); await dock.waitFor({ timeout: 5000 });
  const both = async () => ({ r: (await h.boxes('[data-testid=reload-notice]'))[0], d: (await h.boxes('[data-testid=process-dock]'))[0] });
  let b = await both(); must(!overlap(b.r, b.d), 'botões não se sobrepõem (inferior direito)'); h.out.bottomRight = b;
  for (const pos of ['bottom-left', 'top-right', 'top-left']) {
    await h.rpc('settings.update', { processes: { dockPosition: pos } }); await wait(500); b = await both();
    must(!overlap(b.r, b.d), 'sem sobreposição em ' + pos);
    const right = pos.endsWith('right'), bottom = pos.startsWith('bottom');
    const u = { x0: Math.min(b.r.x, b.d.x), x1: Math.max(b.r.x + b.r.w, b.d.x + b.d.w), y0: Math.min(b.r.y, b.d.y), y1: Math.max(b.r.y + b.r.h, b.d.y + b.d.h) };
    must((right ? u.x1 > vw - 40 : u.x0 < 40) && (bottom ? u.y1 > vh - 40 : u.y0 < 120), 'posição respeitada: ' + pos + ' ' + JSON.stringify(u)); h.out[pos] = b;
  }
  await h.shot(page, 'dock-top-left'); await h.rpc('settings.update', { processes: { dockPosition: 'bottom-right' } }); await wait(400);

  // ---- ao terminar: 100%, "Remover" e "Conferir resultado"; o botão só some sem nenhum aviso
  await h.waitThumbs(); const done = page.getByTestId('pdock-done-thumbs'); await wait(1500);
  if (!(await done.count())) await dock.click().catch(() => undefined);
  await done.waitFor({ timeout: 4000 }).catch(async (e) => { h.out.debug = { html: await page.locator('.fdock').innerHTML(), st: await h.rpc('processes.status') }; throw e; });
  must(/100%/.test(await done.innerText()) && /concluído/i.test(await done.innerText()), 'concluído mostra 100%: ' + await done.innerText());
  must(await done.getByRole('button', { name: 'Remover' }).count() === 1 && await done.getByRole('button', { name: 'Conferir resultado' }).count() === 1, 'botões Remover e Conferir resultado'); await h.shot(page, 'dock-done');
  await done.getByRole('button', { name: 'Conferir resultado' }).click(); await wait(700);
  must(await page.getByTestId('thumbs-modal').getAttribute('data-phase') === 'done', 'conferir resultado abre a janela já no resultado');
  await page.locator('.modal-foot').getByRole('button', { name: 'Fechar' }).click(); await wait(400);
  must(await dock.count() === 0, 'sem avisos o botão de processos some');
  // verificação de links: concluir fora da página → aviso; "Remover" tira; "Conferir resultado" vai à página
  await page.goto(app + '#/tags'); await h.rpc('checks.linkStart'); await dock.waitFor({ timeout: 6000 });
  for (let i = 0; i < 60 && (await h.rpc('checks.linkStatus')).running; i++) await wait(300);
  await wait(1500); if (!(await page.getByTestId('pdock-done-links').count())) await dock.click();
  const dl = page.getByTestId('pdock-done-links'); await dl.waitFor({ timeout: 4000 }); await dl.getByRole('button', { name: 'Remover' }).click(); await wait(400);
  must(await dock.count() === 0, 'Remover tira o aviso e o botão some');
  await h.rpc('checks.linkStart'); await page.goto(app + '#/groups'); await dock.waitFor({ timeout: 6000 });
  for (let i = 0; i < 60 && (await h.rpc('checks.linkStatus')).running; i++) await wait(300);
  await wait(1500); if (!(await page.getByTestId('pdock-done-links').count())) await dock.click();
  await page.getByTestId('pdock-done-links').getByRole('button', { name: 'Conferir resultado' }).click(); await wait(500); must(page.url().endsWith('#/checks/links'), 'conferir resultado leva à página dos links');
  must(await dock.count() === 0, 'na própria página não há aviso');

  // ---- segundo plano desligado: sair da página pergunta e encerra
  await h.rpc('settings.update', { processes: { background: false } }); await page.goto(app + '#/checks/links'); await wait(800);
  await h.rpc('checks.linkStart'); await wait(800);
  await page.getByRole('button', { name: 'Tags' }).click(); await wait(500);
  const ask = page.getByRole('dialog', { name: 'Sair desta página?' }); must(await ask.count() === 1, 'pergunta antes de sair'); must(page.url().endsWith('#/checks/links'), 'a página não mudou ainda'); await h.shot(page, 'leave-ask');
  await ask.getByRole('button', { name: 'Cancelar' }).click(); await wait(300);
  must(page.url().endsWith('#/checks/links') && (await h.rpc('checks.linkStatus')).running, 'cancelar mantém a página e o processo');
  await page.getByRole('button', { name: 'Tags' }).click(); await wait(400); await page.getByRole('dialog', { name: 'Sair desta página?' }).getByRole('button', { name: 'Sair e encerrar' }).click(); await wait(900);
  must(page.url().endsWith('#/tags'), 'confirmando a página muda'); let ls = await h.rpc('checks.linkStatus'); for (let i = 0; i < 30 && ls.running; i++) { await wait(300); ls = await h.rpc('checks.linkStatus'); } must(!ls.running && ls.cancelled, 'e o processo foi encerrado: ' + JSON.stringify(ls));
  const log = await h.rpc('processes.log'); must(log.length === 1 && log[0].kind === 'left' && log[0].process === 'links', 'registro: saiu da página: ' + JSON.stringify(log));
  // janela de miniaturas fechada com o download rodando
  await h.rpc('thumbs.start', { folderId: S.id, mode: 'og', redo: 'all' }); await page.goto(app + '#/groups'); await wait(400);
  const open = page.getByTestId('thumbs-modal'); must(await open.count() === 0, 'sem janela aberta');
  // fechar a aba: aviso do navegador e, ao fechar mesmo, o serviço encerra o download e registra
  page.once('dialog', (d) => { h.out.beforeunload = d.type(); void d.dismiss(); });
  await page.close({ runBeforeUnload: true }); await wait(800);
  must(h.out.beforeunload === 'beforeunload', 'o navegador avisa antes de fechar a aba com processo rodando'); must(!page.isClosed(), 'recusando o aviso a aba continua aberta');
  await page.close(); await wait(1500);
  const p2 = await h.ctx.newPage(); await p2.goto(app + '#/settings/processes'); await wait(1200);
  const rpc2 = (m, ...a) => p2.evaluate(([m, a]) => chrome.runtime.sendMessage({ __fenix: 'call', method: m, args: a }).then((r) => (r.ok ? r.value : Promise.reject(r.error))), [m, a]);
  let ts = await rpc2('thumbs.jobStatus'); for (let i = 0; i < 30 && ts.running; i++) { await wait(300); ts = await rpc2('thumbs.jobStatus'); } must(!ts.running && ts.cancelled, 'fechar a aba encerrou o download (cancelado): ' + JSON.stringify({ r: ts.running, c: ts.cancelled }));
  must((await rpc2('processes.log')).some((e) => e.process === 'thumbs' && e.kind === 'left'), 'registro do download encerrado ao fechar a aba');
  // tela de configurações
  must(await p2.getByTestId('process-defs').innerText().then((t) => /Baixar miniaturas[\s\S]*Suporta/.test(t) && /Verificar links quebrados/.test(t) && /Só na própria tela/.test(t)), 'lista de processos e suporte');
  must(await p2.getByTestId('process-log').count() === 1 && (await p2.getByTestId('process-log').innerText()).includes('Encerrado ao sair'), 'registro aparece em Configurações'); await h.shot(p2, 'settings-processes');
  await p2.getByRole('button', { name: 'Limpar registro' }).click(); await wait(500); must(await p2.getByTestId('process-log-empty').count() === 1, 'limpar registro');
  // recarregar de verdade: o service worker reinicia
  const swBefore = h.ctx.serviceWorkers().length; await p2.getByTestId('reload-notice').click(); await p2.getByTestId('reload-extension').click().catch(() => undefined); await wait(4000);
  h.out.afterReload = { sw: h.ctx.serviceWorkers().map((s) => s.url().split('/')[2] === h.id), before: swBefore, pages: h.ctx.pages().map((p) => p.url().slice(-40)) };
  // o Chromium de teste (headless, extensão por --load-extension) não reativa a extensão depois de runtime.reload(): o reabrir da página NÃO é verificado aqui (ver TESTES-MANUAIS)
}, { manifest: (mf) => { mf.version = '0.0.1'; } });
