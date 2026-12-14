# Fenix

Extensão do Chrome (Manifest V3) para organizar os favoritos: gerenciador em lista, miniaturas ou dois painéis, tags, busca com filtros, Homepage com carrosséis, verificações (duplicatas, links quebrados), miniaturas dos sites, grupos de links, backups e lixeira. Tudo fica **só neste navegador** — veja [a política de privacidade](docs/PRIVACIDADE.md).

## Instalar
1. Baixe `fenix-extension.zip` na [última release](https://github.com/lucasfernandodev/fenix/releases/latest) e extraia.
2. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor** e clique em **Carregar sem compactação**; escolha a pasta `fenix`.
3. Clique no ícone do Fenix (popup) ou abra uma nova aba (Homepage). Atalhos: `Alt+Shift+A` popup, `Alt+Shift+B` painel, `Alt+Shift+M` Gerenciar (mudam em `chrome://extensions/shortcuts`).

### Atualização automática (Linux, opcional)
A release traz também `fenix-<versão>.crx`, e o GitHub Pages serve o `updates.xml`. No Linux, o Chrome só instala e atualiza extensões de fora da loja por política: crie o arquivo `/etc/opt/chrome/policies/managed/fenix.json` (Chromium: `/etc/chromium/policies/managed/`) com

```json
{ "ExtensionInstallForcelist": ["cahffchccjepnajcaainejcdfiopigbn;https://lucasfernandodev.github.io/fenix/updates/updates.xml"] }
```

reinicie o navegador e confira em `chrome://policy` e `chrome://extensions`. O Chrome busca versões novas sozinho a cada poucas horas (ou em “Atualizar extensões agora”). Essa instalação tem outro ID do que a pasta descompactada: **exporte um backup antes e importe depois**.

Chrome 116 ou mais novo. Os favoritos continuam sendo os do Chrome: o Fenix guarda por cima deles só o que o Chrome não tem (tags, descrição, anotações, miniaturas, grupos…).

## Desenvolver
```bash
npm install
npm run dev          # build contínuo em dist/
npm run typecheck    # tsc estrito
npm test             # Vitest (unidade, integração e desempenho com 20 mil favoritos)
npm run build        # tsc + vite → dist/
npm run package      # fenix-extension.zip e fenix-source.zip
npm run e2e          # Chromium real com a extensão carregada (precisa do Playwright)
```
`npm run e2e` usa o Playwright global (`NODE_PATH=$(npm root -g)`). Cada fase tem seu script em `e2e/` (`f1` … `f9`); para rodar só algumas: `node e2e/run-all.cjs f8 f9`. O e2e copia `dist/` para `/tmp/fenix-e2e` e concede as permissões na cópia do manifesto, porque os prompts nativos não podem ser automatizados.

## Arquitetura (resumo)
Camadas, de baixo para cima: `core` → `database` (IndexedDB) → `integrations` (Chrome, rede, imagens) → `modules` (regras de negócio) → `background` (service worker e RPC) → `ui-core` → `components` → `pages`. A interface nunca toca o banco nem `chrome.bookmarks`: tudo passa pelo RPC `api.<módulo>.<função>`. Opções vivem num registro único (`src/modules/settings/registry.ts`): tipo, padrão e validação saem de lá. Detalhes e decisões de cada fase: [docs/GUIA-FENIX.md](docs/GUIA-FENIX.md); roteiro de testes manuais e o que **não** foi verificado em cada versão: [docs/TESTES-MANUAIS.md](docs/TESTES-MANUAIS.md).

## Releases
Subir a versão em `package.json` (e `manifest.json`/`constants.ts`) e dar push na `main` dispara a Action que roda `tsc` + testes e publica `v<versão>` com os dois zips.
