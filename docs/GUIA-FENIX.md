# Guia de desenvolvimento — Fenix

> Fenix é a reescrita do Advanced Bookmark Manager (ABM, v1.20.0). Este guia reúne o que a ABM aprendeu: especificações, comportamento esperado (código e interface), estilos, problemas já vividos e o que muda. Ele é o contrato do projeto: se o código e o guia divergirem, atualize o guia no mesmo commit.

Fontes usadas: briefing original da ABM, documento de lições (v1.0–v1.17), documento de segurança de dados (v1.19), prompt complementar de segurança, changelog completo e CSS do pacote v1.20.0, e os pedidos feitos ao longo das conversas.

---

## 0. Como trabalhar (regras fixas do Lucas)

1. **Só implementar o que foi pedido.** Ideia nova vai em texto, não em código.
2. **Pedido com dois sentidos:** declarar a interpretação em uma frase antes de construir (ou perguntar, se errar sair caro). Verbos ambíguos: mesclar, sincronizar, limpar, importar, reorganizar.
3. **Toda mudança visual é verificada num Chromium real** com a extensão carregada: captura de tela **olhada**, mais medidas (`boundingBox`: posição, espaçamento, largura, "está dentro do container", "não ficou atrás do cabeçalho"). Terminar com `pageerror` vazio.
4. **Toda opção nova leva:** tipo + padrão + sanitização + entrada no registro de opções + tela de configuração + teste + changelog.
5. **Toda entrega termina dizendo o que foi verificado e o que NÃO foi** (rede externa, prompt nativo de permissão, dados reais).
6. **Ciclo por versão:** implementar → `tsc --noEmit` → `vitest run` → verificação no Chromium → subir versão (constants, package.json, manifest) → changelog → `npm run package` → entregar.
7. **Entregar também o código-fonte** (zip sem `node_modules`/`dist`) a cada versão. A ABM perdeu o fonte quando o container foi substituído e só restou o build minificado. O fonte do Fenix nunca mais pode viver só no container.
8. Respostas em português do Brasil, curtas; o que importa primeiro.

---

## 1. Escopo: o que o Fenix precisa fazer

### 1.1 Núcleo (paridade com a ABM)
| Área | Resumo do comportamento |
|---|---|
| Sincronização | Bidirecional com `chrome.bookmarks`. Fila serial, guard de origem, journal, reconciliação por alarme. |
| Favoritos/pastas | CRUD, mover, copiar, reordenar, lote, drag and drop, seleção múltipla, lixeira com desfazer. |
| Tags | CRUD, cores, filtro, lote; tags de sistema somente leitura (`assets`, `non-interactive`). |
| Busca | Sintaxe de filtros, histórico `:h`, pesquisa externa `:g`/`:d`, recentes, sugestões. |
| Relacionados | Por domínio (e opcionalmente tags compartilhadas). |
| Homepage (nova aba) | Pesquisa central, "Mais visitados", carrosséis, painel de detalhes, imagem de fundo. |
| Gerenciar | Árvore de pastas e visão por tags; listas e miniaturas; **novo modo Reorganizar** (seção 2). |
| Verificações | **Nova área** que funde Duplicatas, Comparar e Saúde (seção 3). |
| Grupos de sites | Conjuntos de sites (de abas ou favoritos) restauráveis; cores dos grupos de abas do Chrome. |
| Miniaturas | og:image + captura; lote; por grupo; compartilhadas por URL normalizada. |
| Importar/exportar | HTML Netscape com bloco de metadados, JSON esquema 2, configurações modulares. Compatibilidade garantida **entre versões do próprio Fenix** (seção 5.1). |
| Segurança de dados | Marcador fora do IndexedDB, estados, tela de decisão, diagnóstico, persistência. |
| Popup | Navegador de pastas, busca rápida, adicionar aba atual, mesclar favorito existente. |
| Menu de contexto | Adicionar aos favoritos, "Favoritos de <site>", atualizar link no grupo. |
| Sessões | Guarda abas abertas (opcional) e restaura após fechamento inesperado. |
| Nova aba única | Se já existe aba vazia na janela, foca nela (seção 6.9). |
| Configurações | Menu lateral em grupos recolhíveis, registro de opções, permissões, novidades. |
| Atalhos | `Alt+Shift+B` abre o painel; `Alt+Shift+S` salva a aba atual. |

### 1.2 Mudanças pedidas para o Fenix
1. **Gerenciar › modo "Reorganizar"** (seção 2).
2. **Aba "Verificações"** com menu lateral no estilo das configurações, fundindo Duplicatas / Comparar / Saúde (seção 3).
3. **Opção global "ignorar assets em verificações automáticas"** (seção 3.4).
4. Código-fonte entregue junto com cada versão (regra 7).

---

## 2. Gerenciar › Reorganizar

**Interpretação confirmada pelo Lucas:** é o equivalente a **dois navegadores de arquivos lado a lado** para mover/copiar de um lado para o outro (aqui os "arquivos" são pastas e favoritos). O objetivo é **navegar mais rápido e com visão mais ampla** ao reorganizar favoritos. Implementação: **dois painéis** (A e B) dentro do Gerenciar, estilo gerenciador de arquivos de dois painéis. Cada painel navega **de forma independente** e pode estar em **uma pasta, uma tag ou uma busca** diferente. Dentro de cada painel há uma **faixa de abas de localização** (abrir pasta em nova aba do painel, fechar, alternar), de modo que "abas diferentes abertas ao mesmo tempo" valha para os dois lados.

Comportamento:
- O seletor de modo no topo do Gerenciar passa a ter **Lista | Miniaturas | Reorganizar**. A escolha é salva (`manager.viewMode`).
- Cada painel mostra: faixa de abas, barra de caminho (breadcrumb clicável), filtro local e a lista de itens (pastas e favoritos). Pastas abrem com duplo clique/Enter; "subir um nível" com Backspace/Alt+↑.
- **Arrastar de um painel para outro move**; **Ctrl (⌥ no Mac) ao soltar copia**; o cursor e o indicador mostram "Mover" ou "Copiar". Arrastar para **uma pasta visível** a coloca dentro dela; arrastar para a **aba de outro local** (ou para o painel inteiro) solta na pasta aberta do painel.
- Arrastar dentro do mesmo painel reordena (antes/depois) ou move para dentro de uma pasta.
- Seleção múltipla (clique, Ctrl/Shift, caixa de seleção): arrasta o conjunto inteiro, com contador no fantasma do arraste.
- **Alternativa sem mouse (obrigatória):** menu de contexto e atalhos "Mover para o outro painel (F6)" e "Copiar para o outro painel (F5)", como no estilo Total Commander.
- Copiar um favorito cria um novo favorito (novo id, tags/descrição/anotações copiadas); copiar pasta copia a subárvore. Copiar para a **mesma pasta** é permitido (vira cópia numerada) — pedir confirmação se houver mais de 50 itens.
- Mover/copiar passa pela **mesma fila serial** e pelos mesmos serviços do resto da extensão (nada de lógica própria no componente). Cada operação gera **desfazer** (toast com "Desfazer") e um aviso "“A” movido para “B”" com **Detalhes** (caminho completo da origem).
- Soltar na própria pasta de origem **não faz nada** e não destaca a pasta como alvo.
- Cancelar o arraste (Esc ou soltar fora) **não deixa a borda pontilhada presa** (bug da ABM v1.6.1).
- Painéis de alturas iguais; cada um rola sozinho; a página **não ganha rolagem horizontal**. Em janela estreita (< 900 px) os painéis empilham e o arraste entre eles continua funcionando.
- Estado persistido: pasta/aba aberta de cada painel e painel ativo (`manager.reorganize`).

Aceite: arrastar 1 e N favoritos entre painéis (mover e copiar); arrastar pasta; reordenar; cancelar; desfazer; teclado; refletir no Chrome; estados vazios.

---

## 3. Área "Verificações" (Duplicatas + Comparar + Saúde)

Novo item no menu superior, **substituindo** Duplicatas, Comparar e Saúde. Menu lateral **igual ao das configurações** (seção 7.5): grupos recolhíveis, destaque do grupo ativo, scroll interno, volta ao topo ao escolher.

| Grupo | Itens |
|---|---|
| **Duplicatas** | *Encontrar duplicatas* (critérios por URL) • *Entre duas pastas* (o antigo Comparar) |
| **Links** | *Verificar links quebrados* |
| **Arquivos** | *Classificador* (assets) |
| **Sessões** | *Sessões salvas* (veio de Saúde; mantida para não perder a função) |

> Confirmado pelo Lucas: Sessões fica em Verificações.

### 3.1 Duplicatas
- Critérios: URL idêntica, URL normalizada, mesmo domínio (relacionamento, **não** prova de duplicidade), URL semelhante (com porcentagem).
- Normalização configurável: ignorar protocolo, `www`, fragmento, parâmetros de rastreamento (`utm_*`, `fbclid`, `gclid`…), barra final, caixa do domínio. **Parâmetros que mudam o conteúdo não são removidos.**
- Grupos mostram título, URL, domínio, pasta, tags, data. Ações: selecionar um/vários/todos, manter um e excluir os demais, mover, **mesclar metadados** (tags, descrições, anotações, datas, metadados — nada descartado em silêncio), comparar lado a lado. Confirmação com a **quantidade** afetada; exclusões vão para a lixeira (com desfazer).
- Ordenação dos grupos: mais/menos duplicatas, título, domínio.

### 3.2 Entre duas pastas (antigo Comparar)
Mesmo motor das duplicatas, com **dois seletores de pasta (A e B)** e troca (⇄).
- Resultado em três colunas/abas: **só em A**, **só em B**, **nas duas**.
- Critério de igualdade: *equivalentes* (URL normalizada), *idênticos*, *mesma página*. Opção "incluir subpastas".
- Ações em lote: copiar/mover para a outra pasta, excluir o repetido de um dos lados (com desfazer), copiar URLs, exportar CSV.
- Também acessível pelo menu de contexto da pasta: "Comparar com outra pasta…" (abre aqui já com A preenchida).

### 3.3 Links quebrados
- Testa cada favorito **sem cookies**, escalonando: `HEAD` → `GET` → nova tentativa em falha passageira → tentativa sem ler status (no-cors) → https para links http. Registrar qual tentativa deu o resultado.
- Estados: **funcionando (2xx)**, **redirecionado**, **quebrado (404/410…)**, **erro do servidor (5xx)**, **inacessível** (rede), **bloqueou a verificação** (403/429/desafio Cloudflare/AWS WAF **não** contam como quebrado).
- Filtros combináveis: Com problema, Redirecionados, Bloquearam, Funcionando, Todos + **filtro por domínio**.
- Ações: reverificar, usar URL final, ignorar, excluir; painel **Detalhes**; menu de contexto (detalhes, abrir em nova aba, editar, mover, copiar URL, ver pasta de origem, excluir).
- Título e URL cortados em 32 caracteres com `...` (texto completo na dica).
- **Valida cada salto de redirecionamento** (`redirect: 'manual'`): um site público não pode levar a `localhost`/rede privada (risco que a ABM deixou aberto). Hosts privados bloqueados por padrão, com opção explícita.
- Respeita "ignorar assets" e "não interativos" (3.4).

