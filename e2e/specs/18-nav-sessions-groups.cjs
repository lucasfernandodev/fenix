// Essencial 18 (0.25.0): Sessões salvas em Grupos; Verificações: Classificador em Links; grupo “Recursos”.
const { run } = require('../lib/harness.cjs');
run('nav-sessions-groups', async (h) => {
  const { page, app, wait, must } = h;
  await page.goto(app + '#/checks'); await wait(800);
  const nav = page.getByRole('navigation', { name: 'Verificações' });
  const heads = await nav.locator('.side-group-head').allTextContents(); h.out.heads = heads;
  must(JSON.stringify(heads.map((t) => t.trim())) === JSON.stringify(['Duplicatas', 'Links', 'Recursos']), 'grupos do menu: ' + heads);
  must(!(await page.content()).includes('Arquivos') && !(await page.content()).includes('Sessões salvas'), 'sem “Arquivos” nem “Sessões salvas” em Verificações');
  await nav.locator('.side-group-head', { hasText: 'Links' }).click(); await wait(200);
  const items = await nav.locator('.side-group-items .side-item').allTextContents(); h.out.items = items;
  must(items.includes('Verificar links quebrados') && items.includes('Classificador'), 'Classificador dentro de Links: ' + items);
  await nav.getByRole('button', { name: 'Classificador' }).click(); await wait(500);
  must(page.url().endsWith('#/checks/classifier') && await page.locator('h2.chk-h2', { hasText: 'Classificador' }).count() === 1, 'abre o classificador');
  await nav.locator('.side-group-head', { hasText: 'Recursos' }).click(); await wait(200); h.out.after = await nav.innerText(); await nav.locator('.side-item', { hasText: 'Recursos' }).click(); await wait(500);
  must(page.url().endsWith('#/checks/resources'), 'Recursos abre');
  await h.shot(page, 'checks-nav');
  await page.goto(app + '#/checks/sessions'); await wait(900);
  must(page.url().endsWith('#/groups/sessions'), 'rota antiga leva para Grupos: ' + page.url());
  must(await page.getByRole('radio', { name: 'Sessões salvas', checked: true }).count() === 1, 'aba Sessões salvas ativa');
  await h.shot(page, 'groups-sessions');
  await page.getByRole('radio', { name: 'Grupos' }).click(); await wait(500);
  must(page.url().endsWith('#/groups') && await page.getByRole('heading', { name: 'Grupos' }).count() >= 1, 'volta à lista de grupos');
  await h.shot(page, 'groups-tabs');
});
