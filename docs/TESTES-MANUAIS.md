# Testes manuais por versão

O que **não foi verificado** em cada versão (ou só foi verificado em parte). Marque `[x]` ao testar. Tudo o que não está aqui foi coberto por testes automáticos (vitest) e/ou pelo Chromium real em `e2e/`.

Como testar: `chrome://extensions` → modo desenvolvedor → "Carregar sem compactação" na pasta do `fenix-extension.zip` extraído. Use um perfil com favoritos de verdade (faça backup antes).

## 0.1.0 — base, dados e segurança
> Lista reconstruída de memória após a perda do contexto; revise.
- [ ] Tema "Sistema" acompanha o tema do sistema operacional ao vivo (trocar o tema do SO com a aba aberta).
- [ ] Menu lateral das Configurações em janela estreita (< 700 px): rolagem interna, grupo ativo destacado.
- [ ] Tela de proteção de dados após **limpar dados do site** da extensão de verdade (chrome://settings → dados de sites): deve bloquear e exigir `CONTINUAR`.
- [ ] "Apagar tudo" (digitando `APAGAR`) em Configurações › Dados e segurança.
- [ ] Pedido de armazenamento persistente (`navigator.storage.persist`) em um Chrome com perfil real.

## 0.2.0 — sincronização, CRUD, tags, lixeira
- [ ] Aparência da página Lixeira (lista, datas, caminho de origem) e das Configurações › Sincronização e › Lixeira.
- [ ] Desfazer após **excluir pasta** e após **exclusão em lote** (só testado em unidade/serviço).
- [ ] Teclado nos diálogos: Esc fecha, Enter salva, foco volta ao botão que abriu, Tab não escapa do diálogo.
- [ ] Sincronização com **muitos favoritos** (milhares) e importação de favoritos pelo Chrome (Gerenciador do Chrome → importar): conferir tempo e ausência de duplicados/laços.
- [ ] Ação "Manter na lixeira" (`sync.onNativeDelete = keep`): excluir no Chrome e conferir que o item nunca some sozinho após a retenção.
- [ ] Conferência periódica (alarme) após o Chrome ficar horas com o service worker dormindo.
- [ ] Favoritos com `chrome://`, `javascript:` e `file://` (entram? são ignorados?).
- [ ] Migração do banco v1 → v2 com um perfil que já usava a 0.1.0 (instalar a 0.1.0, criar dados, atualizar para a 0.2.0+).

## 0.3.0 — Gerenciar: lista, miniaturas, arraste, Reorganizar
- [ ] **Arrastar no layout empilhado** (janela < 900 px): só a medida/empilhamento foi verificada, não o arraste.
- [ ] **Teclado nos painéis**: setas, Shift+setas, Home/End, Enter, Espaço, Backspace/Alt+↑, Delete, Ctrl+A (implementado, não exercitado no Chromium).
- [ ] **Mac**: Option para copiar ao arrastar.
- [ ] Arrastar no modo **Miniaturas** (só o modo Lista e Reorganizar foram arrastados); indicador de inserção lateral entre cartões.
- [ ] Painel com **tag** como local (seletor "Tag"), e soltar itens sobre painel em tag/busca (deve recusar).
- [ ] Copiar **pasta** pela interface (o serviço é testado; a interface não foi exercitada) e o "Desfazer" da cópia.
- [ ] Mover **pasta** arrastando para outro painel / para aba; recusa de ciclo (pasta dentro dela mesma) com feedback visual.
- [ ] Ícones reais dos sites (no teste headless só aparece o globo padrão).
- [ ] Pastas com **centenas de itens**: rolagem e velocidade do arraste.
- [ ] Persistência do Reorganizar (abas e painel ativo) após **reiniciar o Chrome**.
- [ ] Foco/leitor de tela: rótulos dos painéis, abas e itens.

### Pendências conhecidas da 0.3.0 (previstas no guia, ainda não feitas)
- Confirmação ao copiar mais de 50 itens para a mesma pasta.
- Aviso com "Detalhes" (caminho completo da origem) depois de mover/copiar.
- Indicador do cursor "Mover"/"Copiar" no ponteiro (hoje há a etiqueta "Mover/Copiar" no cabeçalho do painel).

## 0.3.1 — Voltar, árvore recolhível, contagem recursiva
- [ ] Voltar depois de **trocar de aba** de local e voltar à aba (o histórico é por aba, não persiste ao recarregar).
- [ ] Árvore: setas do teclado (esquerda/direita para recolher/expandir) **não existem ainda**; só clique na seta e duplo clique.
- [ ] Árvore com **centenas de pastas**: velocidade ao expandir.
- [ ] Soltar um item em pasta **recolhida** da árvore (o alvo é a linha; a pasta não expande sozinha ao passar por cima).

## 0.4.0 — Busca, filtros, histórico, relacionados, detalhes
- [ ] **Permissão do histórico de verdade**: clicar em "Permitir acesso ao histórico" no Chrome comum e aceitar o diálogo do navegador (no teste automático a permissão foi simulada declarando-a no manifesto de teste). Também: recusar o diálogo e revogar depois em chrome://extensions.
- [ ] `:h` com **histórico grande** (milhares de páginas) — tempo de resposta; ordenações Recentes / Relevância / Mais visitadas / A–Z.
- [ ] Ctrl/Shift+Enter abrindo em **segundo plano** (histórico e `:g`/`:d`) — só o clique/Enter normal foi exercitado.
- [ ] `/` e Ctrl+K em **todas** as páginas (testado a partir do Gerenciar) e que `/` não dispara ao digitar em campos e diálogos.
- [ ] Busca com **muitos favoritos** (5–10 mil): tempo da primeira busca após uma mudança (o índice é reconstruído sob demanda, não incrementalmente).
- [ ] Filtros com **aspas** e acentos (`pasta:"Leitura rápida"`), `recente:` com `w`, `m`, `y`, e vários filtros do mesmo tipo.
- [ ] Detalhes: favorito **sem descrição/anotações longas** (anotações grandes quebram linha?) e muitos relacionados (rolagem da lista).
- [ ] Tela de ajuda da sintaxe (`?`) em janela estreita.
- [ ] Pesquisas recentes: salvas só quando há resultado ou Enter; confirmar se o comportamento agrada.
- [ ] Busca como local de painel no Reorganizar (aba "Busca") com a sintaxe nova.

### Pendências conhecidas da 0.4.0
- Sugestões/autocompletar de filtros enquanto digita (ex.: listar tags ao digitar `tag:`) — não previsto para esta fase.
- O índice não é incremental por favorito (reconstrução sob demanda após mudanças).

## 0.5.0 — Homepage, Mais visitados, carrosséis
- [ ] **Permissão topSites de verdade**: clicar em "Permitir Mais visitados" no Chrome comum e aceitar o diálogo (no teste automático a permissão foi declarada no manifesto e a lista simulada).
- [ ] Mais visitados com **dados reais** do Chrome: favicons, títulos longos, 9–16 sites e **segunda linha incompleta** centralizada (testado só com 16).
- [ ] **Imagem de fundo** real grande (foto 4K): redução, desempenho, legibilidade e opacidade; trocar/remover; que **não** entra no backup/exportação.
- [ ] Opacidade/desfoque do campo sobre fundos claros e escuros; lupa visível em todos os valores.
- [ ] Carrosséis com **muitos itens** (centenas): rolagem, setas e arrastar.
- [ ] Layouts **tile** e **compacto** com títulos/tags longos; tooltips (title nativo) e menus não cortados em janela pequena.
- [ ] Menu do carrossel/cartão em **janela baixa** (rolagem) e perto das bordas.
- [ ] Clique com **Ctrl, Shift e botão do meio** nos cartões e em Mais visitados; opção "Abrir em segundo plano".
- [ ] Arrastar **entre carrosséis** com Ctrl (copiar) e soltar na própria pasta (não move); mesma pasta em dois carrosséis.
- [ ] Pasta do carrossel **renomeada/movida/excluída**: aviso e "Escolher outra pasta" (o vínculo é pelo caminho por nome).
- [ ] "Ver todos"/"Ver local do favorito" no modo **Reorganizar** (abre no painel esquerdo).
- [ ] Prioridade de domínios: ordenar por "Prioridade do domínio" e editor nas Configurações.

### Pendências conhecidas da 0.5.0
- Miniaturas de imagem nos cartões (opção `thumbs`) ficam para a F7.
- "Detalhes" no aviso de mover continua pendente (ver 0.3.0).

## 0.5.1 — Ajustes da Homepage
- [ ] Fundo dos carrosséis (opacidade/desfoque) sobre **imagem de fundo real** clara e escura; padrão 0% = sem fundo.
- [ ] Resultados em grade com **muitos resultados** (centenas) e títulos/pastas longos; ações do cartão (editar, mover, excluir, detalhes) a partir da pesquisa.
- [ ] Layout "lado a lado" com títulos reais longos, tags e emoji; carrosséis de pasta (cartões de subpasta) em cada layout.
- [ ] `/` e Ctrl+K a partir de **todas** as páginas (agora vão para a Homepage).
- [ ] Antigo link `#/search?q=` abre a Homepage (a consulta `q` ainda é lida pelo campo).
- [ ] A verificação automática antiga da Busca (`e2e/f3.cjs`) não vale mais para a UI (a página foi removida).

## 0.6.0 — Importar/exportar e backups
- [ ] **Importar HTML exportado por outros navegadores** (Chrome, Firefox, Edge) de verdade: nomes das pastas de topo em outros idiomas ("Other bookmarks", "Favoritos pessoais"…) e favoritos soltos no topo (vão para "Importados").
- [ ] Importação **grande** (milhares de favoritos): tempo, memória e se a interface continua responsiva; reconciliação única no final.
- ~~Ordem dos itens~~: corrigido na 0.6.1 (ver abaixo).
- [ ] Estratégias Mesclar/Atualizar com tags e anotações reais; "Importar para dentro de…" com pastas profundas.
- [ ] Restaurar um backup **depois de apagar tudo no Chrome** e depois de **reinstalar a extensão** (fluxo real de recuperação).
- [ ] Backup automático diário: confirmar que aparece sozinho após ~1 dia de uso (alarme do Chrome) e que a poda respeita o limite; manuais nunca somem.
- [ ] Verificar backup com arquivo **corrompido de verdade** e backup de muitos MB (tempo da soma de verificação).
- [ ] Importar configurações: impactos (carrosséis substituídos, lixeira desligada), "usar o padrão" para ausentes, reexportar e conferir opções desconhecidas preservadas.
- [ ] Baixar arquivos com **nomes/acentos** e abrir o HTML exportado em outro navegador.
- [ ] Backup de segurança "antes de importar" em perfil com muitos dados (custo de tempo).

### Pendências conhecidas da 0.6.0
- Grupos de sites e sessões ainda não existem (vêm nas fases 7 e 8); o backup já reserva `groups: []`.
- ~~Desfazer importação~~: existe desde a 0.6.1.
- Importar não filtra por tag nem por URL; só por pasta de topo do arquivo.

## 0.6.1 — Importação em pasta, ordem e desfazer
- [ ] Importar um HTML **de outro navegador** (Chrome/Firefox/Edge) e comparar com a importação nativa do Chrome: nome e posição da pasta "Importados em …", ordem misturada de pastas e favoritos.
- [ ] Desfazer logo após importar **milhares** de favoritos (tempo; itens vão para a Lixeira) e depois restaurar da Lixeira.
- [ ] O desfazer some quando **outro dispositivo sincroniza** mudanças nos favoritos (isso conta como modificação); conferir se não some "sozinho" em uso normal (ex.: só abrir a Homepage, abrir links).
- [ ] Modo **Mesclar** com Atualizar/Mesclar em dados reais: desfazer restaura título, descrição, anotações e tags; o backup de segurança some junto com o registro.
- [ ] Importar duas vezes seguidas: a segunda substitui o desfazer da primeira (o backup da primeira é apagado).
- [ ] Pasta de importação criada dentro de uma **pasta de destino** escolhida e com a **barra de favoritos** como destino.
- [ ] Data de adição: o Chrome mostra a data da importação (a API não permite definir); o Fenix guarda a data original do arquivo.
- [ ] A busca na Homepage foi coberta por `e2e/f3.cjs` (readaptado); conferir à mão o visual dos resultados em grade com muitos itens.

## 0.7.0 — Verificações (F6)
Verificado em Chromium real (`e2e/f6.cjs`, servidor HTTP local com 200/404/500/301/403/Cloudflare/405-em-HEAD/lento, `<all_urls>` fixado na CÓPIA de teste do manifest) e em testes unitários/integração.
**NÃO verificado — fazer à mão:**
- [ ] **Permissão `<all_urls>` real:** o prompt do Chrome ao clicar em "Verificar todos os links" (conceder, negar, revogar depois e tentar de novo: deve recusar com mensagem, nunca mostrar "tudo funciona").
- [ ] **Sites reais:** Cloudflare/AWS WAF/DataDome de verdade (devem cair em "Bloqueou a verificação"), sites que respondem 403 só a robôs, HSTS, certificado inválido, DNS inexistente, http → https.
- [ ] **Volume:** milhares de links (tempo, memória do service worker, se o worker é encerrado no meio: resultados parciais são salvos a cada 20; a verificação NÃO retoma sozinha).
- [ ] Redirecionamentos: só o destino FINAL é checado (o navegador não expõe os saltos); conferir um redirecionamento para rede local.
- [ ] Duplicatas por "URL semelhante" em coleção grande (domínios com mais de 800 favoritos são ignorados nesse critério) e o limite de 80% em dados reais.
- [ ] Desfazer da exclusão feita por "Manter este": restaura os excluídos; a mesclagem de metadados no que ficou NÃO é desfeita (é aditiva).
- [ ] Comparar com subpastas em pastas grandes; "Copiar para" com mais de 50 itens (sem confirmação extra — pendência antiga).
- [ ] Classificador: Content-Type só aparece depois de uma verificação de links; assets dependem da tag `assets` (a opção "Não verificar assets" é global).
- [ ] Teclado/leitor de tela nas telas novas (clique-direito da pasta tem equivalente só pelo menu de contexto do teclado).
- [ ] Sessões salvas ficaram para a F8 (precisam da permissão `tabs`).

## 0.8.0 — Miniaturas e Grupos (F7)
Verificado em Chromium real (`e2e/f7.cjs`: servidor local com og:image, só ícone, página para captura, 403 de desafio e 404; `<all_urls>` e `tabs` fixos na CÓPIA de teste do manifest) e em testes automatizados.
**NÃO verificado — fazer à mão:**
- [ ] **Prompts reais de permissão** (`<all_urls>` ao baixar miniaturas; `tabs` ao adicionar abas a um grupo): conceder, negar e revogar depois.
- [ ] **Sites reais:** og:image de sites grandes, Cloudflare/AWS WAF de verdade (a captura pode fotografar a própria tela de desafio), páginas que exigem login, imagens WebP/AVIF/SVG, miniatura do YouTube.
- [ ] **Captura:** abre uma janela temporária visível (a janela aparece por ~2 s); conferir em monitor com escala diferente, com vários monitores e com o Chrome minimizado/em outro desktop.
- [ ] **Volume:** milhares de miniaturas (tempo, memória do service worker, limite `maxMB` descartando as mais antigas); o download NÃO retoma sozinho se o worker for encerrado.
- [ ] Miniaturas ficam só neste navegador: não entram em backup/exportação e não sincronizam.
- [ ] Grupos **não entram** no backup nem na exportação (ficam no banco local; restaurar backup não os apaga nem os recupera). Entram numa fase futura.
- [ ] (resolvido na 0.9.0) Grupos: abas abertas a partir de um grupo são monitoradas e há “Atualizar link no grupo …” no menu de contexto (F8).
- [ ] Abrir um grupo grande (dezenas de abas) e a ordem das abas; abrir só os selecionados.
- [ ] Teclado/leitor de tela nas telas de Grupos e no seletor de miniatura do formulário.
- [ ] Captura de páginas com rolagem infinita/anúncios: só a parte visível (1024×768) é fotografada.


## 0.9.0 — Popup, atalhos, menu de contexto, sessões, nova aba única
- [ ] Popup pela barra: título/URL reais, descrição da página e texto selecionado, tags sugeridas, pasta; “Mesclar neste” e “Salvar como novo”; navegar/buscar e abrir em nova aba; “Gerenciar”.
- [ ] Miniatura “Capturar aba” no popup (usa a aba visível real).
- [ ] Atalhos Alt+Shift+A/B/M (podem conflitar com o sistema; ver chrome://extensions/shortcuts).
- [ ] Menu de contexto de página/link: adicionar a um grupo; “Atualizar link no grupo” só em aba aberta por “Abrir todos”.
- [ ] Sessões: pedido real da permissão `tabs`, restaurar pela Homepage, “Sob demanda” (abas descartadas).
- [ ] Nova aba única com e sem permissão `tabs` (ctrl+T várias vezes; ping/claim reais).

**NÃO verificado nesta versão:**
- [ ] **Abas descartadas (“Sob demanda”)**: no Chromium headless do teste, descartar uma aba http derrubou o navegador inteiro; o caminho só foi coberto por teste unitário. Se acontecer no Chrome normal, use “Carregar tudo”.
- [ ] Prompts nativos de permissão (e2e usa manifesto com permissões fixas) e atalhos de teclado reais.
- [ ] Menu de contexto real (só teste unitário com porta falsa) e popup aberto pela barra (e2e abre como aba 380×560).
- [ ] Detecção de fechamento inesperado; sessões só rotacionam na abertura do navegador.
- [ ] Monitoramento de abas de grupo só vive em `chrome.storage.session` (some ao fechar o navegador). Grupos continuam fora de backup/exportação.
- [ ] Abrir a nova aba com a Homepage digitando algo: considerada “não vazia”, não testado em profundidade.

## 0.10.0 — Configurações completas, permissões, desempenho, suíte e2e
- [ ] Configurações › Permissões: conceder `topSites`, `history`, `tabs` e “Acesso a todos os sites” pelo prompt nativo; remover cada uma e ver o selo mudar; remover em `chrome://extensions` com a tela aberta.
- [ ] Aparência › Listas e cartões: desligar ícones, tags, domínio e “Detalhes” e conferir Gerenciar (lista e miniaturas) e carrosséis. Densidade “Compacta” em todas as telas.
- [ ] Gerenciar › ordem das pastas (cada opção) com árvore profunda.
- [ ] Configurações › Verificações: mudar critérios de duplicatas e rodar Verificações › Duplicatas; assets e rede local.
- [ ] Com os seus favoritos reais (milhares): abrir Gerenciar, buscar, rolar uma pasta grande.

**NÃO verificado nesta versão:**
- [ ] Prompts nativos de permissão e remoção real (o e2e roda com manifesto já concedido para `tabs`; “concedida/não concedida” foi lido de `chrome.permissions.contains`).
- [ ] Densidade e opções de cartões na Homepage e no popup em tema claro (capturas só no tema escuro).
- [ ] Desempenho da interface com 20 mil favoritos (a medição de 20 mil foi no backend; a de interface, com 3000 itens numa pasta).
- [ ] Os e2e antigos (`f1`…`f8`) só detectam exceção/erro de página; os valores continuam sendo conferidos à mão.
- [ ] Pendências antigas: confirmação ao copiar >50 itens; “Detalhes” no aviso de mover; indicador Mover/Copiar no ponteiro; setas na árvore; autocompletar de filtros; índice de busca não incremental; grupos fora de backup/exportação.

## 0.11.0 — Status de links, Classificador/Recursos, tags do sistema, miniaturas
- [ ] Verificações › Links com seus favoritos reais: conferir que `working/broken/redirect/not verify` fazem sentido (inclusive sites que bloqueiam robôs → `not verify`).
- [ ] Classificador com seus favoritos reais: endereços de download sem extensão (Content-Disposition), CDNs, links que pedem login e devolvem HTML; conferir falsos positivos em Recursos e usar “Não é recurso”.
- [ ] Tags › Tags do sistema: aplicar/remover `resources` na edição de um favorito e em Tags no Gerenciar; confirmar que excluir/renomear não existem.
- [ ] Baixar miniaturas: pasta com subpastas (opção aparece), pasta sem subpastas (não aparece), favorito (não aparece); atualizar com falha de rede e conferir que a miniatura antiga fica; “Refazer miniaturas falhadas”.
- [ ] Captura com a aba já aberta numa OUTRA janela e em janela minimizada; captura sem aba aberta (a aba nova abre e fecha).
- [ ] Atualização de uma instalação antiga: a visualização do Gerenciar escolhida antes não muda; instalação limpa abre em miniaturas.
- [ ] Menu de contexto no Gerenciar com seleção múltipla (mover/copiar/tags/miniaturas/excluir) e no tema claro.
- [ ] Migração `assets` → `resources` numa base da 0.10.x com favoritos já marcados.

**NÃO verificado nesta versão:**
- [ ] Prompt nativo de permissão de acesso aos sites ao clicar em baixar/classificar (o e2e roda com o acesso já concedido no manifesto).
- [ ] Captura reaproveitando aba em janela diferente da do Fenix, janela minimizada e aba descartada (o e2e testou aba na mesma janela).
- [ ] Classificador e miniaturas contra sites reais (o e2e usa servidor local); desempenho do classificador com milhares de favoritos.
- [ ] Temas claros nas telas novas (capturas só no tema escuro); status dos links na interface (só existe como propriedade do favorito).
- [ ] Grupos e backup/exportação continuam sem guardar `status` e a aplicação das tags do sistema (derivados; refaça a verificação/classificação após restaurar).
- [ ] Pendências antigas listadas nas versões anteriores.

## 0.11.1 — Publicação no GitHub
- [ ] Conferir a release `v0.11.1` no GitHub: notas só desta versão, data da publicação, seção “Verificações do processo de publicação” e link desta página; só `fenix-extension.zip` como arquivo.
- [ ] Publicar uma versão sem entrada no changelog (ex.: num fork) e ver o workflow falhar antes de criar a release.

**NÃO verificado nesta versão:**
- [ ] O workflow não roda fora do GitHub: o formato das notas e a falha por versão sem changelog foram testados localmente (`tests/release-notes.test.ts` e execução do script); o passo a passo da Action só é provado pela própria release.
- [ ] Execução manual do workflow (`workflow_dispatch`) com versão já publicada: gera as notas e o artefato, sem criar release.

## 0.12.0 — Miniaturas: tamanho único, espaço reservado colorido, cards por linha, colagem nas pastas
- [ ] Gerenciar › Miniaturas: conferir que todos os cards têm a mesma altura com imagens muito largas, muito altas e quadradas.
- [ ] Favoritos sem miniatura: ícone do site centralizado, fundo em degradê com a cor do ícone (testar sites de cores bem diferentes, ex.: vermelho, azul, verde); ícone cinza/preto → cor estável por domínio.
- [ ] “Cards por linha” (topo do Gerenciar e Configurações › Gerenciar): 1 a 8 e Automático; reduzir a janela e ver a quantidade cair sem cortar cards.
- [ ] Pasta com vários favoritos (com e sem miniatura): colagem com ícone da pasta embaixo à esquerda legível; pasta só com subpastas e pasta vazia mantêm o ícone.
- [ ] Desligar “Prévia do conteúdo nas pastas”: todas as pastas voltam ao ícone.
- [ ] Tema claro: fundos claros no espaço reservado e ícone da pasta legível sobre a colagem.

**NÃO verificado nesta versão:**
- [ ] Colagem e cores com milhares de pastas/favoritos reais (o e2e usa poucos itens); a prévia é pedida em lote de 80 pastas.
- [ ] Cores geradas a partir de ícones reais de sites variados (o e2e só tem o ícone padrão do Chrome, cinza, que cai na cor por domínio; a extração de cor dominante foi testada em unidade com pixels sintéticos).
- [ ] O modo Reorganizar e a Homepage não mudam (continuam como estavam); só o Gerenciar em Miniaturas foi alterado.

## 0.13.0 — Menu do botão direito, popup novo, modal de miniaturas, Gerenciar, persistência
- [ ] Botão direito numa página http(s): ver “🔖 Adicionar aos favoritos”, “🌐 Favoritos de <domínio> (N)” (com submenu) e “⚙️ Gerenciar favoritos”; clicar em cada um.
- [ ] “Adicionar aos favoritos” pelo menu: o popup deve abrir já com os dados da aba (se o Chrome recusar abrir o popup, abre uma janelinha com o mesmo formulário).
- [ ] Trocar de aba / navegar / salvar um favorito e conferir que o número no menu do domínio acompanha.
- [ ] Popup: Navegar (busca, caminho, Voltar, contagens) e Adicionar (sem URL, captura da aba marcada, mensagem de domínio, tags com criação).
- [ ] Popup em página já salva: campos com os dados salvos; “Usar texto alternativo” mostra o texto da aba (somente leitura) e “Usar este texto” troca; “Atualizar favorito” não cria outro.
- [ ] Modal de miniaturas: padrões (og:image, quebrados/redirecionados e duplicados ligados) e “Pular duplicados” com favoritos de mesmo endereço.
- [ ] Gerenciar: barra lateral com a altura da árvore (com muitas pastas, conferir a rolagem), “Nova Pasta”, dica “?” do filtro, foco da pasta some ao clicar fora, colagem das subpastas.
- [ ] Configurações › Dados e segurança › “Pedir armazenamento persistente”: ler a mensagem e o quadro de estado.

**NÃO verificado nesta versão:**
- [ ] O clique real nos itens do menu nativo do navegador e `chrome.action.openPopup()` (o e2e só confirma que os itens foram criados com os ids esperados e a lógica dos cliques foi testada em unidade).
- [ ] O popup real do Chrome (o e2e abre popup.html numa aba de 380 px com a aba “atual” simulada) e a captura da aba a partir dele.
- [ ] O design antigo não foi anexado como arquivo; o popup segue as duas capturas de tela enviadas. Conferir lado a lado.
- [ ] Barra lateral com árvore muito longa (centenas de pastas) e o menu de domínio com milhares de favoritos no mesmo domínio (mostra os 20 mais recentes).
- [ ] Mensagem de persistência com a permissão de armazenamento ilimitado revogada (não é possível revogá-la numa extensão instalada).

## 0.13.1 — Refatoração interna e suíte e2e enxuta

Sem mudança visível. Faça só uma passada rápida de sanidade:

- [ ] Abrir Homepage, Gerenciar (modo Miniaturas e Reorganizar), Grupos, Verificações e Configurações sem erros no console.
- [ ] Gerenciar: selecionar com clique, Ctrl e Shift; clicar fora/em área vazia tira o foco.

**NÃO verificado nesta versão:**

- Os e2e antigos (f1–f12) foram removidos; o que NÃO está mais coberto por navegador real: busca/filtros na interface, carrosséis da Homepage, comparação de duplicados, status de links pela interface, classificador, permissões opcionais, opções de interface das Configurações, cópia com Ctrl+arrastar, colapso da árvore. A lógica por trás disso segue coberta pelos testes unitários (210); a interface em si, não.

## 0.14.0 — Duplicadas mais claras e botão de processos

- [ ] Duplicatas: grupo com 3+ cópias em pastas bem fundas — o caminho fica legível e o botão “Deletar favorito” exclui só a cópia escolhida; “Desfazer” a traz de volta.
- [ ] Duplicatas com a lixeira desligada: “Deletar favorito” pede confirmação.
- [ ] Verificar links em uma base grande, sair da página e voltar pelo botão “Ir para a página”.
- [ ] Baixar miniaturas, “Continuar em segundo plano”, navegar e reabrir pelo botão “Abrir janela”; terminar o download com o botão visível (ele some).
- [ ] Desligar a opção em Configurações › Interface: o botão não aparece mais.
- [ ] Tema claro: o botão e o painel ficam legíveis.

**NÃO verificado nesta versão:**

- Tema claro (só o escuro foi visto em captura); janela muito estreita (< 400 px) com o painel de processos.
- “Reverificar selecionados” e miniaturas disparadas por outros pontos (carrossel, detalhes) com o botão visível: o mecanismo é o mesmo, mas só testei miniaturas de pasta e “Verificar todos”.
- O botão consulta o estado a cada 1,5 s (0,8 s com processo ativo): em bases enormes não medi o custo.

## 0.14.1 — Ajustes em Encontrar duplicatas

- [ ] Clicar em qualquer ponto da linha (título, data, caminho) marca/desmarca; o link/trilha não precisa de clique na caixa.
- [ ] Selecionar um item: a barra azul e a última linha mantêm os cantos arredondados (também no tema claro).
- [ ] Ordem das cópias: mais recente em cima, em grupos com datas diferentes.

**NÃO verificado nesta versão:**

- Tema claro; navegação por teclado (Tab/Espaço na linha); leitor de tela.

## 0.15.0 — Recarregar extensão, processos em segundo plano e ajustes

- [ ] Recarregar extensão: com a extensão carregada de uma pasta, mude a versão no manifest e use “Recarregar” em chrome://extensions; abra uma página antiga do Fenix: aviso flutuante + banner no popup; clicar em “Recarregar extensão” reabre a página do Fenix.
- [ ] Atualização pela Chrome Web Store (onUpdateAvailable): o aviso aparece como “atualização pendente”.
- [ ] Janela anônima: ative “Permitir no modo anônimo”; “Abrir em janela anônima” (popup, Gerenciar, Homepage, Links) abre a janela. Sem a permissão, aparece a mensagem orientando a ativar.
- [ ] Processos em segundo plano ligado: inicie “Baixar miniaturas”, feche a janela e navegue; o botão de andamento mostra o progresso; ao concluir fica 1 minuto (cronometre) e “Remover”/“Conferir resultado” funcionam; o botão some ao zerar.
- [ ] Desligado: sair da página/fechar a aba mostra o aviso; confirmar encerra o processo e anota no registro.
- [ ] Matar o service worker (chrome://serviceworker-internals) com um processo rodando: o registro anota a execução como inesperada ao reabrir.
- [ ] Posição dos botões: 4 cantos, com o aviso de recarregar e o botão de processos juntos, sem se cobrirem.
- [ ] Capturar tela: “Esperar o site carregar” em site lento vs. “Tempo fixo” com 1 s e 8 s.
- [ ] Homepage: pasta no carrossel com miniatura; menu (editar, mover, baixar miniaturas, excluir).
- [ ] Popup: clique abre na aba atual; botão direito abre menu; seletor de pasta em Criar favorito com subpastas abaixo da mãe.
- [ ] Gerenciar: “Barra de favoritos” abre expandida.

**NÃO verificado nesta versão:**

- Janela anônima real e a permissão “Permitir no modo anônimo”.
- Recarga real da extensão e a reabertura da página do Fenix depois dela (o Chromium headless bloqueia a extensão após `chrome.runtime.reload()`).
- Caminho `onUpdateAvailable` da Web Store.
- Tempo de 1 minuto dos concluídos no navegador (só em teste unitário) e a morte real do service worker (registro de interrompidos só em teste unitário).
- Texto do aviso nativo do `beforeunload`.
- Tema claro; teclado e leitor de tela.
- Cartão de pasta do carrossel depois do ajuste do ícone duplicado (não refeita a captura de tela).

## 0.15.1 — Logo da extensão

- [ ] Ícone da fênix na barra do Chrome (16/32 px, tema claro e escuro), em chrome://extensions e na aba do Fenix.

**NÃO verificado nesta versão:**

- Aparência do ícone de 16 px em telas de alta densidade e na barra do Chrome em tema claro (só a captura da barra superior do app foi conferida).

## 0.16.0 — Seletor de pastas do popup, menu de contexto opcional e trava do segundo plano

- [ ] Botão direito numa página: com “Menu do Fenix no botão direito das páginas” ligado aparecem Adicionar/Favoritos do site/Gerenciar; desligado, nenhum item do Fenix (menu real do Chrome).
- [ ] Popup › Adicionar: seletor com muitas pastas e nomes longos (rolagem, reticências), com pasta salva anteriormente; teclado (Tab/Enter).
- [ ] Verificar links com muitos favoritos: o interruptor de segundo plano fica travado até acabar e destrava sozinho; cancelar o processo também destrava.

**NÃO verificado nesta versão:**

- O menu de contexto real do Chrome (os testes conferem os itens criados pelo service worker, não o menu desenhado).
- Tema claro, teclado e leitor de tela no seletor de pastas.
- Reativação do interruptor se o service worker morrer no meio do processo.
- Importar configurações com `processes.background` desligado durante um processo rodando (a trava é só na tela).

## 0.16.1 — Ícone novo e seletor de pastas com caixa de seleção

- [ ] Ícone novo na barra do Chrome (16/32 px, tema claro e escuro), em chrome://extensions e na aba do Fenix.
- [ ] Popup › Adicionar: pasta sem subpastas aparece com caixa de seleção; um clique seleciona e fecha.

**NÃO verificado nesta versão:**

- Legibilidade do ícone em 16 px na barra do Chrome e em tema claro (só a barra superior do app foi conferida em captura).
- Tema claro, teclado e leitor de tela no seletor de pastas.

## 0.16.2 — Seletor de pastas: marcar com um clique, abrir com duplo clique

- [ ] Popup › Adicionar: 1 clique marca/desmarca (ícone ↔ caixa); duplo clique abre pasta com subpastas; em pasta sem subpastas o duplo clique não abre; só o botão “Selecionar …” confirma.
- [ ] Velocidade do duplo clique (configuração do sistema) e uso com trackpad/toque.

**NÃO verificado nesta versão:**

- Teclado: Tab/Espaço marcam e → abre (coberto só em teste unitário parcial); leitor de tela.
- Tema claro; listas com muitas pastas e nomes longos.
- Duplo clique muito lento (acima de ~600 ms entre os cliques conta como dois cliques isolados).

## 0.16.3 — Seletor de pastas: detecção de clique simples × duplo

- [ ] Popup › Adicionar: em pasta com subpastas, um clique marca após ~0,3 s; duplo clique abre sem piscar a marcação; em pasta sem subpastas a marcação é imediata.
- [ ] Ao abrir o seletor nada vem marcado.
- [ ] Ajuste a velocidade de duplo clique do sistema (lenta/rápida) e teste; trackpad (toque para clicar) e tela de toque.

**NÃO verificado nesta versão:**

- Velocidades de duplo clique do sistema diferentes do padrão e toque/trackpad (a janela de 300 ms é fixa; o 2º clique é reconhecido pelo contador do navegador).
- Teclado completo e leitor de tela; tema claro.
- Em duplo clique muito lento (>300 ms entre cliques), o 1º clique marca e o 2º desmarca (comportamento intencional).

## 0.17.0 — Popup: edição, URL, Avançado e ajustes do seletor

- [ ] Popup com 396 px, sem rolagem horizontal; aba “Editar”.
- [ ] Favorito novo: campo URL editável; salvar com URL alterada grava a alterada; URL inválida desabilita o botão.
- [ ] “Avançado” recolhido por padrão; abre/fecha; descrição e anotações salvam.
- [ ] Favorito já salvo: campos mostram a versão salva; “Atualizar campo” traz o dado da página (título, URL, descrição, seleção) e some quando igual.
- [ ] Miniatura “Automática”: página com og:image usa a imagem; sem og:image faz a captura da página (site real).
- [ ] Seletor: abre na pasta salva (destacada, sem marcar); clique fora, Tab para outro campo e Esc fecham.

**NÃO verificado nesta versão:**

- Miniatura automática em sites reais (og:image ausente → captura) a partir do popup; só o fluxo em páginas de teste locais.
- Botão “Atualizar campo” com textos muito longos (sobreposição do ícone) e tema claro; teclado e leitor de tela.
- Fechar o seletor com Tab em navegadores/versões que não informam `relatedTarget`.
- Desfazer: “Atualizar campo” substitui o texto sem opção de desfazer.

## 0.17.1 — Popup: aba Editar só para página salva

- [ ] Página não salva: abas “Navegar / Adicionar”. Página já salva: “Navegar / Editar”, com o favorito salvo carregado.
- [ ] Salvar uma página nova e reabrir o popup nela: aba passa a “Editar”.
- [ ] 24 px entre as abas e “Gerenciar”.

**NÃO verificado nesta versão:**

- O rótulo logo depois de salvar um favorito novo sem fechar o popup (continua “Adicionar” até reabrir).
- Piscar do rótulo (“…”) em sites onde a consulta demora; tema claro.

## 0.18.1 — Desfaz a 0.18.0 (anônimo)

- [ ] Nova aba em janela anônima volta a ser a página padrão do Chrome; o Fenix não muda de cor no anônimo.

**NÃO verificado nesta versão:**

- Mesmo código da 0.17.1; só a regressão automática foi rodada.

## 0.19.0 — Menu de contexto único de pastas e favoritos

- [ ] Clique direito numa pasta da árvore do Gerenciar, num cartão de pasta do carrossel e numa pasta da lista: mesmos itens (Abrir pasta, Renomear, Editar, Detalhes, Copiar para…, Mover para…, Baixar miniaturas da pasta…, Comparar com outra pasta…, Verificar links quebrados, Excluir).
- [ ] Selecione duas pastas na lista (Ctrl+clique) e clique direito: aparece “Comparar pastas” e o comparador abre com as duas.
- [ ] “Verificar links quebrados” numa pasta com sites reais: pede a permissão de acesso aos sites, abre a tela de Links e verifica só os favoritos dela e das subpastas.
- [ ] Menu nas telas Busca e Homepage (resultados) e no tema claro; menu perto da borda da janela (rola/vira).

**NÃO verificado nesta versão:**

- Verificar links com sites reais e o pedido de permissão do Chrome de verdade (o teste usa um servidor local com a permissão já concedida).
- Menu de contexto nas telas Busca e Lixeira/Duplicatas (não foram alteradas; só Gerenciar e Homepage).
- Tema claro e mouse perto das bordas.

## 0.20.0 — Copiar/mover: o que já existe no destino

- [ ] Copiar uma pasta “Livros” para uma pasta que já tem “Livros” (menu › Copiar para…, e também arrastando com Ctrl): aparece o modal com Não copiar / Copiar mas manter os dois / Substituir. Esc cancela tudo.
- [ ] Substituir: a pasta antiga (com o conteúdo) aparece na Lixeira, a nova fica na mesma posição, e “Desfazer” no aviso devolve a antiga.
- [ ] Mover favorito com a mesma URL e o mesmo título: pergunta; com a mesma URL e título diferente: NÃO pergunta.
- [ ] Selecionar duas pastas “X” de lugares diferentes e copiar para uma pasta vazia: pergunta (repetido na seleção); Substituir deixa só uma.
- [ ] Com a lixeira desligada, Substituir ainda envia o antigo para a lixeira.
- [ ] Muitos itens (100+) com conflito: tempo aceitável.

**NÃO verificado nesta versão:**

- Arrastar e soltar (Ctrl para copiar) com conflito: só o fluxo comum de ops foi testado (menu), não o arrasto real.
- Copiar/Mover a partir de Duplicatas, Links e Comparar (usam o mesmo código; o modal não foi aberto lá).
- Tema claro do modal; lotes grandes.

## 0.21.0 — Tema claro completo, botão de alternar e Sistema ao vivo

- [ ] Botão de tema (lua/sol) na barra superior e no popup: alterna claro/escuro e o app aberto em outra aba acompanha.
- [ ] Configurações › Aparência › Tema = Sistema: trocar o tema do sistema operacional (Debian/XFCE, Windows, macOS) muda a extensão na hora.
- [ ] Tema claro com destaques de outras cores (amarelo, verde-claro, vermelho): texto do botão principal legível.
- [ ] Olhar no claro: Duplicatas, Comparar, Links quebrados, janela de miniaturas, modal de conflitos e o dock de processos.

**NÃO verificado nesta versão:**

- Contraste medido só por script (texto vs. fundo); cores de ícones, bordas e miniaturas geradas não foram medidas.
- Tema do sistema testado por emulação do navegador, não trocando o tema real do sistema operacional.
- Páginas internas com estados raros (erros, vazios específicos) e o claro em janelas de miniaturas.

## 0.22.0 — Captura em segundo plano, Uma só nova aba coberta por teste e quadro no favicon

- [ ] Gerar miniaturas por captura de tela com outra janela em uso: o foco e a aba ativa não mudam; conferir se a janela de captura não aparece por cima no seu gerenciador de janelas (XFCE/Windows/macOS).
- [ ] Favicons reais: um ícone branco (ex.: sites com logo branco) no tema claro e um preto (ex.: GitHub) no tema escuro ganham o quadro; ícones coloridos não.
- [ ] Uma só nova aba: Ctrl+T com outra aba do Fenix (Homepage vazia) na MESMA janela → a nova fecha e a antiga ganha foco. Anote qual cenário não funciona, se algum.

**NÃO verificado nesta versão:**

- Foco da janela de captura em gerenciadores de janela reais (só provei que a janela nasce sem foco e que nenhuma aba existente foi ativada).
- Favicons claros/escuros reais: o Chromium de teste só tem o ícone padrão (globo), analisado como médio; a regra do quadro foi medida forçando o tom.
- “Uma só nova aba” com Ctrl+T em Chrome real, outras janelas e páginas diferentes da Homepage.

## 0.23.0 — Copiar na mesma pasta pergunta, Ctrl+C/X/V próprios e seletor do popup flutuante

- [ ] Ctrl+C/Ctrl+V no Chrome real (teclado, Mac com Cmd): copiar no Gerenciar e colar em outra pasta; copiar em uma aba do Gerenciar e colar em outra aba do Gerenciar.
- [ ] Copiar algo fora do Fenix (texto) depois de copiar no Fenix e dar Ctrl+V no Gerenciar: deve avisar e não colar nada.
- [ ] Arrastar com Ctrl para a mesma pasta (cópia): abre o modal “Copiar para a mesma pasta”.
- [ ] Popup com a página em janela pequena e seletor aberto perto do rodapé: painel visível, sem cortar.

**NÃO verificado nesta versão:**

- Ctrl+X/Ctrl+V entre abas do Chrome real e colar em outras janelas do navegador (o e2e usa uma só página).
- Colar URLs/texto de fora do Fenix como novos favoritos (não implementado).
- Seletor do popup em telas com escala de interface diferente (zoom) e com a janela do popup no limite de 600 px.

## 0.24.0 — Selo de link quebrado nas miniaturas

- [ ] Rodar o verificador de links no seu perfil real e conferir o selo nos favoritos quebrados (Gerenciar › Miniaturas e carrossel); depois de corrigir/atualizar a URL o selo some (o status volta a “não verificado”).
- [ ] Olhar o selo no tema claro e em cartões pequenos (carrossel em colunas estreitas e layout “resultado”).

**NÃO verificado nesta versão:**

- Selo no layout “resultado” (busca) e na Busca do Gerenciar não foi capturado em tela; só medi o modo Miniaturas e o carrossel comfortable.
- Selo em miniaturas de colagem de pasta (os favoritos dentro da colagem não mostram selo, por desenho).

## 0.25.0 — Sessões em Grupos e menu de Verificações reorganizado

- [ ] Em Grupos, alternar entre “Grupos” e “Sessões salvas”; abrir/excluir uma sessão real e voltar (o botão Voltar do navegador também).
- [ ] Abrir um favorito antigo/atalho para `#/checks/sessions` e ver que cai em Grupos › Sessões salvas.
- [ ] Janela estreita: abas de Grupos/Sessões e menu de Verificações sem quebrar o layout.

**NÃO verificado nesta versão:**

- Não validado: sessões salvas reais (só o carregamento da tela vazia/ligada no teste), layout em janelas muito estreitas, tema claro nas novas abas.

## 0.25.1 — Ajustes de UI: menu, cabeçalho de Grupos e grade recolhível

- [ ] Grupos com nomes longos/muitos sites nas colagens: a altura recolhida continua cortando só entre fileiras (inclusive ao redimensionar a janela e com zoom 125%/150%).
- [ ] Excluir/duplicar grupos com a grade recolhida e expandida: o botão aparece/some corretamente.
- [ ] Configurações › Sobre: agora é item direto (sem submenu) e abre Novidades.

**NÃO verificado nesta versão:**

- Não validado: tema claro nas telas alteradas; zoom do navegador; grupos com colagens de miniaturas reais (o teste usou grupos vazios).

## 0.25.2 — Página Grupos em duas seções empilhadas

- [ ] Página Grupos com sessões reais (várias, incluindo manuais e do início do navegador): prévia mostra as 5 mais recentes e o card abre a sessão certa.
- [ ] Sessões desligadas: a seção mostra o aviso e o botão “Abrir configurações”.
- [ ] Tema claro e janela estreita na página Grupos (seções empilhadas).

**NÃO verificado nesta versão:**

- Não validado: tema claro e janela estreita na nova página; sessões reais com muitas abas; ordem das sessões no navegador real.

## 0.26.0 — Remove as sessões salvas

- [ ] Atualizar uma instalação que tinha sessões ativadas: a extensão carrega sem erro, Configurações não mostra mais “Sessões” e Grupos mostra só a seção de grupos.
- [ ] A Homepage não mostra mais o aviso “abas da sessão anterior não estão abertas” depois de fechar e reabrir o Chrome.
- [ ] Importar um arquivo de configurações antigo (com opções `sessions.*`) não dá erro.
- [ ] “Uma só nova aba” e “Atualizar link no grupo” continuam funcionando com a permissão `tabs`.

**NÃO verificado nesta versão:**

- Não validado: instalação real atualizada de uma versão com sessões guardadas (os dados antigos ficam no armazenamento, sem uso); importação de configurações antigas no Chrome real; “Uma só nova aba” no Chrome real (pendente desde antes).

## 0.27.0 — Nova pasta na árvore e Grupos redesenhado

- [ ] Gerenciar › árvore › botão direito numa pasta › “Nova pasta aqui…”: cria dentro dela, também no Chrome (chrome://bookmarks), com a pasta pai de vários níveis e em pastas só leitura.
- [ ] Configurações › Geral: “Novas abas sem tirar o foco” ligada/desligada com clique em cartão da Homepage e no menu do Gerenciar — o Chrome real mantém ou muda o foco da aba.
- [ ] Grupos nos temas claro e escuro, janela estreita e zoom: cantos, faixa de cor, miniatura vazia e botão “Mostrar todos”.
- [ ] Menu lateral (Verificações/Configurações) com o padding novo em tema claro.

**NÃO verificado nesta versão:**

- Não validado: foco real da aba no Chrome (o e2e só confere o texto e o fluxo); tema claro e janela estreita em Grupos; “Nova pasta aqui…” em pasta somente leitura do Chrome; “Uma só nova aba” no Chrome real (pendente).

## 0.27.1 — Menu de contexto dos grupos respeita a opção de menu

- [ ] Configurações › Geral: desligar “Menu do Fenix no botão direito das páginas” e clicar com o botão direito numa página e num link no Chrome real: nenhum item do Fenix aparece (nem “Adicionar a um grupo”); religar e os itens voltam.

**NÃO verificado nesta versão:**

- Não validado: o menu de contexto real do Chrome (o e2e espia as chamadas a `contextMenus.create`, não a tela do menu); “Uma só nova aba” no Chrome real (pendente).

## 0.28.0 — Atualização automática pelo GitHub Pages

- [ ] Action: o release `v0.28.0` tem `fenix-extension.zip` e `fenix-0.28.0.crx`; a main ganhou o commit “updates: Fenix 0.28.0 [skip ci]” com `updates/updates.xml` e o `.crx`; a execução da Action não falhou em “Assinar o .crx”.
- [ ] Pages: `curl -sI https://lucasfernandodev.github.io/fenix/updates/updates.xml` responde 200 com `content-type` de XML, e `curl -sI .../updates/fenix-0.28.0.crx` responde 200 **sem** `X-Content-Type-Options: nosniff` (o Chrome rejeita o .crx com esse cabeçalho).
- [ ] Linux: instalar pela política (README › “Atualização automática”), conferir em `chrome://extensions` que o ID é `cahffchccjepnajcaainejcdfiopigbn` e a versão 0.28.0; com a próxima versão publicada, “Atualizar extensões agora” traz a nova sem reinstalar.
- [ ] Backup: exportar antes de trocar da pasta descompactada para a instalação pelo .crx e importar depois (o ID muda).

**NÃO verificado nesta versão:**

- Não validado: instalação e atualização reais do .crx no Chrome do Linux (neste ambiente a política não foi aplicada pelo Chrome); cabeçalhos servidos pelo GitHub Pages; assinatura com o secret real (só roda na Action); a Action publicar no Pages com o GITHUB_TOKEN (proteção de branch na main pode bloquear).

## 0.29.0 — Página de atualizações

- [ ] Com o Fenix instalado pelo .crx da 0.28.0: Configurações › Sobre › Atualizações mostra “Instalada por política” (ou “pelo navegador”), o ID `cahffchccjepnajcaainejcdfiopigbn` e o endereço do Pages.
- [ ] “Verificar atualizações” na 0.28.0 com a 0.29.0 publicada: o resultado é “versão 0.29.0 disponível”; depois aparece “Instalar 0.29.0 e recarregar”, que atualiza para a 0.29.0. Em “Última atualização aplicada” aparece 0.28.0 → 0.29.0.
- [ ] Clicar em “Verificar” duas vezes seguidas: aparece “O Chrome limita verificações muito seguidas”.
- [ ] Com “Baixar miniaturas” ou “Verificar links” rodando, “Instalar e recarregar” pede confirmação antes de recarregar.
- [ ] Se `requestUpdateCheck` responder “sem atualização” mesmo com versão nova publicada na instalação pelo .crx, anotar: seria o caso de checar o `updates.xml` pelo Fenix (alternativa discutida, com requisição de rede opcional).

**NÃO verificado nesta versão:**

- Não validado: o comportamento real de `requestUpdateCheck` com extensão instalada pelo .crx (o e2e só cobre a pasta descompactada e respostas simuladas); o registro gravado pelo evento `onInstalled` numa atualização de verdade (só a regra pura foi testada); a confirmação com processo em andamento; tema claro e janela estreita na tela nova.