### 3.4 Classificador (assets) e a opção de ignorar
- Percorre os favoritos e **lista os assets**: imagem, vídeo, áudio, script, CSS, fonte, PDF etc. Reconhece pela extensão/URL **e** pelo `Content-Type` do servidor. Permite **corrigir manualmente** ("Não é asset") e **adicionar o marcador `assets`** (tag de sistema somente leitura, alterada só aqui).
- **Propriedade "Não verificar automaticamente" (`excluded`)** em **cada favorito e cada pasta** (decisão do Lucas). Liga/desliga ao **editar** o favorito/pasta e, em **Verificações** (links quebrados e demais), pode ser ligada/desligada para **vários favoritos de uma vez**. Regras:
  - Pasta com `excluded` vale para **todos os descendentes** (herança); o favorito pode ligar a própria propriedade sem a pasta.
  - Favoritos com a tag de sistema `assets` são **ignorados por padrão** enquanto `automation.skipAssets` estiver ligado (opção global, padrão **ligado**); desligar a opção global não limpa a propriedade individual.
  - Tudo que percorre favoritos sozinho respeita isso: **miniaturas em lote, verificador de links, coleta de og:image e futuras verificações**. Cada execução em lote mostra "Pular excluídos" com o valor padrão e permite mudar **naquela** execução.
  - A propriedade **substitui** a lista "Não interativos" e a tag `non-interactive` da ABM (a tag de sistema `assets` continua, aplicada pelo Classificador).
  - Função pura única `isExcluded(bookmark, folderChain, hasAssetsTag, settings)` em `modules/automation/exclusion.ts`, usada por todos os jobs.
- Teste obrigatório: favorito `excluded`, favorito em pasta `excluded` e asset (com a opção global ligada) **nunca** geram requisição em nenhum job automático; sem a propriedade (e com a global desligada), geram.

---

## 4. Arquitetura

### 4.1 Pilha
TypeScript estrito, React 18, Vite (entradas: `app`, `popup`, `service-worker`; worker com nome fixo `service-worker.js`), Vitest + jsdom + `fake-indexeddb`, Playwright (Chromium) para a interface. **Única dependência de execução: React.** Sem bibliotecas extras sem aviso. Alias `@/` → `src/`.

### 4.2 Camadas e pastas
```
src/
  core/            tipos, constantes, utilidades puras (url, domínio, ids), change-bus, erros, changelog
  database/        db.ts (único que toca indexedDB), schema, migrações, repositórios
  integrations/    adaptadores chrome.* (bookmarks, tabs, permissions…) — fáceis de simular
  modules/<área>/  service.ts (regra de negócio) + arquivos de lógica pura + types
  background/      service-worker.ts (só liga as peças) + runtime.ts (RPC)
  ui-core/         contexto, hooks, cliente da API, roteador, persistência
  components/      ui/ (Button, Modal, Menu, Select, Segmented, Switch, Field…) e por área
  pages/           uma pasta por tela
  popup/           entrada do popup
  styles/          tokens.css, themes.css, global.css, components.css
tests/             unitários, regressão, helpers (fake-chrome, env)
e2e/               suíte Playwright versionada, com capturas de referência
scripts/package.mjs
docs/
```
Regras: componente **nunca** acessa o banco nem `chrome.*` de dados; lógica de domínio em módulos puros e pequenos; sem dependência circular; validação e normalização centralizadas; erros tratados em um ponto (`AppError` com `code`).

### 4.3 RPC
Uma fachada `api.<namespace>.<método>` entre interface e service worker via `chrome.runtime.sendMessage({ __fenix: 'call', method, args })`. O listener confere `sender.id`, valida o nome com regex e exige que o método exista. Respostas `{ ok, value | error }`. Isso é também o que permite **semear dados nos testes de navegador** só mandando mensagens.
O worker dono do banco é o único contexto que abre o IndexedDB. Páginas e popup só falam por mensagem.

### 4.4 Estado e eventos
- **Barramento de mudanças (`changeBus`)** com contadores `rev` por entidade (bookmark, folder, tag, thumb, settings, trash, backup, meta). A interface refaz consultas só quando o `rev` da entidade muda (com agrupamento por tempo, ~150 ms). **Copiar o conjunto antes de limpar** (o atualizador do `setState` pode rodar depois de `dirty.clear()`).
- Índice de busca em memória, **incremental** (a ABM reconstruía tudo a cada mudança — dívida a não repetir).
- Listas grandes **virtualizadas**; carregamento progressivo; consultas indexadas.

### 4.5 Sincronização com o Chrome
- Leitura inicial por `getTree()` **sem duplicar** registros; associação por `chromeBookmarkId`, mas o id interno é UUID estável.
- Eventos: `onCreated`, `onChanged`, `onMoved`, `onRemoved`, `onChildrenReordered`.
- **Fila serial** (`SerialQueue`) para tudo que escreve; `engine.exclusive(...)` para operações compostas.
- **`OriginGuard`**: eventos causados pela própria extensão são reconhecidos e descartados (sem ciclos). Processamento **idempotente**.
- **Journal (`inflight`)** em meta: se o worker morrer no meio de um comando, a próxima inicialização reconcilia.
- **Reconciliação** na inicialização e por `chrome.alarms` (`sync.reconcileMinutes`, 5–1440, padrão 30), compara nativo × interno.
- Exclusão de pasta: nunca presumir eventos individuais dos descendentes; tratar a subárvore. Política configurável `sync.onNativeDelete` (`remove` | `keep`).
- Conflito real: preservar dados, nunca sobrescrever metadados em silêncio; alteração externa atualiza só os campos que mudaram.
- O worker é efêmero: **nenhum estado só em memória**; listeners registrados de forma **síncrona** no escopo global.

### 4.6 Banco (IndexedDB)
Stores: `bookmarks` (índices: url, domain, folderId, tags multiEntry, chromeBookmarkId), `folders` (parentId, chromeFolderId), `tags` (name), `settings`, `meta`, `trash`, `backups`, `thumbRefs`/`thumbBlobs` (chave = URL normalizada, compartilhada entre favoritos e itens de grupo), `groups`, `sessions`, `linkChecks`, `assetFlags`.
Migrações versionadas, **atômicas** (transação `versionchange`); a versão só é registrada como concluída depois de abrir com sucesso.

### 4.7 Modelo
- **Favorito:** `id` (UUID), `chromeBookmarkId?`, `title`, `url`, `domain`, `folderId`, `tags[]`, `description?`, `notes?`, `createdAt`, `updatedAt`, `lastVisitedAt?`, `favicon?`, `position`, `excluded?`, `metadata{}`.
- **Pasta:** `id`, `chromeFolderId?`, `name`, `parentId`, `position`, `excluded?`, `createdAt`, `updatedAt`, `metadata{}`.
- **Tag:** `id`, `name`, `color`, `description?`, `system?: 'assets'`, datas.
- **Grupo:** `id`, `name`, `color` (cores dos grupos de abas do Chrome), `items[{id,url,title,bookmarkId?,fromTab?}]`, datas. `fromTab` decide o método automático de miniatura.
- URLs: só `http(s)` (e `chrome-extension` interno). `javascript:` e `data:` recusados na entrada, na importação e ao abrir.

---

## 5. Segurança e persistência dos dados (herdar integralmente)

**Regra fundamental:** diante de qualquer dúvida sobre existência, integridade ou compatibilidade dos dados, **preserve o estado atual e peça decisão explícita**. Ausência de dados nunca autoriza apagar, recriar ou sobrescrever.

1. **Um único contexto acessa o banco** (`database/db.ts`, origem `chrome-extension://`). Um teste audita que nada fora dele usa `indexedDB` ou `deleteDatabase`.
2. **Marcador fora do banco:** `chrome.storage.local["fenix-init-marker"]` com metadados apenas (id da instalação, versões, contagens, `hadData`, última migração, persistência, última exportação, últimos 40 eventos). Não é prova de integridade; serve para detectar inconsistência e bloquear recuperações destrutivas.
3. **Estados:** instalação nova, íntegro, vazio inesperado, ausente com histórico, estrutura inconsistente, versão mais nova, migração falhou, cota, ilegível. Todos exceto os dois primeiros **bloqueiam** (a API devolve `DATA_GUARD`; só `safety.*` responde) e a interface mostra a tela de decisão.
4. **Banco ausente não é recriado** quando o marcador diz que já houve dados (`oldVersion === 0` + `tx.abort()`).
5. **Nada apaga sozinho.** Ações: "Tentar de novo" e "Continuar com dados vazios" (digitar `CONTINUAR`). "Apagar dados" exige digitar `APAGAR` e avisa a guarda antes.
6. **Falhas classificadas** (`StorageReason`): criação recusada, migração, versão mais nova, cota, abertura.
7. **Persistência:** `unlimitedStorage` no manifest; `navigator.storage.persist()` **não existe em service worker** → pedido por uma página, no máximo a cada 24 h, resultado registrado. Não é garantia.
8. **Integridade e diagnóstico** (Configurações › Dados e segurança): stores, índices, estrutura, referências pasta/tag, contagens × último registro. O diagnóstico traz **só contagens e metadados**, nunca URLs ou anotações.
9. `deleteDatabase()` existe só para testes e zera a política de criação (política global vazando entre testes já causou falha).

### 5.1 Formatos
- **Backup completo JSON (esquema 2):** `format: "fenix-backup"`, `formatVersion`, `extension.version`, `exportedAt`, `categories` (incluído/excluído), `data` (pastas, favoritos, tags), `preferences` (arquivo modular), `groups`. **Incluído:** favoritos, pastas, tags, descrições, anotações, configurações, grupos. **Excluído:** miniaturas, lixeira, backups anteriores, pesquisas recentes, imagem de fundo, permissões. Nenhum token/credencial.
- **Compatibilidade dos formatos do Fenix (decisão do Lucas):** o Fenix começa do zero; **backups da ABM não são mais suportados**. A partir do Fenix 0.1.0, **todo arquivo que o Fenix exporta deve continuar importável pelas versões seguintes**. Regras:
  1. Mudanças de formato são **aditivas** (campo novo opcional com padrão). Remover/renomear campo exige `formatVersion` novo **e** um conversor da versão anterior.
  2. Cada `formatVersion` tem um **arquivo de referência congelado** em `tests/fixtures/` (backup e configurações) e um teste que o importa na versão atual do código. Nunca editar fixture antiga; só adicionar.
  3. Arquivo de versão **mais nova** que a suportada é recusado com mensagem clara (nunca ignora partes em silêncio); mesmo formato de extensão mais nova → importação **parcial** com relatório.
  4. Restaurar **nunca apaga** o que existe; grupos/registros de mesmo id não duplicam.
