// Essencial 9 (0.16.0): menu de contexto das páginas ligável/desligável e "Permitir processos em segundo plano" somente leitura enquanto um processo roda.
const { run } = require('../lib/harness.cjs');
run('menus-lock', async (h) => {
  const { page, app, wait, must, base } = h;
  await page.goto(app + '#/'); await wait(1000);
  await h.rpc('settings.update', { links: { allowPrivateHosts: true } });
  await h.inSw(async (base) => {
    const S = await chrome.bookmarks.create({ parentId: '2', title: 'Lentos' }); for (let i = 0; i < 3; i++) await chrome.bookmarks.create({ parentId: S.id, title: 'Lento ' + i, url: base + '/slow?' + i });
  }, base); await wait(1200);

  // ---- menu de contexto: espiona os itens criados pelo Fenix (prefixo fenix-pg-)
  await h.inSw(() => { self.__pg = []; const c = chrome.contextMenus.create.bind(chrome.contextMenus); chrome.contextMenus.create = (o, cb) => { if ((String(o.id).startsWith('fenix-pg-') || String(o.id).startsWith('grp-'))) self.__pg.push(o.id); return c(o, cb); }; });
  await h.setTab({ url: base + '/ok', title: 'ok' });
  await h.inSw(() => { self.__pg.length = 0; });
  await h.rpc('settings.update', { menus: { page: false } }); await h.setTab({ url: base + '/ok?2', title: 'ok2' }); await wait(1500);
  const off = await h.inSw(() => self.__pg.slice()); must(off.length === 0, 'desligado: nenhum item do Fenix (páginas nem grupos) no menu de contexto: ' + JSON.stringify(off));
  await h.rpc('settings.update', { menus: { page: true } }); await wait(1500);
  const on = await h.inSw(() => self.__pg.slice()); must(on.some((i) => i.endsWith('add')) && on.some((i) => i.endsWith('manage')) && on.some((i) => i === 'grp-root'), 'ligado de novo: itens voltam sem recarregar: ' + JSON.stringify(on));
  await page.goto(app + '#/settings/general'); await wait(800);
  const sw = page.getByRole('switch', { name: 'Menu do Fenix no botão direito das páginas' });
  must(await sw.getAttribute('aria-checked') === 'true', 'interruptor na tela de configurações (ligado)');
  await sw.click(); await wait(800); must((await h.rpc('settings.get')).menus.page === false, 'o interruptor desliga a opção');
  await sw.click(); await wait(500);

  // ---- segundo plano: somente leitura enquanto verifica links
  await page.goto(app + '#/settings/processes'); await wait(800);
  const bg = page.getByRole('switch', { name: 'Permitir processos em segundo plano' });
  must(!(await bg.isDisabled()), 'sem processo rodando o interruptor é editável');
  await h.rpc('checks.linkStart'); await wait(1500);
  must(await bg.isDisabled() && await page.getByTestId('process-bg-locked').count() === 1, 'com processo em segundo plano rodando fica somente leitura'); await h.shot(page, 'settings-bg-locked');
  await bg.click({ force: true }).catch(() => undefined); await wait(300);
  must((await h.rpc('settings.get')).processes.background === true, 'clicar não altera a opção');
  for (let i = 0; i < 80 && (await h.rpc('checks.linkStatus')).running; i++) await wait(300);
  await wait(2500);
  must(!(await bg.isDisabled()) && await page.getByTestId('process-bg-locked').count() === 0, 'terminado o processo, o interruptor volta a ser editável');
  await bg.click(); await wait(500); must((await h.rpc('settings.get')).processes.background === false, 'e então pode ser desligado');
});
