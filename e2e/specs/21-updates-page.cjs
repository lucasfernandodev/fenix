// Essencial 21 (0.29.0): Configurações › Atualizações (APIs nativas do Chrome: management.getSelf, runtime.requestUpdateCheck, onUpdateAvailable, reload).
const { run } = require('../lib/harness.cjs');
run('updates-page', async (h) => {
  const { page, app, wait, must } = h;
  // espiões instalados antes da página carregar: guardam o ouvinte de onUpdateAvailable e trocam reload por uma marca
  await page.addInitScript(() => {
    try {
      const add = chrome.runtime.onUpdateAvailable.addListener.bind(chrome.runtime.onUpdateAvailable);
      chrome.runtime.onUpdateAvailable.addListener = (fn) => { (window.__upd = window.__upd || []).push(fn); add(fn); };
      chrome.runtime.reload = () => { window.__reloaded = true; };
    } catch { /* sem chrome.runtime */ }
  });
  await page.goto(app + '#/settings/updates'); await wait(1200);
  must(await page.locator('h2', { hasText: 'Atualizações' }).count() === 1, 'página Configurações › Atualizações');
  must(await page.locator('.side-item', { hasText: 'Atualizações' }).count() === 1, 'item no menu, em Sobre');
  const info = await page.evaluate(() => ({ v: document.querySelector('[data-testid=update-version]').textContent, id: document.querySelector('[data-testid=update-id]').textContent, inst: document.querySelector('[data-testid=update-install]').textContent, url: document.querySelector('[data-testid=update-url]').textContent, detail: document.querySelector('[data-testid=update-detail]').textContent, mv: chrome.runtime.getManifest().version, rid: chrome.runtime.id, it: null }));
  must(info.v === info.mv && info.id === info.rid && /^[a-p]{32}$/.test(info.id), 'versão e ID vêm do Chrome: ' + JSON.stringify(info));
  must(info.inst.includes('descompactada') && info.detail.includes('não atualiza'), 'carregada sem compactação: explica que não há atualização automática: ' + info.inst);
  must(info.url === 'https://lucasfernandodev.github.io/fenix/updates/updates.xml', 'mostra o endereço de atualização do manifest: ' + info.url);
  must(await page.getByTestId('update-never').count() === 1 && await page.getByTestId('update-apply').count() === 0, 'sem verificação feita e sem atualização pendente');
  await h.shot(page, 'before');

  // verificação de verdade (o Chrome do teste responde algo; a tela não pode quebrar)
  await page.getByTestId('update-check').click(); await page.getByTestId('update-result').waitFor({ timeout: 15000 });
  const real = await page.getByTestId('update-result').getAttribute('data-status'); must(['no_update', 'throttled', 'error', 'update_available'].includes(real), 'resultado real do Chrome: ' + real);
  const saved = await page.evaluate(async () => (await chrome.storage.local.get('fenix:update-check'))['fenix:update-check']); must(saved && saved.status === real, 'guarda a última verificação');

  // resultados simulados
  const stub = async (res) => { await page.evaluate((r) => { chrome.runtime.requestUpdateCheck = async () => r; }, res); await page.getByTestId('update-check').click(); await wait(500); return page.getByTestId('update-result').innerText(); };
  let t = await stub({ status: 'no_update' }); must(t.includes('mais recente') && t.includes(info.mv), 'sem atualização: ' + t);
  t = await stub({ status: 'throttled' }); must(t.includes('limita') && await page.getByTestId('update-result').getAttribute('data-status') === 'throttled', 'limitado: ' + t);
  t = await stub({ status: 'update_available', version: '9.9.9' }); must(t.includes('9.9.9') && t.includes('baixando'), 'atualização disponível: ' + t);
  must(await page.getByTestId('update-apply').count() === 0, 'ainda não baixada: sem botão de instalar');
  await page.evaluate(() => { chrome.runtime.requestUpdateCheck = async () => { throw new Error('rede fora'); }; }); await page.getByTestId('update-check').click(); await wait(500);
  t = await page.getByTestId('update-result').innerText(); must(t.includes('Não foi possível verificar') && t.includes('rede fora'), 'erro mostrado: ' + t);

  // atualização baixada pelo Chrome (onUpdateAvailable) → botão instalar e recarregar
  await page.evaluate(() => { for (const f of window.__upd || []) f({ version: '9.9.9' }); }); await wait(400);
  must(await page.getByTestId('update-apply').innerText().then((x) => x.includes('9.9.9')), 'onUpdateAvailable mostra o botão “Instalar 9.9.9 e recarregar”');
  must(await page.getByTestId('update-ready').count() === 1, 'aviso de que já foi baixada'); await h.shot(page, 'ready');
  await page.getByTestId('update-apply').click(); await wait(500);
  must(await page.evaluate(() => window.__reloaded === true), 'o botão chama runtime.reload');

  // última atualização aplicada (gravada pelo serviço no onInstalled/update)
  await page.evaluate(() => chrome.storage.local.set({ 'fenix:last-update': { from: '0.0.1', to: '0.0.2', at: Date.now() } }));
  await page.reload(); await wait(1200);
  must((await page.getByTestId('update-applied').innerText()).includes('0.0.1') && (await page.getByTestId('update-applied').innerText()).includes('0.0.2'), 'mostra de/para da última atualização');
  await page.evaluate(() => chrome.storage.local.remove(['fenix:last-update', 'fenix:update-check', 'fenix:reopen']));
});