- **Arquivo de configurações:** `format: "fenix-settings"`, `formatVersion: 1`, `extension`, `exportedAt`, `categories`, `modules{}`, `settings{ "modulo.opcao": valor }`. Chaves planas, independentes da ordem; **cada opção validada sozinha** (inválidas não impedem válidas).
  - `formatVersion` maior que o suportado → **bloqueado**; mesmo formato de extensão mais nova → **parcial** (só o conhecido, após relatório).
  - Opções desconhecidas: destacadas, **nunca aplicadas**, preservadas em `meta.unknownSettings` e reexportadas.
  - Chaves `__proto__`/`constructor`/`prototype` ou fora do padrão `modulo.opcao` rejeitadas. **Usar `Map` (não objeto) para tabelas de renomeação** — `RENAMED[k]` já bateu na cadeia de protótipos.
  - Opção ausente: por padrão **mantém o valor atual** (o usuário pode escolher "usar o padrão").
  - Dependências (`DEFAULT_RULES`): opções com `needsPermission` exigem a permissão correspondente. Impactos que pedem confirmação: `backup.keepCount` ou `trash.retentionDays` menores, `trash.enabled=false`, `sync.onNativeDelete=remove`, substituição de carrosséis.
  - Aplicação: relatório no servidor, tudo preparado em memória, `sanitizeSettings` no resultado, **um único `put`**. Falha mantém o estado anterior. Importar configurações **não toca** em favoritos, pastas ou tags.
  - Locais ao dispositivo (reconhecidos, nunca aplicados): `homepage.background`, `homepage.backgroundVersion`.
- **HTML Netscape:** preserva títulos, URLs, hierarquia, ordem e datas; metadados da extensão em bloco de comentários estruturado que navegadores ignoram; o importador reconstrói tags, descrições, anotações e ids. Esquema do HTML versionado **separado** do JSON.
- Importação: validar formato, resumo antes de executar, estratégias **Ignorar duplicatas / Mesclar / Atualizar / Importar tudo**, importar só pastas escolhidas. Arquivos importados são **dados não confiáveis** (nunca executar nada).

---

## 6. Comportamento por funcionalidade

### 6.1 Busca
Atalho `/` ou `Ctrl+K` foca o campo. **Sem indicador "/" visível** (foi removido por não ter função). Busca automática só com **3+ caracteres** (ou Enter). Debounce. Não diferencia maiúsculas; múltiplos termos (E).
Filtros combináveis: `tag:` `pasta:`/`folder:` `dominio:`/`domain:` `recente:`; ex.: `tag:programacao folder:documentacao dominio:github.com`. A sintaxe é documentada num modal de ajuda (botão `?`) e é extensível por registro de filtros.
Prefixos: `:h termos` (histórico do Chrome, autocompletar ↑ ↓ Enter, Ctrl/Shift+Enter abre em segundo plano; permissão opcional `history` pedida **em modal**, uma vez por sessão; lido na hora, nada guardado; ordenação configurável: recentes (padrão), relevância, mais visitadas, alfabética; pede 400 candidatas e ordena localmente; mesma página soma visitas e mantém a mais recente), `:g termos` (Google) e `:d termos` (DuckDuckGo) abrem nova aba **sem sugestões nem resultados locais** e sem dicas de filtro.
Mensagem de ajuda do `:g/:d` **abaixo** do campo, com espaço. Sugestões **não são cortadas** pela área de pesquisa. **Um único** botão "x" de limpar. Resultados permitem abrir, editar, mover, selecionar e excluir sem sair da página.

### 6.2 Homepage (nova aba)
Estrutura: campo de pesquisa centralizado (~40–60 % da altura da tela, sobe ao pesquisar) → faixa **Mais visitados** → carrosséis.
- **Mais visitados:** `topSites` (permissão opcional), até 16 (8 por linha; 9–16 em duas linhas), cartões **centralizados** (inclusive a segunda linha incompleta), ocultar um site (com Desfazer), mostrar todos de novo, interruptor nas configurações.
- Campo: texto levemente menor; opacidade (10–100 %) e desfoque (0–24 px) configuráveis com botão restaurar; **ícone de lupa nunca atrás do campo**; imagem de fundo (opacidade 5–100, só nas configurações, local ao dispositivo).
- **Carrosséis:** pasta de origem (alterar), ocultar/mostrar, reordenar (arrastar linhas), layouts (confortável/compacto/tile), itens visíveis (0–12, 0 = automático), ordenar (recentes, antigos, alfabética, **prioridade do domínio**), miniaturas opcionais (pastas também ganham a área de imagem, com ícone de preenchimento). Cabeçalho: nome, contagem, menu, "ver todos", "+ favorito". O menu do carrossel tem submenus (Ordenar, Aparência, Quantidade, Opções da pasta), rola quando maior que a janela e mantém as opções de layout no topo. Mesma pasta pode aparecer em mais de um carrossel sem duplicar dados.
- Cartões: favicon, título, domínio, tags, indicadores; ações abrir/editar/excluir/mover/tags/relacionados/selecionar. **Botões flutuantes com espaçamento interno**; **dicas (tooltips) nunca cortadas** pelo carrossel (renderizar em portal).
- Painel de detalhes lateral (ou modal): todos os campos, tags, pasta, miniatura (prévia, link editável, "interna" para capturas), relacionados.
- **Clicar em um favorito o abre na própria aba**; vários, "segundo plano" e popup abrem em novas abas. Menu de contexto do favorito: Abrir, Abrir em nova aba, Abrir em segundo plano, **Ver local do favorito** (abre a pasta no Gerenciar).
- Aviso de movimentação com Detalhes e Desfazer; soltar um favorito na própria pasta não o move.

### 6.3 Gerenciar
Árvore + lista; visão por tags. Modos **Lista / Miniaturas / Reorganizar** (o seletor fica no topo, ao lado de "+ Favorito", e vale para as subpastas). Miniaturas: pastas com favoritos mostram colagem de até 4 itens (miniaturas e/ou favicons) com ícone de pasta no canto inferior esquerdo sobre leve degradê; pastas só com subpastas mantêm o ícone. Ordenação de subpastas: original, mais recentes, mais antigas, alfabética, quantidade (salva). Contador de itens (favoritos e pastas). Menu de contexto de pasta: renomear, mover, copiar, excluir, comparar com outra pasta…, opções de miniatura.

### 6.4 Lixeira e backups
Lixeira com desfazer e restauração ("Restaurar em…"), inclusive de exclusões feitas no Chrome; retenção `trash.retentionDays` (1–365, padrão 30), pausar esvaziamento. Backup automático diário (`backup.keepCount` 1–365, padrão 30), **verificação de integridade** (leitura, conteúdo, contagens).

### 6.5 Miniaturas
- **Métodos:** og:image (e `twitter:image`, `image_src`, ícones da página maiores primeiro, ícones do manifesto, `/apple-touch-icon.png`, `/favicon.ico`) e **captura real** (janela temporária; `<all_urls>`; atraso `captureDelayMs` 500–8000).
- Imagens WebP pequenas, só no navegador, **reaproveitadas** entre favoritos/itens de mesma URL normalizada. Tamanho/qualidade configuráveis; `concurrency` 1–6 (captura sempre 1).
- **Vários perfis de requisição** (cors com cabeçalhos, simples, `mode:'no-cors'`) + detecção de desafio anti-robô (`isBotChallenge`: Cloudflare, AWS WAF) → tenta o próximo perfil. A leitura do `<head>` **não para por `</head>`/`<body` dentro de scripts**. **Guardar a resposta da última tentativa** para o botão "Ver resposta" (status, cabeçalhos, corpo formatado com destaque de sintaxe próprio; só em memória).
- **Ícone de reserva conta como FALHA** (`fallback`), com motivo; nunca substitui imagem boa; é refeito em "Faltam + falhas".
- YouTube: miniatura oficial do vídeo automática ("Usar miniatura do vídeo").
- Formulário de favorito: seção **Miniatura** unificada — Automática, Captura, Link da imagem, Nenhuma (e ao editar: Manter/Remover).
- Exclusão por favorito, pasta ou domínio; remover uma, várias ou todas. **Limite global de armazenamento** (dívida da ABM: implementar `thumbnails.maxMB` com descarte das mais antigas).
- **Grupos:** botão "Baixar miniaturas" na tela do grupo (vira "Cancelar miniaturas (feitas/total)"); modo automático = captura se `fromTab`, senão og:image, e **cai no outro método se falhar**; menu: só og:image, capturar a tela, refazer todas; por padrão só o que falta; **captura já feita não é trocada por og**. A captura "automática" reaproveita a janela auxiliar (recarrega a página; não fotografa a aba original). Pedido de `<all_urls>` **antes de qualquer `await`** no clique.
- Mensagens de falha **não cortadas** (várias linhas).

### 6.6 Grupos de sites
Tela "Grupos": criar/editar (nome + cor), duplicar, excluir; cartão com colagem de miniaturas (favicons quando não há imagem). **Adicionar sites:** abas abertas (permissão `tabs` por clique, em modal explicativo) ou favoritos; já presentes aparecem marcados e travados. **Restaurar:** abre tudo (ou só os escolhidos) em novas abas da janela atual. Abas abertas a partir de um grupo são **monitoradas** até fechar: menu de contexto "Atualizar link no grupo …" grava o endereço/título atuais (vale só para essas abas).

### 6.7 Popup (380 px, largura fixa mesmo com barra de rolagem)
Navegador de pastas e favoritos, busca rápida, botão "Gerenciar". **Adicionar a aba atual** com formulário pré-preenchido: título, pasta e tags sugeridas pelo domínio, descrição da página, texto selecionado como anotação. Miniatura baixada automaticamente (ou capturar a aba / não gerar). Quando existe favorito do mesmo domínio: **"Mesclar favorito"** — **substitui** o favorito escolhido pela página atual (título, URL e descrição passam a ser os da página; tags e anotações somam; **pasta mantida**; nada novo é criado); com várias opções, seletor ordenado pela semelhança da URL (com %). *O popup não oferece atualizar/mesclar na criação comum.* (Erro histórico: "mesclar" foi entendido como "acrescentar"; confirmar a interpretação antes de mexer.)
Atualizar favoritos existentes ao criar/editar: sugestões por domínio mostrando **título e URL completos**, botões embaixo; opções Criar novo / Atualizar existente / Manter ambos / Mesclar. **Nunca** substituir automaticamente só porque o domínio é o mesmo.

### 6.8 Sessões (REMOVIDO na 0.26.0; código na branch `sessoes-arquivado`)
Opcional (`sessions.enabled`, padrão desligado, exige `tabs`). Guarda só endereços e títulos (sem janelas anônimas); `sessions.keep` 1–50, `retentionDays` 1–90, domínios excluídos. Após fechamento inesperado a homepage oferece restaurar as abas que faltam; na área Verificações › Sessões salvas: escolher abas, pular as já abertas, carregar sob demanda (abas descarregadas).

### 6.9 Nova aba única
Opção `general.reuseNewTab` (padrão ligado). **Limitação do Chrome:** não é possível cancelar a criação da aba; só agir depois. **Sem a permissão `tabs` o service worker não enxerga a URL de nenhuma aba** (nem as da própria extensão). Solução sem permissão nova: a **página** avisa o worker quando abre na tela inicial (`claim`); o worker (que registrou `tabs.onCreated` com horário) pergunta (`ping`) às abas **mais antigas da mesma janela**; a primeira que responder "estou vazia" recebe o foco **antes** de a nova ser fechada. Só vale para aba criada há < 10 s e ativa (recarga/restauração de sessão não contam). Com a permissão `tabs` concedida, decidir já no `onCreated` (menos piscar).

### 6.10 Permissões (Configurações › Permissões)
Lista com status (Necessária / Autorizada / Não autorizada) e botões autorizar/revogar. Fixas: `bookmarks`, `storage`, `unlimitedStorage`, `favicon`, `alarms`, `activeTab`, `contextMenus`, `scripting`. Opcionais (**sempre por clique**, com modal explicando antes): `topSites`, `tabs`, `history`, host `<all_urls>`. `chrome.permissions.request` **na primeira linha do manipulador de clique, antes de qualquer `await`**. CSP declarada explicitamente (`script-src 'self'`). `minimum_chrome_version` 116. Testar o estado **concedido** (editar o manifest da cópia de teste) e o **negado** separadamente; o prompt nativo não aparece na automação.

### 6.11 Configurações
Menu lateral por **grupos recolhíveis** (Geral; Aparência e layout; Busca e organização; Conteúdo dos favoritos; Verificações; Dados e proteção). Comportamento (seção 7.5). Itens: Geral, Aparência, Interface, Carrosséis, Homepage, Pesquisa, Sincronização, Importação/exportação, Verificações (duplicatas, links, assets), Prioridades (domínio → comum/média/alta), Não interativos, Miniaturas, Sessões, Lixeira e backups, Armazenamento, Permissões, Dados e segurança, Avançado (logs), Novidades.
**Opções: ver a tabela do apêndice A.** Código de interface lê configurações de forma defensiva ou usa um construtor de configurações completo nos testes (já quebrou testes).

---

## 7. Interface e estilo

### 7.1 Princípios
Tema escuro por padrão (claro e "sistema"), minimalista, responsivo, **sem rolagem horizontal da página**. Textos fixos em pt-BR **mas em um catálogo de strings desde o início** (`core/i18n`) — dívida da ABM. Estados vazio, carregando e erro em toda tela. Menus e rótulos curtos e claros (ex.: "Ver local do favorito", "Alterar origem…", "Remover carrossel").

### 7.2 Tokens (copiar da ABM; ajustar só com motivo)
```css
:root{--font-sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
--font-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
--fs-xs:.75rem;--fs-sm:.8125rem;--fs-md:.9375rem;--fs-lg:1.125rem;--fs-xl:1.5rem;--fs-2xl:2rem;--lh:1.5;
--sp-1:4px;--sp-2:8px;--sp-3:12px;--sp-4:16px;--sp-5:24px;--sp-6:32px;--sp-7:48px;
--radius-sm:6px;--radius-md:10px;--radius-lg:14px;--radius-pill:999px;
--icon-sm:14px;--icon-md:18px;--icon-lg:24px;
--ease:cubic-bezier(.2,.7,.2,1);--t-fast:.12s var(--ease);--t-base:.18s var(--ease);
--control-h:36px;--content-max:1280px;--accent:#6ea8fe}
/* escuro */ --bg:#0e1013;--surface:#161a20;--surface-2:#1d222a;--surface-3:#262d38;
--border:#2a313c;--border-strong:#3a4352;--text:#e8ecf2;--text-muted:#a8b2c1;--text-faint:#8590a0;
--accent-contrast:#0b1220;--danger:#f28b82;--success:#7ee0a8;--warning:#f2c46d;--hover:rgb(255 255 255/.05)
/* claro */ --bg:#f5f6f8;--surface:#fff;--surface-2:#f0f2f5;--surface-3:#e5e8ed;--border:#dde1e7;
--border-strong:#c4cad3;--text:#171b21;--text-muted:#4a5463;--text-faint:#5f6a7a;--danger:#c5342a;--success:#17794a;--warning:#96640a
```
`--accent-soft`, `--danger-soft` via `color-mix`; **`--accent-text`** (texto em destaque: igual ao accent no escuro, escurecido no claro, por contraste); `--focus` = accent claro/escuro; `:focus-visible` com anel de 2 px; respeitar `prefers-reduced-motion`. Contraste mínimo AA em ambos os temas (`--text-faint` foi ajustado por isso).

### 7.3 Componentes (um de cada; nunca duplicar por tela)
`Button` (primary/ghost/danger, sm), `IconButton`, `Input`, `Textarea`, `SearchInput`, `Select`, `Segmented`, `Switch`, `Checkbox` (indeterminate), `Field`, `Modal`, `Menu` (com submenus), `Tooltip`, `Tag`/`Chip`, `Card`, `Panel`, `Badge`, `Toast` (com ação "Desfazer"/"Detalhes"), `Spinner`, `Skeleton`, `EmptyState`, `Favicon`, `FolderCollage`, `Progress`, `CodeBlock` (destaque próprio, sem biblioteca).
- **Modais:** `createPortal` em `document.body`, **`z-index` acima do cabeçalho** e margem mínima do topo; foco inicial, Esc, ciclo de Tab, devolução do foco. (Modal de dicas ficou sob o cabeçalho na ABM.)
- **Menus:** submenus abrem **ao lado** (direita, esquerda, abaixo ou acima, conforme couber) sem cobrir o conteúdo; menu principal continua aberto; largura generosa (pouca quebra de texto); rolam quando maiores que a janela.
- **Tooltips:** portal, nunca cortados por `overflow`.
- Pedido de permissão em **modal**, uma vez por sessão (nunca embutido num dropdown).

### 7.4 Regras de CSS (cada uma veio de um bug)
1. **Prefixo por componente também nos modificadores** (`fc-tile--fav`, não `.fav`). `.fc-tile.fav` herdou `.fav` global e jogou o favicon no canto.
2. Mexer em classe de componente compartilhado **exige** capturar as telas principais (a lupa da busca sumiu por causa do desfoque).
3. Empilhamento: definir camadas (`--z-topbar:30`, `--z-menu`, `--z-modal`, `--z-toast`) em vez de números soltos.
4. Elementos flutuantes dentro de cartões têm padding interno; nada de conteúdo cortado por `overflow:hidden` do carrossel.
5. Largura do popup não muda com a barra de rolagem (`scrollbar-gutter: stable`).
6. Sobras visuais ao cancelar arraste (borda pontilhada) limpas em `dragend`/`drop`/Esc.
7. Listas de erro em `<details>` com fundo mais escuro, espaçamento e separadores.
8. Títulos/URLs longos: `truncate`; no verificador, 32 caracteres + `...` com texto completo na dica.

### 7.5 Menu lateral recolhível (Configurações **e** Verificações — um componente só: `SideNav`)
- Altura **limitada à borda inferior da janela** com **scroll interno** (`maxHeight = innerHeight − nav.top − 16`, recalculado em scroll/resize só quando `position: sticky`); `overscroll-behavior: contain`.
- Começa com **só o grupo da página atual** aberto. **Escolher uma opção recolhe os outros grupos** e leva a página ao topo (`scrollTo({top:0})`, também ao reclicar a mesma opção).
- **Qualquer grupo abre/fecha à mão, em qualquer quantidade**, inclusive o da opção ativa.
- Grupo **ativo e recolhido** fica sempre destacado (`has-active`: fundo `--accent-soft`, texto em negrito, barra interna de 3 px na cor de destaque).
- Não persistir a escolha dos grupos (a v1.19.1 removeu a persistência).

### 7.6 Drag and drop (padrão único para tudo)
Um `dnd` central: indicadores `drop-before` / `drop-after` / `drop-into`, fantasma com contador, cursor "mover/copiar", **alternativa por menu e teclado**, limpeza ao cancelar, soltar na origem = nada. Reaproveitado em Gerenciar, Homepage (reordenar carrosséis), Reorganizar e Grupos.

---

## 8. Problemas conhecidos (não repetir)

| # | Problema | Evitar |
|---|---|---|
| 1 | Várias rodadas de ajuste de espaçamento | Chromium real + captura olhada + `boundingBox` em toda mudança visual |
| 2 | Ícone de busca sumiu | Revisar quem usa a classe antes de mexer; capturar telas principais |
| 3 | Modal atrás do cabeçalho | Portal + camadas de z-index desde o início |
| 4 | Colisão de classes CSS (`.fav`) | Prefixar modificadores |
| 5 | Crawler barrado por anti-robô | Vários perfis de requisição, `isBotChallenge`, "Ver resposta" |
| 6 | Verificador dizia "inacessível" para sites no ar | Escalonar HEAD→GET→retry→no-cors→https; estado "bloqueou" separado |
| 7 | Favicon contava como sucesso | Reserva = falha explícita |
| 8 | Função sem função na UI (indicador "/") | Só o que foi pedido |
| 9 | "Mesclar" entendido errado | Declarar a interpretação antes |
| 10 | Testes quebraram com opção nova | Leitura defensiva / construtor completo de settings |
| 11 | Pedido de permissão sobre as sugestões | Modal, uma vez por sessão |
| 12 | Funcionalidade de rede não testável | Dizer; dar diagnóstico ao usuário; pedir resultado |
| 13 | Prompt nativo de permissão não exercitado | Testar concedido/negado separados; checklist manual |
| 14 | Política de criação do banco vazou entre testes | `deleteDatabase()` zera a política |
| 15 | `RENAMED[k]` bateu no protótipo (`__proto__`) | `Map` e chaves seguras |
| 16 | "Apagar dados" falhava (transação terminava antes de limpar settings) | Todas as escritas da operação na **mesma** transação |
| 17 | `navigator.storage.persist()` indefinido no worker | Pedir de uma página |
| 18 | Falso positivo ao comparar carrosséis (registros sem `sort`/`thumbs`) | Normalizar antes de comparar |
| 19 | `tab.url` invisível sem `tabs` (nova aba única) | Página avisa/responde; worker não depende de URL |
| 20 | `chrome.permissions.request` após `await` falha | Primeira linha do clique |
| 21 | Fonte perdido na troca de container | Entregar o fonte a cada versão |
| 22 | Teste e2e como scripts avulsos | Suíte `e2e/` versionada com capturas de referência |
| 23 | Índice de busca reconstruído inteiro | Incremental |
| 24 | Redirecionamento para rede local no crawler/verificador | `redirect:'manual'` e validar cada salto |
| 25 | Tela de guarda de dados com título centralizado | Alinhar à esquerda como o resto |

---

## 9. Qualidade e entrega

### 9.1 Testes
- **Unitários:** normalização de URL, domínio, duplicatas, tags, relacionados, regras de movimentação/cópia, validação, conversão HTML/JSON, registro de opções (**um teste falha se uma opção do `Settings` não estiver no registro**), classificador de assets, escalonamento do verificador de links, plano de miniaturas, `claimEmptyTab`.
- **Integração** (fake-chrome + fake-indexeddb): sincronização nos dois sentidos, criação/exclusão/movimentação/atualização, importação/exportação (inclusive as fixtures congeladas de cada versão do formato), reinício do worker, os **18 cenários de segurança de dados**.
- **Interface (Chromium real, `e2e/`):** pesquisa, filtros, drag and drop (inclusive Reorganizar), seleção múltipla, carrosséis, modais, menu lateral, responsividade, estados vazios, erros; capturas de referência e medidas.
- Auditoria automática: só `db.ts` toca `indexedDB`; nada chama `deleteDatabase` fora dele; sem `innerHTML`/`dangerouslySetInnerHTML`/`eval`.

### 9.2 Receita do Chromium
1. `npm run build` e **copiar `dist/` para pasta temporária** (a cópia pode ter o manifest alterado).
2. `chromium.launchPersistentContext(perfilTmp, { headless:false, args:['--headless=new','--disable-extensions-except=<pasta>','--load-extension=<pasta>'] })`.
3. ID da extensão: `context.serviceWorkers()` / `waitForEvent('serviceworker')`.
4. Abrir `chrome-extension://<id>/app.html`; **semear dados por mensagem** (`chrome.runtime.sendMessage({__fenix:'call',…})`).
5. Popup: abrir `popup.html` numa aba 380×560; simular a aba atual gravando a intenção em `chrome.storage.session`.
6. Permissões opcionais concedidas: adicionar ao `permissions` do manifest da cópia.
7. Medir e olhar a captura; `page.on('pageerror')` impresso no fim (`errors []`).
8. Verificar também o estado **desligado** de cada opção.
9. Mudança de hash na mesma URL: `page.reload()`.
Rodar o servidor de teste local com `setsid nohup` (o processo morre entre chamadas se não for destacado).
`NODE_PATH=$(npm root -g) node script.js`.

### 9.3 Versionamento
Fenix começa em **0.1.0**; chega a **1.0.0** quando houver paridade da seção 1.1 + itens 1.2. Versão em `src/core/constants.ts`, `package.json` e `public/manifest.json` (um teste confere as três e o changelog). Changelog em pt-BR (`added/improved/fixed`) visível em Configurações › Novidades. `npm run package` gera `fenix-extension.zip` (build) **e** `fenix-source.zip` (fonte).

### 9.4 Desempenho
Funcionar com dezenas de milhares de favoritos: consultas indexadas, virtualização, paginação/progressivo, debounce, atualização incremental, cache de derivados; **dividir o pacote por rota** (nova aba é a tela mais vista; tempo de abertura importa). Não carregar tudo na interface.

### 9.5 Segurança geral
Permissões mínimas e opcionais; sem conta/servidor/telemetria; `credentials:'omit'` e sem Referer nos crawlers; sem `innerHTML`/`eval`; conteúdo de terceiros vira nó React; `javascript:`/`data:` recusados; URLs de imagem/miniatura só `http(s)`; hosts privados bloqueados por padrão; operações destrutivas com confirmação que diz **exatamente** o que será removido; logs técnicos sem dados sensíveis.

---

## 10. Roteiro de desenvolvimento do Fenix

| Fase | Entrega | Versão |
|---|---|---|
| **F0** | Projeto, manifest, tokens/temas, componentes base, banco + guarda de dados + marcador, RPC, changeBus, adaptador de favoritos, leitura inicial, casca da interface (menu, roteador, tela de guarda), testes e Chromium | 0.1.0 |
| F1 | Sincronização completa (eventos, guard, journal, reconciliação), CRUD de favoritos/pastas/tags, lixeira, desfazer | 0.2.0 |
| F2 | Gerenciar (lista/miniaturas), seleção múltipla, drag and drop central, **Reorganizar** | 0.3.0 |
| F3 | Busca (filtros, recentes, `:h`, `:g/:d`), relacionados, painel de detalhes | 0.4.0 |
| F4 | Homepage: Mais visitados, carrosséis, fundo | 0.5.0 |
| F5 | Importar/exportar (HTML, JSON, configurações) com fixtures congeladas por versão, e backups automáticos | 0.6.0 |
| F6 | **Verificações**: duplicatas + entre pastas, links, classificador, opção de ignorar assets, sessões | 0.7.0 |
| F7 | Miniaturas (og, captura, lote), grupos de sites | 0.8.0 |
| F8 | Popup, menu de contexto, atalhos, nova aba única | 0.9.0 |
| F9 | Configurações completas, permissões, novidades, desempenho, suíte e2e, README/privacidade (sem i18n) | 0.10.0 |
| F10 | Status de links, Classificador/Recursos, tags do sistema, janela única de miniaturas, ajustes gerais | 0.11.0 |
| — | Versão 1.0.0: só quando o Lucas declarar as funções completas | 1.0.0 |

Cada fase: objetivo → arquivos → implementação completa → como os módulos se comunicam → testes → compatibilidade com as fases anteriores → limitações e decisões. **Não avançar com erro crítico ou teste essencial pendente.**

---

## Apêndice A — Opções (chaves planas `modulo.opcao`)

Herdadas da ABM (tipo, padrão, permitido). As novas estão marcadas ★.

| Chave | Tipo | Padrão | Permitido |
|---|---|---|---|
| `general.confirmSingleDelete` | bool | true | |
| `general.openInBackground` | bool | false | |
| ★`general.reuseNewTab` | bool | true | |
| `appearance.theme` | enum | dark | dark, light, system |
| `appearance.accent` | string | #6ea8fe | #rrggbb |
| `appearance.density` | enum | comfortable | comfortable, compact |
| `ui.showFavicons` / `showTagsOnCards` / `showDomainOnCards` / `detailsPanel` | bool | true | (★ agora com efeito; `folderThumbs` removida na 0.10.0) |
| `ui.folderSort` | enum | default | default, recent, oldest, alpha, count (só a árvore do Gerenciar) |
| ★`manager.viewMode` | enum | list | list, thumbs, reorganize |
| ★`manager.reorganize` | object | {} | painéis/abas abertos (local ao dispositivo) |
| `carousels.items` | lista | [] | {folderPath, hidden, layout, itemsVisible, thumbs, sort} |
| `carousels.defaultLayout` | enum | comfortable | comfortable, compact, tile |
| `carousels.defaultVisible` | int | 0 | 0–12 |
| `search.saveRecent` / `search.history` | bool | true | |
| `search.maxResults` | int | 200 | 20–1000 |
| `search.historySort` | enum | recent | recent, relevance, visits, alpha |
| `sync.onNativeDelete` | enum | remove | remove, keep |
| `sync.reconcileMinutes` | int | 30 | 5–1440 |
| `duplicates.ignoreProtocol/Www/Hash/TrackingParams` | bool | true | |
| `importExport.defaultStrategy` | enum | skip | all, skip, update, merge |
| `homepage.topSites` | bool | true | |
| `homepage.hiddenTopSites` | string[] | [] | até 200 URLs http(s) |
| `homepage.backgroundOpacity` | int | 35 | 5–100 |
| `homepage.searchOpacity` | int | 100 | 10–100 |
| `homepage.searchBlur` | int | 0 | 0–24 |
| `homepage.background` / `backgroundVersion` | — | — | locais ao dispositivo |
| `priorities.domains` | objeto | {} | domínio → medium, high |
| `related.criteria` | string[] | ["domain"] | domain, sharedTags |
| `trash.enabled` / `autoPurge` | bool | true | |
| `trash.retentionDays` | int | 30 | 1–365 |
| `backup.enabled` | bool | true | |
| `backup.keepCount` | int | 30 | 1–365 |
| `thumbnails.size` | enum | medium | small, medium, large |
| `thumbnails.quality` | enum | normal | low, normal, high |
| `thumbnails.concurrency` | int | 3 | 1–6 |
| `thumbnails.captureDelayMs` | int | 1500 | 500–8000 |
| `thumbnails.excludedDomains` | string[] | [] | até 300 |
| `thumbnails.allowPrivateHosts` | bool | false | |
| ★`thumbnails.maxMB` | int | 300 | 50–5000 |
| ★`automation.skipAssets` | bool | true | padrão global para assets; a exclusão individual é a propriedade `excluded` de cada favorito/pasta |
| ★`links.allowPrivateHosts` | bool | false | |
| `sessions.enabled` | bool | false | exige permissão `tabs` |
| `sessions.keep` / `retentionDays` | int | 10 / 7 | 1–50 / 1–90 |
| `sessions.excludedDomains` | string[] | [] | até 300 |

## Apêndice B — Interpretações (confirmadas pelo Lucas em 01/12/2026)
1. Reorganizar = dois navegadores de arquivos lado a lado (dois painéis, cada um com faixa de abas de localização); arrastar move, Ctrl copia; foco em navegação rápida e visão ampla.
2. Sessões fica em "Verificações".
3. "Ignorar assets" virou a propriedade `excluded` por favorito/pasta (edição individual e em lote nas Verificações) + `automation.skipAssets` global para assets.
4. Nova aba única: não é possível impedir a criação da aba; o Fenix foca na aba vazia e remove a nova.
5. (Resolvido) Backups da ABM não são importados; o Fenix só garante compatibilidade entre as próprias versões.

## Decisões tomadas na F1 (0.2.0)
- Sincronização: cada lote de eventos nativos dispara uma reconciliação com debounce (`planReconcile` puro); `position` é o índice nativo (compartilhado por pastas e favoritos), por isso pode ter lacunas.
- Lixeira: entradas `keep` (exclusão no Chrome com `sync.onNativeDelete = keep`) nunca são apagadas pela limpeza automática; restaurar preserva UUIDs/metadados.
- Banco v2 (store `trash`); a migração é idempotente e também recria índices ausentes de bancos antigos.
- Código-fonte e releases: repositório GitHub `lucasfernandodev/fenix`; a Action `.github/workflows/release.yml` roda tsc + testes e, ao subir uma versão nova no `package.json`, publica uma Release com `fenix-extension.zip` e `fenix-source.zip`.

## Decisões tomadas na F3 (0.4.0)
- Busca é uma página própria (`/search`), com atalho `/` ou Ctrl+K; a Homepage (F4) reutilizará o mesmo campo e motor.
- Motor: `modules/search/query.ts` (parser puro, registro de filtros extensível) + `SearchService` (índice em memória reconstruído sob demanda após mudanças; relacionados; recentes em `meta`).
- `bookmarks.find({query})` usa o mesmo motor, então os painéis do Gerenciar entendem a sintaxe.
- `:h` passa por `integrations/chrome-history` (permissão opcional `history`, nada é guardado); `:g`/`:d` só abrem uma aba.

## Decisões tomadas na F4 (0.5.0)
- A busca vive na Homepage (campo central, `SearchView hero`); a página Busca e `/`/Ctrl+K permanecem.
- Carrossel referencia a pasta por caminho de nomes unidos por `' / '` (`core/paths.ts`); renomear/mover a pasta quebra o vínculo e a UI oferece escolher outra.
- Fundo da Homepage fica em `meta` como data URL (≤1920px JPEG), local ao dispositivo, nunca em backup/exportação.
- Miniaturas de imagem nos cartões ficam para a F7.

## Decisões tomadas na F5 (0.6.0)
- Duplicata = mesma URL normalizada **na mesma pasta**; restaurar/importar nunca apaga.
- Pastas de topo do arquivo mapeiam para as raízes do Chrome por id (`root`), `PERSONAL_TOOLBAR_FOLDER` ou nome (en/pt); sem correspondência vão para "Outros favoritos" (ou para a pasta de destino escolhida). Pastas com o mesmo nome são mescladas.
- Importação cria tudo no Chrome sob `engine.exclusive`, faz **uma** reconciliação e grava metadados (tags, descrição, anotações, excluded, datas) numa única transação.
- Backups ficam na store `backups` (DB v3, migração aditiva); automático no máximo 1/dia via rotina periódica; poda só automáticos e "antes de importar"; soma de verificação FNV-1a.
- Tags do HTML vão por nome; backup referencia por id e importa por nome. Tag de sistema (assets) não é exportada.
- RPC de backups é plano (`io.listBackups` etc.): o RPC só aceita `ns.fn`.
- Fixtures congeladas em `tests/fixtures/` (backup-v2, settings-v1, bookmarks-html-v1): nunca editar, só adicionar.

## Decisões da 0.6.1
- Importar = **pasta nova "Importados em AAAA-MM-DD HH:mm"** (padrão); mesclar é opcional, faz backup antes. Estruturas do arquivo ficam dentro da pasta, como no Chrome.
- Ordem: cada item importado tem `order` (posição entre irmãos); o aplicador percorre pastas e favoritos juntos nessa ordem e cria no Chrome em sequência.
- Desfazer: registro `lastImport` em `meta` (ids criados, valores anteriores dos alterados, assinatura de todo o estado de favoritos/pastas). Qualquer divergência de assinatura descarta registro + backup "antes de importar". Desfazer usa a Lixeira (reversível).
- Fixtures e e2e: `e2e/f3.cjs` agora testa a busca pela Homepage.

## Decisões da F6 (0.7.0)
- Motor puro em `modules/checks/{duplicates,assets,links}.ts`; `ChecksService` orquestra; RPC plano `checks.*`; UI em `pages/checks/*` com `SideNav` e rotas `/checks/<id>`.
- Duplicatas: critérios identical/normalized/domain/similar (Dice sobre bigramas do caminho, mesmo domínio, limite padrão 80%). "Mesclar metadados" junta tags, descrição, anotações e a data mais antiga; descrições/anotações diferentes viram anotação. Exclusões pela lixeira (`bookmarks.delete`).
- Comparar: equivalentes (normalizada), idênticos, mesma página (host+caminho). Copiar/mover reutiliza `items.*`.
- Links: `checkLink` com `fetch` injetável (HEAD → GET → GET-retry em 5xx/erro → no-cors → https). 403/401/429/451 e desafios por cabeçalho (cf-mitigated, x-amzn-waf-action, DataDome…) = "bloqueou", nunca "quebrado". Só a URL FINAL é validada contra hosts privados (`links.allowPrivateHosts`); os saltos não são visíveis no navegador (`redirect:'manual'` devolve resposta opaca).
- Sem `<all_urls>` o navegador esconde as respostas (CORS) e tudo pareceria "ok" via no-cors: por isso a UI pede a permissão no clique e o serviço RECUSA iniciar sem ela.
- Job no service worker (concorrência 4, tempo 12 s); a página consulta `checks.linkStatus`; resultados persistidos em `meta.linkResults` a cada 20 e ao fim. Não retoma sozinho se o worker morrer.
- `isExcluded` é a regra única (favorito, pasta herdada, asset com `automation.skipAssets`); "Pular excluídos" é por execução. Teste obrigatório: nenhuma requisição para excluídos/assets/hosts privados.
- Asset = tag de sistema `assets` (criada sob demanda, só alterada pelo Classificador); "Não é asset" grava `metadata.notAsset`.
- Constantes (sem opção nova): concorrência, tempo limite, limite de 800 favoritos/domínio no critério "semelhante".
- Sessões salvas → F8.

## Decisões da F7 (0.8.0)
- Stores novos (DB_VERSION 4): `thumbRefs` (leve, sem blob), `thumbBlobs` (ArrayBuffer WebP) e `groups`. Chave da miniatura = URL normalizada fixa (`DEFAULT_NORMALIZE`), compartilhada por favoritos e itens de grupo. A UI recebe data URLs em lotes (`thumbs.images`), nunca toca o banco.
- `ThumbService`: perfis de requisição A (cabeçalhos de navegador) e B (simples); `isBotChallenge` → próximo perfil; `no-cors` não serve (resposta opaca não é legível). 404/410 em todos os perfis: a página não existe, então o modo automático NÃO tira foto dela.
- Automático = og; se não der `ok` e a página existe, cai na captura (e vice-versa não). Ícone de reserva = `fallback` (conta como falha, refeito em “falhas”). Imagem `ok` nunca é trocada por `fallback`/`failed`; captura `ok` não é trocada por og em lote.
- Captura sempre 1 por vez (trava), janela temporária 1024×768, `captureDelayMs` configurável. `maxMB` poda as mais antigas até 90% do limite.
- Permissão `<all_urls>` pedida no clique; o serviço recusa iniciar sem ela. Rede local só com `thumbnails.allowPrivateHosts`; excluídos (`isExcluded`) pulados no lote por pasta; domínios em `excludedDomains` pulados sempre.
- Grupos: store próprio, itens por URL (sem depender de favoritos), dedupe pela URL normalizada; sem lixeira (confirmação ao excluir). Fora de backup/exportação nesta versão. Monitoramento de abas e “Atualizar link no grupo” → F8.


## Decisões da F8 (0.9.0)
- Popup 380 px fixo (`scrollbar-gutter: stable`). Padrão ao salvar = **criar novo**; favoritos do mesmo site aparecem (título e URL completos, % de semelhança, pasta) cada um com **“Mesclar neste”**. Nunca substitui sozinho. Mesclar: o escolhido passa a ser a página (título, URL, descrição), tags e anotações somam, pasta mantida, nada novo criado. “Atualizar existente/Manter ambos” = Mesclar / Salvar como novo.
- Teste do popup: `chrome.storage.session['fenix:test-tab']` simula a aba atual (o popup abre numa aba comum).
- Atalhos: Alt+Shift+A (popup), +B (painel), +M (Gerenciar). Menu de contexto: “Adicionar a um grupo do Fenix” e “Atualizar link no grupo” (só em aba aberta por um grupo; o mapa fica em `chrome.storage.session`).
- Sessões (padrão desligado; exige `tabs`, pedida no clique): só URL+título, sem anônimas; retrato com atraso de 3 s; a cada abertura do navegador o último retrato vira sessão salva (não dá para detectar “fechamento inesperado” de verdade). Homepage oferece restaurar as que faltam; Verificações › Sessões salvas escolhe abas, pula abertas, carrega sob demanda (aba descartada).
- Nova aba única (`general.reuseNewTab`, padrão ligado): o Chrome não cancela a criação; com `tabs` decide em `onCreated`; sem ela a página avisa (claim) e o worker pergunta (ping) às abas mais antigas; a primeira “vazia” ganha foco ANTES de a nova fechar; só para aba com <10 s e ativa.


## Decisões da F9 (0.10.0)
- Sem i18n (decisão do Lucas). A versão **1.0.0 só sai quando ele declarar as funções completas**; as fases seguintes continuam em 0.x.
- Auditoria das opções: as de `ui.*`, `appearance.density`, `duplicates.*`, `automation.skipAssets` e `links.allowPrivateHosts` estavam no registro sem efeito ou sem tela. Agora todas têm efeito e tela (Aparência › Listas e cartões, Gerenciar, Verificações). `ui.folderThumbs` foi **removida** (nunca teve efeito; chave antiga em importação é ignorada).
- `ui.folderSort` só reordena a árvore lateral (`sortTree`, função pura); a ordem real no Chrome e o arraste não mudam.
- `ui.detailsPanel` = botão “Detalhes e relacionados” na linha do favorito no Gerenciar. `ui.showTagsOnCards` vale para a lista do Gerenciar e carrosséis confortáveis; `showDomainOnCards` não esconde o subtítulo que a busca da Homepage usa (pasta).
- Densidade compacta = atributo `data-density` no `<html>` (aplicado junto com tema e cor) + regras em `components.css`.
- Permissões: tela única que chama `chrome.permissions` (contains/request/remove) via `ui-core/browser.ts`; o pedido sai direto do clique. Atualiza sozinha se a permissão for alterada em `chrome://extensions`.
- Desempenho (20 mil favoritos, `tests/perf.test.ts`, orçamentos folgados): 1ª chamada com reconciliação ≈0,5 s; árvore ≈0,1 s; índice de busca ≈0,2 s (reconstruído a cada mudança; consulta ≈20 ms); duplicatas ≈0,1 s. Em Chromium real, 3000 itens numa pasta renderizam em ≈0,5 s e rolam sem travar, então **não há virtualização**.
- Suíte e2e: `e2e/run-all.cjs` (`npm run e2e`) roda `f1`…`f9`; falha por saída ≠ 0, exceção ou `pageerror`. `e2e/lib.cjs` tem `expandAll` (a árvore começa recolhida desde a 0.3.1; era o que quebrava `f1` e `f2`). Só o `f9` tem asserções de valores; os demais continuam sendo roteiros com saída para conferir.
- README e `docs/PRIVACIDADE.md` descrevem apenas o que o código faz (sem servidor, sem telemetria; rede só por ação do usuário).

## Decisões da F10 (0.11.0)
- **`status` do favorito** (`working|broken|redirect|not verify`): gravado só pela verificação de links (sem mexer em `updatedAt`); o repositório garante o valor em toda gravação e uma migração única completa os antigos. `redirect` vence `broken` quando houve redirecionamento. **Bloqueado** (anti-robô) vira `not verify`, porque não prova nada; “Pular links bloqueados” usa o último resultado detalhado (`state: blocked`) da verificação, não o `status`.
- **Recursos**: `detectResource` combina extensão, Content-Type e Content-Disposition. Se o servidor diz HTML e não manda como download, nunca é recurso. Sem resposta legível, vale a extensão. Ambíguos (`text/plain`, `octet-stream` sem disposição) continuam documentos. O classificador só lê cabeçalhos (HEAD, com GET cancelado se o HEAD for recusado).
- **Tag `resources`**: tag de sistema criada sempre (`TagService.ensureSystem`), migrada da antiga `assets`. Tirar a tag à mão (Recursos, Tags ou edição) grava `metadata.notResource` e o classificador respeita; pôr de volta desfaz.
- **Miniaturas**: uma só janela (`ThumbsModal`) para todos os pontos de entrada. `thumbs.plan` alimenta a prévia (ignorados, subpastas); `thumbs.start` aceita `skipBrokenRedirect` e `subfolders`. Miniatura existente só é trocada por uma nova boa. Sem “Atualizar”, a janela usa `redo: 'failed'` (tudo sem miniatura boa).
- **Captura**: procura aba aberta com o mesmo endereço (ignora `#` e barra final); se achar, ativa, fotografa e devolve o foco; senão abre aba nova e fecha.
- **Opções novas**: `classifier.skipBroken/skipBlocked/skipRedirected` (padrão true/true/false) e `search.recentListVisible` (true). `automation.skipAssets` manteve a chave (rótulo agora “recursos”).

## Publicação (0.11.1)
- `.github/workflows/release.yml`: job `check` (tsc + vitest, resumo em `checks.md`, versão e existência da tag como outputs) → job `release` (notas, pacote, release). Sem e2e no CI.
- `scripts/release-notes.mjs` lê o changelog existente (transpila `src/core/changelog.ts`), extrai só a versão publicada e usa a **data da publicação** (fuso de São Paulo) recebida do workflow; falha se não houver entrada. `scripts/checks-summary.mjs` resume o JSON do vitest.
- Único asset: `fenix-extension.zip`. `tests/release-notes.test.ts` garante versões iguais em package/manifesto/constants e entrada no topo do changelog.

## Decisões da 0.12.0 (miniaturas do Gerenciar)
- **Interpretação**: “emoji” = o glifo do espaço reservado (ícone do site; ícone da pasta). Não há emojis nos dados do Fenix.
- **Tamanho único**: `.tb` com `aspect-ratio: 16/10`; imagem `object-fit: cover`. Mesmo componente (`ThumbBox`) para favoritos, colagem e ícone de pasta.
- **Cor do espaço reservado**: `src/ui-core/palette.ts` (funções puras): histograma de matiz em 24 faixas pesado por saturação × opacidade × distância de preto/branco; ícone cinza/transparente → matiz por hash do domínio. Gradiente de 2 cores vizinhas (+28°), escuro/claro conforme o tema.
- **Cards por linha**: `manager.cardsPerRow` (0 = automático, 1–8). Colunas efetivas = min(N, cabe com cards ≥ 96 px), via ResizeObserver; sem media query.
- **Colagem**: `thumbs.folderPreviews(ids)` (até 80 pastas por chamada): 4 favoritos DIRETOS da pasta, com miniatura primeiro. Sem favoritos diretos → ícone da pasta. Opção `manager.folderPreviews` (padrão ligado).

## Decisões da 0.13.0
- **Menu de contexto** (`src/background/page-menu.ts`): ids `fenix-pg-*`. O menu dos grupos usa `removeAll`, então os dois são refeitos juntos (com espera de 250 ms) quando a aba ativa, a janela em foco, os grupos ou os favoritos mudam. Itens de domínio só existem com a aba ativa em http(s); lista limitada a 20 (mais recentes primeiro).
- **Adicionar pelo menu**: `chrome.action.openPopup()`; se falhar, janelinha `popup.html?tab=<id>` (o popup lê a aba indicada).
- **Popup**: sem URL; captura da aba por padrão; página já salva abre com os dados do salvo e “texto alternativo” (somente leitura) para título, descrição e anotações; salvar ATUALIZA (`bookmarks.update` + `bookmarks.move` se mudou a pasta, preservando tags de sistema). Se já há miniatura boa, o padrão vira “Nenhuma”. `popup.merge` continua na API, sem tela.
- **Pular duplicados**: a miniatura já é guardada pela URL normalizada (`thumbKey`); a opção (padrão ligada) decide se repetidos viram um único download ou se cada um é processado.
- **Colagem de pastas só com subpastas**: 1 nível; cada subpasta contribui com o melhor favorito direto (com miniatura primeiro).
- **Persistência**: o Chrome decide `navigator.storage.persist()` sozinho e não mostra pergunta; o sinal que importa para extensões é `unlimitedStorage`, já declarado. A tela mostra o estado real e explica o resultado.


## Decisões da 0.13.1 (estrutura do código)
- **Nova opção**: só `src/modules/settings/registry.ts`. O tipo `Settings` é derivado das definições (`bool/en/int/list/opt<T>()`); `tests/settings-types.test.ts` confere o tipo contra `DEFAULT_SETTINGS`.
- **Nova função de API**: um arquivo em `src/background/api/<namespace>.ts` (`export const xApi = (h: ApiHost) => ({...})`) + uma linha em `api/index.ts`. `ApiHost` (api/host.ts) é a interface do que a API usa do `Runtime`.
- **Gerenciar**: `Pane.tsx` orquestra; `useSelection.ts` (seleção/cursor/foco), `useThumbGrid.ts` (colunas, miniaturas, colagens), `EntryViews.tsx` (`ThumbCard`, `RowItem`).
- **e2e** (`e2e/`): só o essencial, em Chromium real e em paralelo. `lib/harness.cjs` (cópia da extensão e perfil por execução, `must`, `rpc`, `native`, medidas) e `lib/fixtures.cjs` (servidor local com og:image/PNGs). Regra: se dá para testar sem navegador (lógica, componente em jsdom), vai para `tests/`; e2e só para APIs do Chrome, layout medido, arrastar-e-soltar e rede/captura reais.
- **Versão nova**: `npm run release:prepare <versão> [título]` e depois preencher os TODO.

## Decisões da 0.14.0
- **Botão de processos** (`src/components/ProcessDock.tsx`, dentro do `ThumbsHost`): consulta `thumbs.jobStatus` e `checks.linkStatus` (1,5 s parado / 0,8 s ativo). Esconde miniaturas enquanto a janela está aberta (`useThumbsModalOpen`) e links enquanto a rota é `/checks/links…`. “Abrir janela” reabre com o último alvo iniciado (`lastThumbRun`); a janela já abre direto no progresso. Opção `ui.processDock` (padrão ligado).
- **Duplicadas**: `PathCrumbs` (shared.tsx) quebra o caminho por “ / ”. “Manter este” (`checks.keepOne`) saiu da tela, mas continua na API e nos testes. Na 0.14.1 o “Deletar favorito” por item também saiu: a linha é um `<label>` (clicável) e a exclusão é só pela barra; cópias ordenadas por `newestFirst` no serviço.

## Decisões da 0.15.0

- **Recarregar**: `core/extension-state.ts` (`reloadState`) compara versão do bundle, do manifest carregado e do service worker; também usa `onUpdateAvailable` e o evento de `UNKNOWN_METHOD`. Após `chrome.runtime.reload()` a página do app é reaberta (`fenix:reopen`).
- **Processos**: `modules/processes/registry.ts` declara `background` por processo (miniaturas e links sim; classificador não). `processes.background` (liga/desliga), `processes.log`, `processes.dockPosition` (vale para o botão de processos e o aviso de recarregar); `ui.processDock` continua como “mostrar o botão”. Sem segundo plano, a página mantém a porta `fenix-leave-guard`; ao cair a última porta o service worker encerra o processo e registra (`processLog`, máx. 50).
- **Abrir favoritos**: fora do popup, clique = nova aba; no popup, clique = aba atual. Janela anônima depende de a extensão estar permitida no modo anônimo.
- **Capturas**: `thumbnails.captureWait` (`load`|`timeout`); o aviso “site ignorado” usa `settingsBlock`, o mesmo do plano e do início.

## Decisões da 0.16.0

- `menus.page` (padrão ligado): `PageMenu.build` consulta `enabled()`; o service worker refaz os menus ao mudar `settings`.
- `FolderPicker` (`src/popup/FolderPicker.tsx`): navegação por níveis; só seleciona pelo botão. `findNode`/`pathTo` moram lá e o Navegar do popup os reutiliza.
- A trava de “Permitir processos em segundo plano” é só de interface (`useProcesses` + `processDef().background`).

## Decisões da 0.16.2

- `FolderPicker`: marcação (`mark`) separada do valor confirmado (`value`). Clique alterna a marcação; duplo clique abre a pasta e restaura a marcação de antes do primeiro clique (`before`, janela de 600 ms). O painel só fecha em “Selecionar …” ou “Cancelar”.

## Decisões da 0.16.3

- `FolderPicker`: classificação de intenção do clique (`onRowClick`): pasta sem subpastas ou `detail===0` (teclado) marca na hora; com subpastas, `detail===1` agenda a marcação em `CLICK_INTENT_MS` (300 ms) e `detail>=2` cancela o agendamento e abre. Nada vem marcado ao abrir. Sem a heurística de “marcação anterior” da 0.16.2.

## Decisões da 0.17.0

- Popup: `Float` envolve o campo e mostra o botão “Atualizar campo” só quando a página tem valor diferente do campo (apenas favorito salvo). `url` é estado próprio e validado (`http(s)`); `bookmarks.update` aceita `url`.
- `FolderPicker`: `openPanel()` define o nível inicial e zera a marcação na mesma renderização que abre; fechar por `pointerdown` fora, `blur` com `relatedTarget` fora e Esc.
- Miniatura do popup: `auto | link | none`; `auto` usa o modo `auto` do módulo (og → captura).

### Decisões da 0.18.1
- A 0.18.0 foi desfeita: o Chrome não permite trocar a nova aba anônima e a página da extensão ficou bloqueada nela. Redirecionar por `tabs.update` e o destaque laranja do anônimo saíram. Se voltar, repensar a abordagem antes.

### Decisões da 0.19.0
- Menu de contexto único em `src/pages/manager/useItemMenu.tsx` (hook `useItemMenu`): `build(alvos, abrir)` devolve os grupos e `dialogs` é renderizado uma vez pela página. Usado por Pane (lista/miniaturas/Reorganizar), árvore do Gerenciar e Homepage (via `CardActions.bookmarkMenu/folderMenu`). Só os itens “Abrir…” variam por tela.
- “Copiar/Mover” do menu são os diálogos “Copiar para… / Mover para…” já existentes; não há copiar-e-colar com área de transferência (decisão pendente, junto das regras de nome repetido).

### Decisões da 0.20.0 (conflitos ao copiar/mover)
- Conflito: pasta = mesmo NOME no destino; favorito = mesma URL (exata) E mesmo título. Itens que já estão no destino (soltar na própria pasta; copiar para a mesma pasta, que numera “(2)”) não entram. Distinção por maiúsculas/minúsculas: nenhuma normalização (comparação exata).
- Fluxo: `api.items.conflicts(itens, destino)` → modal global (`ConflictHost`, `ui-core/conflict-prompt.ts`) → `api.items.move/copy(..., escolha)`. Sem escolha, o serviço mantém o comportamento antigo (manter os dois). Tudo passa por `useItemOps`.
- “Não copiar/mover” deixa de fora só os repetidos; os demais itens são processados. Esc/fechar cancela tudo.
- Substituir: o novo entra na posição do antigo e o antigo vai para a lixeira SEMPRE (inclusive com a lixeira desligada: `deleteNow(..., forceTrash)`), para não perder dados. Repetidos na própria seleção: só o último fica (os anteriores não são movidos/copiados). Não se substitui uma pasta que contém o item movido.
- Não há “colar” com área de transferência; Copiar/Mover do menu continuam “Copiar para… / Mover para…”.

### Decisões da 0.21.0 (tema claro)
- O tema claro e o seletor já existiam (`appearance.theme`: dark/light/system); a 0.21.0 completou: `ThemeToggle` (barra superior e popup), `resolveTheme`/`useResolvedTheme` em `ui-core/context.tsx` (reativos ao `matchMedia` quando o tema é “Sistema”) e `--accent-contrast` calculado a partir do destaque (`contrastOn`).
- O botão alterna a partir do tema efetivo e grava `light`/`dark` (sai de “Sistema”); voltar para “Sistema” é pelo seletor em Configurações › Aparência.
- Teste: `e2e/specs/14-theme.cjs` mede o contraste do texto em todas as telas, menu e modal no claro.

### Decisões da 0.22.0
- Captura: `browserCapturer` abre uma janela `focused:false` própria e fotografa a aba ativa dela (o Chrome só fotografa a aba visível de uma janela). Não toca nas abas da pessoa; deixou de reaproveitar aba já aberta.
- Favicon: componente `Favicon` (`components/Favicon.tsx`) + `ui-core/favicon-tone.ts`. Tom (light/dark/mid) pela luminosidade média dos pixels visíveis; guardado por host em `chrome.storage.local` (`fenix:favicon-tones`, 30 dias, máx. 4000). É cache derivado: não entra no backup. O quadro é só CSS (`data-tone` + tema), então trocar o tema não reprocessa nada. Miniaturas (`ThumbBox`) já escolhem o próprio fundo e ficam de fora.
- Uma só nova aba: já implementada (`background/new-tab.ts`); só ganhou teste e2e.

### Decisões da 0.23.0
- Copiar para a mesma pasta: `ItemsService.plan(..., 'copy')` marca esses itens como conflito `sameFolder` (substituir indisponível). Mover para a própria pasta segue sendo no-op silencioso.
- Ctrl+C/X/V: `ui-core/item-clipboard.ts` (ids em `chrome.storage.session`, selo `application/x-fenix-clip` + texto de conferência, validade de 1 h, recortar só marca) + `items.precheck` no serviço (revalida ids, bloqueia pasta dentro de si mesma/pastas de topo) antes de passar por `useItemOps.move/copy`.
- Seletor de pasta do popup: painel `position:absolute`; o corpo do popup ganha `min-height` enquanto aberto.

### Decisões da 0.24.0
- Selo de link quebrado: `BrokenBadge` (`components/ThumbBox.tsx`) reaproveita o estilo `.tb-folder-badge` e o degradê (`.tb-flagged::after`). Critério: `bookmark.status === 'broken'` (resultado do verificador). Ícone `unlink` (corrente partida).

## Decisões da 0.25.0
- “Mover sessões da aba Verificações para Grupos” foi lido como: a seção “Sessões salvas” inteira (a tela não mudou, só o lugar). Em Grupos ela aparece como segunda aba (`#/groups/sessions`); o endereço antigo `#/checks/sessions` redireciona.
- Classificador agora é item do grupo “Links”; o grupo “Arquivos” (só tinha Recursos) virou “Recursos”. Rotas `#/checks/classifier` e `#/checks/resources` não mudaram.

## Decisões da 0.25.1
- Regra do menu lateral: grupo com um único item não tem submenu (o grupo é o item). Vale também para Configurações › Sobre (que só tem Novidades); o rótulo mostrado é o do grupo.
- Grupos: o título virou as abas (o `<h1>` fica só para leitores de tela). Altura máxima da grade: 440 px (`GRID_MAX`); corta na última fileira que cabe (no mínimo a primeira), com `overflow: clip` + margem de 4 px para não cortar sombras/foco.

## Decisões da 0.25.2
- O mockup enviado foi lido como referência de layout (duas seções empilhadas, cabeçalho com título + descrição + ação, botão de expandir dentro do card), não de funcionalidade nem de visual: cores, ícones, cards e botões seguem o estilo atual do Fenix. Nada de menu ⋮, barras laterais coloridas ou outros elementos do mockup.
- “Ver todas” leva à tela completa de sessões (a mesma de antes), que ganhou botão de voltar. Sessões na prévia: 5 mais recentes.

## Decisões da 0.26.0
- Pedido: criar uma branch com o estado atual e, na `main`, remover toda a função de sessões salvas. Branch criada: `sessoes-arquivado` (no GitHub, a partir do commit `a801a20`, 0.25.2 + ajuste de CSS).
- Removido: módulo `modules/sessions`, API `sessions.*`, retrato automático das abas no service worker, aviso “Restaurar” da Homepage, seção/rota de Sessões em Grupos, página Configurações › Sessões, opções `sessions.*` (enabled, keep, retentionDays, excludedDomains), `discard` da porta de abas (só as sessões usavam).
- Dados: as sessões já guardadas (chave `sessions` no armazenamento de metadados) **não são apagadas** (evita perda de dados e permite voltar atrás pela branch). Ficam sem uso.
- Mantido: permissão opcional `tabs` (usada por “Uma só nova aba”, “Atualizar link no grupo” e comparação com abas abertas). Opções antigas `sessions.*` em arquivos de configuração importados são ignoradas.
- E2E: spec 18 renomeada para `18-nav-checks.cjs`; specs 5 e 19 sem os passos de sessão.

## Decisões da 0.27.0
- “Adicionar pasta ao menu da árvore” foi lido como: item **Nova pasta aqui…** que cria uma **subpasta** da pasta clicada (diálogo “Nova pasta” já existente, com “Não verificar automaticamente”). A pasta pai é expandida depois de criar. Só na árvore do Gerenciar de painel único (a árvore lateral).
- Opção `general.openInBackground` (chave e padrão inalterados) só mudou de nome/ajuda: “Novas abas sem tirar o foco”. Controla o foco de “Abrir em nova aba”, do clique simples/Ctrl+clique nos cartões e do menu do Gerenciar. “Abrir em segundo plano” (item de menu) e Shift+clique nunca dão foco.
- “Restaurar o design de Grupos” foi lido como: voltar ao padrão das outras páginas (como Tags: `.page-head` com h1, card sem padding com `.toolbar` e conteúdo abaixo), em vez do cabeçalho interno com ícone e título grande da 0.25.2.
- Cards de grupo: `--radius` não existe nos tokens (os cantos eram retos); agora `--radius-lg`. A faixa de cor virou `::before` de 3px dentro do card (com `overflow: hidden`). Miniatura vazia: `.grp-collage[data-empty]`.
- `.side-group`: padding 4px (pedido).
- E2E: nova spec `20-tree-new-folder.cjs`; spec 12 espera “Nova pasta aqui…” no menu da árvore; spec 19 verifica o padrão da página Grupos.

## Decisões da 0.27.1
- Bug: o menu “Adicionar a um grupo do Fenix” / “Atualizar link no grupo” (módulo `group-tabs`) era criado mesmo com `menus.page` desligado; a ajuda da opção dizia que o menu dos grupos “não muda”. Pedido: a opção desligada deve desativar também esses itens.
- Correção: `GroupTabs` recebe `enabled()` (lê `settings.menus.page`); `rebuild()` apaga os menus e não cria nada quando desligado. O menu já é refeito a cada mudança de configuração (evento `settings`). Texto da opção atualizado.
- Interpretação: “menu de contexto desses sites” = todos os itens que o Fenix põe no menu das páginas (os 3 da página + os 2 dos grupos). Chave e padrão da opção inalterados.

## Decisões da 0.28.0 (atualização automática pelo GitHub)
- Fluxo: a Action `Release`, numa versão nova, gera `fenix-<versão>.crx` (`scripts/make-crx.mjs`, pacote `crx3` 2.0.0, CRX3) assinado com o secret `FENIX_CRX_KEY`, anexa ao release e publica `updates/updates.xml` + o .crx na `main` (Pages serve a raiz da main; commit `[skip ci]`).
- Documentação seguida: Chrome for Developers “Self-host for Linux” e “Auto update” (gupdate protocolo 2.0, `app appid`, `updatecheck codebase/version`, `.crx` servido como `application/x-chrome-extension` ou `.crx` sem `nosniff`; o novo .crx assinado com a mesma chave). Páginas de 2017; não citam hash/size, então não os usei.
- Segurança do ID: `make-crx.mjs` aborta se a chave do secret não gerar o mesmo ID do `key` do manifest (`cahffchccjepnajcaainejcdfiopigbn`), evitando publicar um .crx com outro ID. A chave privada nunca entra no repositório (`*.pem` no .gitignore) e é gravada só num diretório temporário com modo 600.
- `codebase` com a versão no nome (`fenix-0.28.0.crx`) para o cache do Pages não servir um .crx velho com o `updates.xml` novo; ficam os 3 mais recentes em `updates/`.
- Reexecução manual (workflow_dispatch) refaz o .crx e o commit em `updates/` para a versão atual, útil se o Pages falhar.
- Instalação no Linux: política `ExtensionInstallForcelist` (não testada aqui). O ID novo difere do da extensão descompactada: backup antes.

## Decisões da 0.29.0
- Pedido: nova página em Configurações para checar atualizações, com o máximo de métodos nativos do Chrome. Instalação atual do Lucas: pelo .crx do release.
- Métodos usados: `management.getSelf()` (installType, updateUrl — sem permissão), `runtime.getManifest()`/`runtime.id`, `runtime.requestUpdateCheck()` (resultado: no_update / update_available / throttled), `runtime.onUpdateAvailable`, `runtime.reload()` (via `reloadExtension`, que reabre a página depois), `runtime.onInstalled` (reason `update` + `previousVersion`) e `storage.local` (`fenix:update-check`, `fenix:last-update`).
- Sem requisição de rede do Fenix e sem permissão nova: PRIVACIDADE.md continua verdadeira. Alternativa não implementada: o Fenix baixar o `updates.xml` do Pages.
- A página fica em Sobre › Atualizações (antes de Novidades). Regras puras em `src/core/updates.ts` (testadas em `tests/updates.test.ts`).
- E2E 21: Chromium real com pasta descompactada; `requestUpdateCheck`, `onUpdateAvailable` e `reload` são simulados na página (não dá para fazer o Chrome baixar uma atualização no teste).
- Runner e2e: passou a limitar a concorrência (`E2E_JOBS`, padrão 6). Com 20 specs todas juntas numa máquina de 2 CPUs havia falhas por tempo de espera (passavam isoladas).
