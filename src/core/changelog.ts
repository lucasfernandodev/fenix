export interface ChangelogEntry { version: string; date: string; added?: string[]; improved?: string[]; fixed?: string[] }

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.29.0', date: '2026-12-14',
    added: [
      'Configurações › Sobre › Atualizações: mostra versão, ID, origem da instalação e endereço de atualização (APIs do Chrome `runtime.getManifest` e `management.getSelf`, sem permissão extra); botão “Verificar atualizações” (`runtime.requestUpdateCheck`, a verificação do próprio Chrome, sem requisição de rede do Fenix); aviso e botão “Instalar X e recarregar” quando o Chrome termina de baixar (`runtime.onUpdateAvailable` + `runtime.reload`, com confirmação se houver processo em andamento); e a última atualização aplicada (de/para/quando, gravada no `runtime.onInstalled`).',
    ],
    improved: [
      'Instalação pela pasta descompactada passa a ser identificada na tela, com a explicação de que o Chrome não a atualiza sozinho.',
    ],
    fixed: [],
  },
  {
    version: '0.28.0', date: '2026-12-14',
    added: [
      'Atualização automática no Linux: a release passa a trazer também `fenix-<versão>.crx`, assinado pela Action com a chave do repositório, e o GitHub Pages serve o `updates.xml` (`https://lucasfernandodev.github.io/fenix/updates/updates.xml`) que o Chrome consulta.',
    ],
    improved: [
      'O manifest agora fixa o ID da extensão (`key`): `cahffchccjepnajcaainejcdfiopigbn`. Esse ID é diferente do de quem carregou a pasta descompactada antes, então os dados (grupos, tags, configurações) não passam sozinhos: exporte um backup antes de trocar e importe depois.',
      'O manifest ganhou `update_url`. Em extensão carregada sem compactação ele é ignorado.',
    ],
    fixed: [],
  },
  {
    version: '0.27.1', date: '2026-12-14',
    added: [],
    improved: [
      'Configurações: a ajuda de “Menu do Fenix no botão direito das páginas” agora lista também “Adicionar a um grupo do Fenix” e “Atualizar link no grupo”.',
    ],
    fixed: [
      'Com “Menu do Fenix no botão direito das páginas” desligado, “Adicionar a um grupo do Fenix” e “Atualizar link no grupo” ainda apareciam no menu de contexto. Agora o Fenix não coloca nenhum item no menu das páginas; ao religar a opção, os itens voltam sem recarregar a extensão.',
    ],
  },
  {
    version: '0.27.0', date: '2026-12-13',
    added: [
      'Gerenciar: o menu de contexto de uma pasta na árvore lateral ganhou “Nova pasta aqui…”, que cria uma subpasta dentro dela (e expande a pasta para mostrá-la).',
    ],
    improved: [
      'Configurações: a opção “Abrir em segundo plano” passou a se chamar “Novas abas sem tirar o foco” e a explicar que controla se o favorito aberto em nova aba recebe foco. Os itens “Abrir em segundo plano” e Shift+clique continuam sem dar foco.',
      'Grupos voltou ao padrão das outras páginas: título da página, barra de ferramentas no card (contagem + “Novo grupo”) e a grade dentro do card.',
      'Grupos: cards com cantos arredondados (o raio usava uma variável inexistente) e faixa de cor do grupo dentro do card; miniatura de grupo vazio nova, com degradê na cor do grupo, borda tracejada, ícone e “Sem sites”.',
      'Menu lateral: `.side-group` ganhou padding de 4px.',
    ],
    fixed: [],
  },
  {
    version: '0.26.0', date: '2026-12-13',
    added: [],
    improved: [
      'Removida a função de sessões salvas: a seção “Sessões salvas” em Grupos, a tela de restauração, a opção em Configurações › Sessões, o aviso “Restaurar” na Homepage e o retrato automático das abas. A página Grupos agora mostra só os grupos.',
      'As sessões já guardadas não são apagadas do armazenamento, mas ficam sem acesso na interface. O código da função continua na branch `sessoes-arquivado` do repositório.',
      'A permissão opcional `tabs` continua usada por “Uma só nova aba”, “Atualizar link no grupo” e pela comparação com abas abertas.',
    ],
    fixed: [],
  },
  {
    version: '0.25.2', date: '2026-12-12',
    added: [],
    improved: [
      'Grupos agora é uma página só, com duas seções empilhadas em cards: “Grupos” (com “Novo grupo” e a grade recolhível, botão “Mostrar todos” dentro do card) e “Sessões salvas” (as 5 mais recentes, com “Ver todas”). As abas foram removidas.',
      'Sessões salvas: clicar numa sessão da prévia abre a tela completa já com ela selecionada (#/groups/sessions/<id>); “Ver todas” abre a lista; há botão para voltar aos grupos.',
    ],
    fixed: [],
  },
  {
    version: '0.25.1', date: '2026-12-12',
    added: [],
    improved: [
      'Menu lateral: grupo com um item só (ex.: “Recursos” em Verificações, “Sobre” em Configurações) vira o próprio item, sem submenu.',
      'Grupos: as abas “Grupos” e “Sessões salvas” agora ocupam o lugar do título, na mesma linha do botão “Novo grupo”.',
      'Grupos: a grade tem altura máxima (440 px); com muitos grupos ela recolhe só entre fileiras (nenhum card cortado) e ganha o botão “Mostrar todos” / “Mostrar menos”.',
    ],
    fixed: [],
  },
  {
    version: '0.25.0', date: '2026-12-12',
    added: [],
    improved: [
      '“Sessões salvas” saiu de Verificações e foi para a página Grupos (abas “Grupos” e “Sessões salvas”). O endereço antigo (#/checks/sessions) leva para o novo.',
      'Em Verificações, o Classificador passou para o grupo “Links” (junto de “Verificar links quebrados”) e o grupo “Arquivos” virou “Recursos”.',
    ],
    fixed: [],
  },
  {
    version: '0.24.0', date: '2026-12-12',
    added: [],
    improved: [
      'Miniaturas de favoritos que o verificador classificou como “quebrado” ganham o selo de corrente partida no canto inferior esquerdo, com o mesmo estilo (degradê e vidro) e posição do selo de pasta. Aparece no Gerenciar (modo Miniaturas, com imagem ou espaço reservado) e nos cartões do carrossel da Homepage que mostram miniatura. Redirecionado, “não verificado” e bloqueado não recebem o selo.',
    ],
    fixed: [],
  },
  {
    version: '0.23.0', date: '2026-12-12',
    added: [],
    improved: [
      'Copiar para a MESMA pasta agora abre o modal (Não copiar · Copiar numerando a cópia · Substituir desativado, pois substituir um item por cópia dele mesmo não faz sentido). Mover para a pasta onde o item já está continua sem perguntar (não há o que escolher).',
      'Lotes com duplicados parciais: com vários itens e só alguns repetidos, o botão vira “Pular duplicados” (cola/move só os novos); o modal informa quantos dos escolhidos já existem.',
      'Ctrl+C / Ctrl+X / Ctrl+V no Gerenciar (e Reorganizar) copiam, recortam e colam favoritos e pastas, com área de transferência própria e segura: só vale se o conteúdo colado for o que o Fenix copiou (senão descarta e avisa), expira em 1 hora, recortar só marca (item esmaecido) e só move ao colar, e antes de colar os itens são revalidados (sumiu? pasta para dentro dela mesma?). Cola na pasta aberta (ou na pasta selecionada) e passa pelo modal de conflitos. Campos de texto e janelas continuam com o navegador. Ao sistema vai só o texto (URLs e nomes).',
      'Popup: o seletor de pasta agora é um painel flutuante sobre o formulário (não empurra mais os campos); a janela cresce o necessário para o painel caber.',
    ],
    fixed: [],
  },
  {
    version: '0.22.0', date: '2026-12-11',
    added: [],
    improved: [
      'Captura de tela em segundo plano: a página abre numa janela própria, sem foco, que é fechada ao final. Nenhuma aba ou janela sua é ativada, trazida para a frente ou fechada (antes a aba era ativada para fotografar). Consequência: capturas não reaproveitam mais uma aba já aberta com a mesma página.',
      'Favicons ganham um quadro quando o ícone se confunde com o tema: ícone claro no tema claro leva fundo escuro, ícone escuro no tema escuro leva fundo claro (cores do próprio Fenix). O claro/escuro de cada site é analisado uma só vez e guardado (por site, 30 dias de validade, no máximo 4000 sites) — não é reprocessado a cada abertura.',
      'Uma só nova aba: a função já existia e agora tem teste de ponta a ponta no Chromium (nova aba fecha, a que já existia ganha foco; opção desligada não mexe em nada).',
    ],
    fixed: [],
  },
  {
    version: '0.21.0', date: '2026-12-11',
    added: [],
    improved: [
      'Tema claro completo: botão de alternar claro/escuro na barra superior e no popup; o seletor Escuro/Claro/Sistema continua em Configurações › Aparência.',
      'Em “Sistema”, o tema acompanha a troca do sistema operacional na hora, sem recarregar; o botão usa o tema que está valendo e, ao clicar, fixa o oposto.',
      'O texto sobre o destaque (botão principal, contadores) agora escolhe branco ou escuro conforme a cor de destaque, para manter o contraste no tema claro com qualquer cor.',
      'Todas as telas, o menu de contexto e os modais foram conferidos no tema claro (contraste do texto ≥ 3:1).',
    ],
    fixed: [],
  },
  {
    version: '0.20.0', date: '2026-12-11',
    added: [],
    improved: [
      'Copiar e mover (menu, “Copiar para…/Mover para…” e arrastar) agora avisam quando algo já existe no destino: pasta com o mesmo nome; favorito com a mesma URL E o mesmo título (mesma URL com título diferente não conflita). Opções: Não copiar/mover, Copiar/Mover mas manter os dois ou Substituir.',
      'Substituir: o item antigo (pasta com todo o conteúdo, ou favorito) vai para a lixeira — mesmo com a lixeira desligada — e o novo ocupa o lugar dele, com o mesmo nome. “Desfazer” devolve também o item substituído.',
      'Repetidos entre os próprios itens escolhidos também perguntam; em “Substituir” só o último fica. Copiar para a mesma pasta continua numerando a cópia, sem perguntar. O fluxo de sincronização com o Chrome não mudou.',
    ],
    fixed: [],
  },
  {
    version: '0.19.0', date: '2026-12-10',
    added: [],
    improved: [
      'Menu de contexto único de pastas e favoritos, o mesmo na árvore e nas listas/miniaturas/painéis do Gerenciar e nos carrosséis e resultados da Homepage: Renomear, Editar, Detalhes (agora também para pastas), Copiar para…, Mover para…, Excluir, além de Baixar miniatura(s), Comparar pastas (com duas pastas selecionadas; com uma, “Comparar com outra pasta…”) e Verificar links quebrados (favoritos ou todos os de uma pasta e subpastas).',
      'Pastas de topo do Chrome mostram Renomear, Editar, Mover e Excluir desativados. O comparador aceita as duas pastas no endereço (?a=…&b=…).',
      'Nenhuma regra de copiar/mover/colar mudou nesta versão.',
    ],
    fixed: [],
  },
  {
    version: '0.18.1', date: '2026-12-10',
    added: [],
    improved: [
      'Desfaz a 0.18.0: a Homepage na nova aba anônima e o destaque laranja do modo anônimo saíram. O Chrome bloqueia a página da extensão nessa aba (ERR_BLOCKED_BY_CLIENT). O restante é idêntico à 0.17.1.',
    ],
    fixed: [],
  },
  {
    version: '0.17.1', date: '2026-12-09',
    added: [],
    improved: [
      'Popup: 24 px de espaço entre as abas e o botão “Gerenciar”.',
    ],
    fixed: [
      'Popup: a aba só se chama “Editar” quando a página atual já está nos favoritos (e então carrega o favorito salvo, com “Atualizar campo”); caso contrário as abas são “Navegar / Adicionar”. Na 0.17.0 ela se chamava “Editar” sempre.',
    ],
  },
  {
    version: '0.17.0', date: '2026-12-09',
    added: [
      'Popup › Editar: campo de URL (editável) abaixo do título; seção “Avançado” (recolhida por padrão) com Descrição e Anotações.',
      'Popup › favorito já salvo: carrega a versão salva e cada campo ganha o botão de ícone “Atualizar campo” (centro-direito nos campos de uma linha, canto inferior direito nas caixas de texto) que traz o valor atual da página; some quando já é igual. Substitui o “texto alternativo”.',
    ],
    improved: [
      'Popup 16 px mais largo (396 px).',
      'A aba do cabeçalho do popup agora se chama “Editar”.',
      'Miniatura no popup: removida a opção “Captura da aba”; “Automática” (padrão) tenta og:image e depois a captura da página.',
      'Seletor de pastas: fecha ao perder o foco (clique fora ou Tab/foco em outro campo) ou com Esc, descartando a marcação não confirmada; abre já na pasta salva, que aparece destacada (sem estar marcada) e o campo mostra a pasta onde o favorito foi salvo.',
      'Removido o texto “N favoritos já salvos desse domínio”.',
    ],
    fixed: [
      'O painel do seletor aparecia por um instante na raiz antes de ir para a pasta atual; agora abre direto no lugar certo.',
    ],
  },
  {
    version: '0.16.3', date: '2026-12-09',
    added: [],
    improved: [
      'Popup › seletor de pastas: detecção de intenção do clique. Em pasta com subpastas, o 1º clique espera 300 ms para saber se vem um 2º (usa a contagem de cliques do navegador, que respeita a velocidade de duplo clique do sistema): 2º clique = abrir (sem marcar a pasta, nem antes nem depois); sem 2º clique = marcar/desmarcar. Em pasta sem subpastas e pelo teclado a marcação é imediata, sem espera.',
      'Nenhuma pasta vem marcada ao abrir o seletor (o botão “Selecionar” só habilita depois de marcar uma). O painel continua abrindo na pasta-mãe da pasta atual.',
    ],
    fixed: [
      'O duplo clique em pasta com subpastas marcava e desmarcava a pasta (piscava) antes de abrir; agora só abre.',
    ],
  },
  {
    version: '0.16.2', date: '2026-12-09',
    added: [],
    improved: [
      'Popup › seletor de pastas refeito: um clique marca a pasta (o ícone de pasta vira uma caixa marcada) e outro clique desmarca (o ícone volta); duplo clique (ou seta →) abre uma pasta com subpastas, e em pasta sem subpastas só vale a marcação. Marcar não fecha o seletor: o destino só vale ao clicar em “Selecionar …” (Cancelar descarta). Só uma pasta fica marcada por vez; o painel abre na pasta-mãe da escolhida.',
    ],
    fixed: [
      'O seletor da 0.16.1 selecionava e fechava ao primeiro clique em pasta sem subpastas; corrigido conforme acima.',
    ],
  },
  {
    version: '0.16.1', date: '2026-12-08',
    added: [],
    improved: [
      'Novo ícone da fênix (versão redesenhada) na barra do Chrome, na página de extensões, na aba e na barra superior do app.',
      'Popup › seletor de pastas: pasta sem subpastas não abre mais; o ícone de pasta vira uma caixa de seleção e um clique já seleciona e fecha. Se a pasta escolhida não tem subpastas, o painel reabre na pasta-mãe, com a caixa marcada.',
    ],
    fixed: [],
  },
  {
    version: '0.16.0', date: '2026-12-08',
    added: [
      'Configurações › Geral › “Menu do Fenix no botão direito das páginas”: desligado, o Fenix não injeta nada no menu de contexto das páginas (adicionar aos favoritos, favoritos do site, gerenciar). Vale na hora, sem recarregar. O menu dos grupos de abas não muda.',
      'Popup › Adicionar: novo seletor de pasta (no lugar do <select>), no estilo do navegador de favoritos: mostra o caminho escolhido, abre um painel com trilha, “Voltar” e subpastas para entrar, e “Selecionar esta pasta”. Entrar numa pasta não a seleciona.',
    ],
    improved: [
      'Configurações › Processos em segundo plano: “Permitir processos em segundo plano” fica somente leitura (com aviso) enquanto houver um processo em segundo plano em andamento; só depois que ele terminar é possível desligar.',
    ],
    fixed: [
      'Desligar o segundo plano com a verificação de links rodando fazia o botão de andamento sumir sem cancelar o processo na aba. Agora a opção fica travada enquanto ele roda.',
    ],
  },
  {
    version: '0.15.1', date: '2026-12-08',
    added: [],
    improved: [
      'Novo logo (fênix) como ícone da extensão (barra do Chrome, página de extensões, aba do Fenix) e na barra superior do app.',
    ],
    fixed: [],
  },
  {
    version: '0.15.0', date: '2026-12-08',
    added: [
      'Recarregar extensão: quando a versão carregada difere da instalada, há atualização pendente ou o service worker não entende a API, aparece o botão “Recarregar” acima do cabeçalho do popup e um aviso flutuante (ícone de alerta) que abre um modal explicando o motivo, com o botão de recarregar. Depois de recarregar, a página do Fenix é reaberta.',
      'Processos em segundo plano: cada processo declara se pode rodar em segundo plano (Baixar miniaturas e Verificar links sim; Classificar recursos só na própria tela). Nova seção em Configurações › Geral › Processos em segundo plano: liga/desliga, mostrar o botão de andamento, posição dos botões flutuantes (4 cantos; empilham com o aviso de recarregar), lista dos processos que suportam e registro das execuções encerradas de forma inesperada. Com a opção desligada, sair da página ou fechar a aba avisa que o processo será finalizado.',
      'Botão de andamento: processos concluídos mostram 100% com “Remover” e “Conferir resultado” (leva à página do processo), ficam 1 minuto se não removidos; o botão só some quando não há nenhuma notificação.',
      'Baixar miniatura: modo de captura com “Esperar o site carregar” ou “Tempo fixo (timeout)”; o modal avisa quando o único site será ignorado pelas configurações (e por quê).',
      'Homepage: pastas no carrossel ganham miniatura (colagem) e menu de contexto como no Gerenciar (abrir, editar, mover, baixar miniaturas, excluir).',
    ],
    improved: [
      'Abrir favoritos: em todas as telas, exceto o popup, o clique abre em nova aba; o menu tem “nesta aba” e “janela anônima”. No popup é o contrário: clique abre na aba atual; menu com “outra aba” e “janela anônima” (a janela anônima exige permitir a extensão no modo anônimo).',
      'Popup: texto da navegação por pastas/favoritos um pouco maior que o ícone.',
      'Gerenciar: a pasta “Barra de favoritos” abre expandida.',
    ],
    fixed: [
      'Popup › Criar favorito: as subpastas do seletor de pasta apareciam fora de ordem, depois das pastas irmãs; agora ficam logo abaixo da pasta-mãe, com recuo.',
    ],
  },
  {
    version: '0.14.1', date: '2026-12-07',
    added: [],
    improved: [
      'Encontrar duplicatas: a linha inteira do favorito é clicável/selecionável (não só a caixa); sem o rótulo “Cópia N”; sem o botão “Deletar favorito” por item (use “Excluir selecionados” na barra); as cópias de cada grupo ficam do favorito mais recente para o mais antigo.',
    ],
    fixed: [
      'Encontrar duplicatas: a barra azul de seleção não respeitava o arredondamento do cartão (cantos agora arredondados também na barra e na última linha).',
    ],
  },
  {
    version: '0.14.0', date: '2026-12-07',
    added: [
      'Botão de processos em andamento (canto inferior direito): quando “Verificar links” ou “Baixar miniaturas” continuam rodando e você saiu da página/janela onde eles aparecem, um botão com o andamento abre um painel com a barra de progresso e “Abrir janela” (miniaturas) ou “Ir para a página” (links). Some sozinho ao terminar ou cancelar, e enquanto a própria janela/página do processo está na tela. Pode ser desligado em Configurações › Interface (“Botão de processos em andamento”, ligado por padrão).',
    ],
    improved: [
      'Verificações › Encontrar duplicatas: a URL não se repete mais dentro do grupo. Cada cópia mostra “Cópia N”, o título e “data — caminho da pasta” em trilha (pastas em sequência com setas, a pasta final em destaque, quebra de linha em caminhos longos e o caminho completo na dica). O botão “Manter este” virou “Deletar favorito”: exclui só aquela cópia (vai para a lixeira, com Desfazer; com a lixeira desligada pede confirmação). Seleção em lote, Mover e “Comparar lado a lado” continuam.',
    ],
    fixed: [],
  },
  {
    version: '0.13.1', date: '2026-12-07',
    added: [
      'Comando `npm run release:prepare <versão>`: sobe a versão em package.json, manifest e constants, e cria os esqueletos do changelog e do TESTES-MANUAIS.',
    ],
    improved: [
      'Sem mudança visível para o usuário: reorganização interna do código. O tipo `Settings` agora é gerado a partir do registro de opções (adicionar uma opção é um lugar só); a API do service worker foi dividida por domínio (`src/background/api/`, um arquivo por namespace); o painel do Gerenciar foi dividido (seleção, grade de miniaturas e itens em arquivos próprios).',
      'Testes e2e reduzidos ao essencial (5 specs em Chromium real, em paralelo, ~20 s no total, com perfil e cópia da extensão próprios e asserções que falham de verdade); o restante passou para testes unitários (novos testes de seleção e do InfoTip).',
    ],
    fixed: [],
  },
  {
    version: '0.13.0', date: '2026-12-06',
    added: [
      'Menu do botão direito em qualquer página: “🔖 Adicionar aos favoritos” (abre o popup com os dados da aba), “🌐 Favoritos de <domínio> (N)” (submenu com os favoritos do mesmo domínio; clicar abre o favorito) e “⚙️ Gerenciar favoritos” (abre a Homepage do Fenix).',
      'Modal de miniaturas: nova opção “Pular duplicados” (ligada por padrão). Favoritos com o mesmo endereço compartilham uma miniatura: ela é baixada uma vez e vale para todos; quem já tem não é baixado de novo. O plano e o resultado mostram quantos repetidos houve.',
      'Gerenciar › Miniaturas: pastas que só têm subpastas mostram uma colagem com a miniatura de cada subpasta (1 nível); subpastas sem favoritos diretos ficam de fora, e se nenhuma tiver, vale o ícone da pasta.',
      'Gerenciar: botão “?” ao lado do filtro explica o que ele faz.',
      'Popup: aviso “N favoritos já salvos desse domínio” e, quando a página já está salva, o formulário abre com os dados do favorito salvo, com “Usar texto alternativo” (mostra, só para leitura, o texto vindo da aba, para escolher qual versão usar) e o botão vira “Atualizar favorito”: atualiza o existente em vez de criar outro.',
      'Configurações › Dados e segurança: mostra o estado real do armazenamento (persistência, armazenamento ilimitado, uso).',
    ],
    improved: [
      'Popup refeito no desenho antigo: abas Navegar | Adicionar, busca em foco, caminho (breadcrumb) com início, “Voltar”, pastas com contagem e favoritos com ícone, título e domínio; formulário com Título, Pasta, Tags (campo com sugestões e criação), Miniatura (Automática, Captura da aba, Link da imagem, Nenhuma), Descrição e Anotações. A URL não é mais exibida e a captura da aba é a miniatura padrão (em páginas já salvas que já têm miniatura, o padrão é “Nenhuma”, para não trocá-la sem querer).',
      'Modal de miniaturas reorganizado: “Como obter a imagem” (Baixar og:image, padrão, ou Usar captura de tela), “Favoritos com miniaturas” (Atualizar miniatura) e “Ignorar” (Pular sites quebrados/redirecionados, agora ligado por padrão, e Pular duplicados). “Incluir subpastas” aparece no topo, só para pastas com subpastas.',
      'Gerenciar: a barra lateral de pastas tem a altura da própria árvore (não acompanha mais o painel); o botão de criar pasta agora diz “Nova Pasta”.',
      'Popup: o botão “Mesclar neste” saiu; no lugar, páginas já salvas são atualizadas pelo próprio formulário (a lógica de mesclar continua no código, sem tela).',
    ],
    fixed: [
      '“Pedir armazenamento persistente” não dizia nada útil: o Chrome nunca mostra pergunta para isso, ele decide sozinho e costuma negar para extensões. Agora a mensagem explica isso e que a permissão de armazenamento ilimitado (ativa) já protege os dados contra limpeza automática; o que apaga os dados é remover a extensão ou limpar os dados dela.',
      'Gerenciar: o foco/seleção de uma pasta (ou favorito) agora some ao clicar em área vazia do painel ou fora dele.',
    ],
  },
  {
    version: '0.12.0', date: '2026-12-06',
    added: [
      'Gerenciar › Miniaturas: opção “Cards por linha” (Automático ou 1 a 8), no topo da página e em Configurações › Gerenciar. Com número fixo, os cards se redimensionam com a janela; a quantidade só diminui quando os cards ficariam menores que 96 px. Textos menores em cards estreitos.',
      'Gerenciar › Miniaturas: pastas com favoritos mostram uma colagem de até 4 favoritos (os com miniatura primeiro; os sem miniatura entram como ícone sobre fundo colorido), com o ícone da pasta no canto inferior esquerdo sobre um leve degradê. Pastas que só têm outras pastas, ou vazias, mantêm o ícone da pasta. Pode ser desativada em Configurações › Gerenciar (“Prévia do conteúdo nas pastas”).',
    ],
    improved: [
      'Miniaturas com tamanho único (16:10) no Gerenciar: imagens largas, altas ou quadradas se adaptam ao quadro (recorte centralizado), então todos os cards têm a mesma altura.',
      'Sem miniatura (ou se ela falhar), o ícone do site fica centralizado no quadro sobre um fundo em degradê gerado a partir das cores do próprio ícone (cor dominante; se o ícone for cinza ou não carregar, a cor vem do domínio). Tons escuros no tema escuro e claros no tema claro.',
    ],
  },
  {
    version: '0.11.1', date: '2026-12-05',
    improved: [
      'Publicação no GitHub: o texto da release agora vem deste changelog (só a entrada da versão publicada), com a data da publicação, o resultado das verificações (tipos e testes) e o link dos testes manuais. Nenhum changelog novo é gerado.',
      'A release passa a ter um único arquivo para baixar: a build da extensão (`fenix-extension.zip`); o código-fonte não é mais anexado.',
    ],
  },
  {
    version: '0.11.0', date: '2026-12-05',
    added: [
      'Verificação de links: cada favorito ganha `status` — `working` (acessível), `broken` (inacessível, erro de conexão ou HTTP de erro), `redirect` (redireciona, mesmo que o destino esteja fora do ar) ou `not verify` (nunca analisado, ignorado na verificação ou sem conclusão, como sites que bloqueiam robôs). Cada nova verificação atualiza o status; mudar o endereço do favorito volta para `not verify`.',
      'Verificações › Arquivos › Classificador reformulado: percorre os favoritos e identifica endereços que levam direto a um arquivo (mp4, mp3, pdf, css, js…) pela extensão, pelo Content-Type e pelo Content-Disposition (funciona em endereços sem extensão). Só lê cabeçalhos. Se não houver certeza, o favorito continua como documento, sem a tag. Filtros: pular links quebrados, bloqueados e redirecionados (também em Configurações › Verificações); sites com verificação automática desativada são sempre ignorados.',
      'Verificações › Arquivos › Recursos: lista os recursos por categoria (imagens, vídeos, áudios, PDFs, documentos, CSS, JS, fontes, compactados, dados, outros) e permite “Não é recurso” (tira só a tag; o favorito e o endereço não mudam e o classificador não marca de novo).',
      'Tags › Tags do sistema: lista somente leitura com os favoritos de cada tag e “Remover tag” por favorito. Tags do sistema sempre existem (mesmo sem uso), não podem ser excluídas nem renomeadas e podem ser aplicadas ou removidas favorito a favorito (também na edição do favorito e em Tags no Gerenciar). A tag `resources` (antiga `assets`) é a primeira.',
      'Janela única “Baixar miniaturas” (pasta, favorito, edição do favorito, grupos): escolha independente entre baixar og:image (padrão) e captura de tela; atualizar miniaturas (só troca se der certo); pular sites quebrados/redirecionados; incluir subpastas (só aparece para pasta com subpastas); lista dos sites com verificação automática desativada, que são ignorados; progresso, contagem de falhas, aviso de erro e “Refazer miniaturas falhadas”. Uma falha nunca apaga a miniatura que já existia.',
      'Captura de tela reaproveita a aba já aberta com o mesmo endereço; sem aba aberta, abre uma aba nova e a fecha em seguida.',
      'Menu de contexto nos favoritos e pastas do Gerenciar (abrir, copiar endereço, detalhes, editar, mover/copiar, tags, miniaturas, excluir). “Baixar miniaturas…” no menu das pastas (árvore e lista) e “Atualizar miniatura” no menu dos favoritos, nos detalhes e na edição.',
      'Lixeira: a quantidade de itens aparece no menu e atualiza em tempo real.',
    ],
    improved: [
      'A lista de pesquisas recentes saiu da Homepage e está em Configurações › Busca › Histórico, com botão para ocultar a lista (ocultar não apaga o histórico).',
      'Gerenciar abre em miniaturas somente na primeira instalação; quem atualiza mantém a visualização escolhida.',
      'Sem “Atualizar miniaturas”, a janela baixa tudo que ainda não tem miniatura boa, inclusive as que falharam antes.',
    ],
    fixed: [
      'Atualizar miniatura com ícone de reserva ou falha de gravação não conta mais como sucesso nem troca a miniatura boa.',
      'Opção “Pular assets” agora se chama “Pular recursos”; a tag antiga `assets` e as marcas “não é asset” são migradas automaticamente para `resources`.',
    ],
  },
  {
    version: '0.10.0', date: '2026-12-05',
    added: [
      'Configurações › Permissões: mostra, para cada permissão opcional (topSites, history, tabs e acesso a todos os sites), se está concedida, para que serve, onde é usada e o que deixa de funcionar; permite conceder e remover. Lista também as permissões fixas da instalação.',
      'Configurações › Verificações: o que conta como a mesma URL nas duplicatas (http × https, www, #âncora, parâmetros de rastreamento), pular assets por padrão e permitir (ou não) a rede local na verificação de links.',
      'Aparência › Listas e cartões: mostrar ícones dos sites, tags e domínio nos cartões e o botão “Detalhes e relacionados”. Gerenciar › ordem das pastas na árvore (do Chrome, recentes, antigas, A–Z, mais itens): só a exibição, a ordem real no Chrome não muda.',
      'Suíte e2e em Chromium real (`npm run e2e`) e teste de desempenho com 20 mil favoritos. Documentos novos: README e política de privacidade.',
    ],
    improved: ['Densidade “Compacta” agora tem efeito (listas, árvore, cartões e controles mais justos).'],
    fixed: ['Opções que existiam no registro sem tela nem efeito (ícones, tags e domínio nos cartões, painel de detalhes, ordem das pastas, densidade, assets, rede local nas verificações) agora funcionam. A opção “miniaturas de pastas” foi removida: nunca teve efeito.'],
  },
  {
    version: '0.9.0', date: '2026-12-04',
    added: [
      'Popup da barra do Chrome (380 px): navegar por pastas e favoritos, busca rápida, “Gerenciar” e “Adicionar a aba atual” com título, pasta, tags sugeridas pelo domínio, descrição da página, texto selecionado como anotação e escolha da miniatura (baixar, capturar a aba ou nenhuma).',
      'Popup › “Mesclar neste”: o favorito escolhido passa a ser a página atual (título, URL e descrição da página; tags e anotações somam; pasta mantida). Favoritos do mesmo site aparecem ordenados por semelhança de URL; nada é substituído sozinho.',
      'Atalhos: Alt+Shift+A (popup), Alt+Shift+B (painel) e Alt+Shift+M (Gerenciar). Menu de contexto: “Adicionar a um grupo do Fenix” e “Atualizar link no grupo” nas abas abertas por um grupo.',
      'Sessões (opcional, precisa da permissão de abas): guarda só endereço e título, nunca janelas anônimas; Homepage oferece restaurar as abas que faltam; Verificações › Sessões salvas abre todas ou escolhidas, pula as já abertas e carrega sob demanda. Configurações › Sessões.',
      'Uma só nova aba: se já existe uma aba vazia do Fenix na janela, ela ganha o foco e a nova é fechada.',
    ],
    improved: ['Grupos: “Abrir todos” agora lembra de onde cada aba veio, para o “Atualizar link no grupo”.'],
  },
  {
    version: '0.8.0', date: '2026-12-04',
    added: [
      'Miniaturas: og:image (e twitter:image, image_src, ícones maiores primeiro), miniatura oficial de vídeos do YouTube e captura real da página (janela temporária). Imagens WebP pequenas, só no navegador, reaproveitadas entre favoritos e itens de grupo de mesma URL.',
      'Vários perfis de requisição com detecção de desafio anti-robô; ícone de reserva conta como falha (com motivo) e nunca substitui uma imagem boa; captura feita não é trocada por og. “Ver resposta” da última tentativa em Configurações › Miniaturas.',
      'Gerenciar › Miniaturas: mostra as imagens e tem “Baixar miniaturas” da pasta (vira “Cancelar miniaturas (feitas/total)”), com só og:image, capturar a tela, refazer falhas ou refazer todas. Formulário de favorito: seção Miniatura (Automática, Captura, Link da imagem, Nenhuma/Remover).',
      'Carrosséis da Homepage: opção “Miniaturas nos cartões”.',
      'Configurações › Miniaturas: tamanho, qualidade, simultâneos, espera da captura, limite de armazenamento (descarta as mais antigas), domínios sem miniatura, rede local; remover só ícone e falhas, por domínio ou todas.',
      'Grupos de sites: criar, editar (nome e cor), duplicar, excluir; colagem de miniaturas; adicionar abas abertas (permissão tabs pedida por clique) ou favoritos, com os já presentes travados; abrir todos ou selecionados; baixar miniaturas do grupo.',
    ],
  },
  {
    version: '0.7.0', date: '2026-12-04',
    added: [
      'Verificações (menu lateral): Duplicatas, Entre duas pastas, Verificar links quebrados e Classificador de arquivos.',
      'Duplicatas por URL idêntica, normalizada (protocolo, www, #, rastreamento — conforme Configurações), mesmo domínio ou URL semelhante (com %). Manter um e excluir os demais, mesclar metadados (nada é descartado: descrições diferentes viram anotação), mover, comparar lado a lado, ordenar grupos. Exclusões vão para a lixeira, com Desfazer.',
      'Entre duas pastas: só em A, só em B ou nas duas; equivalentes, idênticos ou mesma página; subpastas opcionais; copiar/mover para a outra pasta, excluir repetidos, copiar URLs e exportar CSV. “Comparar com outra pasta…” no clique-direito da pasta.',
      'Verificador de links sem cookies: HEAD → GET → nova tentativa → no-cors → https, registrando qual tentativa deu o resultado. Estados: funcionando, redirecionado, quebrado, erro do servidor, inacessível e “bloqueou a verificação” (403/429/Cloudflare/AWS WAF não contam como quebrado). Filtros, Detalhes, menu de contexto, reverificar, usar URL final, ignorar e excluir.',
      'Favoritos/pastas “não verificar automaticamente”, assets e endereços da rede local nunca geram requisição (“Pular excluídos” pode ser desligado por execução). Pede a permissão de acesso a sites só ao verificar.',
      'Classificador: sugere arquivos (imagem, PDF, vídeo…) por extensão e Content-Type, adiciona o marcador de sistema “assets”, “Não é asset” e “Não verificar automaticamente” em lote.',
    ],
  },
  {
    version: '0.6.1', date: '2026-12-03',
    improved: [
      'Importar agora cria, por padrão, uma pasta nova “Importados em …” (como o Chrome) e não toca no que você já tem. O modo “Mesclar nas pastas existentes” continua disponível, com as estratégias para duplicatas.',
      'A ordem do arquivo é respeitada: pastas e favoritos misturados entram na mesma ordem em que estavam.',
      'Desfazer importação (aviso após importar e cartão em Importar e exportar): vale enquanto você não criar, editar, mover ou excluir nada nos favoritos; depois disso o registro e o backup de segurança são descartados. No modo mesclar, o backup é feito antes e o desfazer restaura o que foi alterado.',
      'Mesclar/Atualizar não contam como alterados os favoritos que já estavam iguais.',
      'O botão de limpar do campo de busca passou a se chamar “Limpar campo” (e “Limpar busca” fica no cabeçalho dos resultados).',
    ],
  },
  {
    version: '0.6.0', date: '2026-12-03',
    added: [
      'Configurações › Importar e exportar: backup completo (JSON), favoritos em HTML (Netscape, com tags e anotações do Fenix em comentários) e arquivo de configurações.',
      'Importação com resumo antes de executar, relatório de erros/avisos, escolha das pastas e do destino, e estratégias para duplicatas (mesma URL na mesma pasta): Ignorar, Mesclar, Atualizar ou Importar tudo. Importar nunca apaga nada.',
      'Importar configurações valida opção por opção, pede confirmação dos impactos (lixeira, retenção, carrosséis…), preserva opções desconhecidas e não toca em favoritos.',
      'Configurações › Backups: backup automático diário (padrão ligado, guarda 30), criar agora, verificar integridade, baixar, restaurar e excluir. Importar cria antes um backup de segurança.',
      'Arquivos exportados pelo Fenix continuam importáveis nas próximas versões: fixtures congeladas por formato nos testes.',
    ],
  },
  {
    version: '0.5.1', date: '2026-12-03',
    improved: [
      'A busca agora é só da Homepage: o item “Busca” saiu do menu (/ e Ctrl+K levam à Homepage e focam o campo).',
      'Resultados da pesquisa em grade de cartões (favicon, título, domínio · pasta), com as mesmas ações dos carrosséis.',
      'Cartões dos carrosséis mais altos e centralizados; o layout “lado a lado” quebra o texto em linhas e não estoura mais o cartão.',
      '“Ocultar” e “Remover carrossel” saíram de “Opções da pasta” e ficam no menu principal.',
    ],
    added: ['Configurações › Homepage › Fundo dos carrosséis: opacidade (0% = sem fundo, padrão) e desfoque, com restaurar padrão.'],
  },
  {
    version: '0.5.0', date: '2026-12-02',
    added: [
      'Homepage: campo de pesquisa central (a busca agora vive aqui; a página Busca e os atalhos / e Ctrl+K continuam), que sobe e esconde o resto ao pesquisar. Opacidade e desfoque configuráveis, com “Restaurar padrão”.',
      'Mais visitados: até 16 sites (8 por linha, centralizados), ocultar com Desfazer e mostrar todos de novo; permissão “topSites” pedida por clique.',
      'Carrosséis de pastas: adicionar, alterar pasta, ocultar/mostrar, remover e reordenar arrastando; layouts confortável, compacto e lado a lado; itens visíveis (0–12), ordenação (inclui prioridade do domínio), “Ver todos” e “+ Favorito”.',
      'Cartões com abrir (própria aba; Ctrl nova aba; Shift/botão do meio segundo plano), editar, mover, excluir, detalhes, seleção em lote (mover, tags, excluir) e arrastar entre carrosséis (Ctrl copia). “Ver local do favorito” abre a pasta no Gerenciar.',
      'Imagem de fundo opcional (só neste dispositivo, não entra em backups) com opacidade configurável.',
      'Configurações › Homepage e prioridade de domínios.',
    ],
    improved: ['Menus em portal (nunca cortados), com submenus e rolagem.'],
  },
  {
    version: '0.4.0', date: '2026-12-02',
    added: [
      'Página Busca (atalho / ou Ctrl+K em qualquer página): busca automática com 3+ caracteres (ou Enter), vários termos (E), sem diferenciar maiúsculas ou acentos.',
      'Filtros combináveis: tag:, pasta:/folder:, dominio:/domain:, recente: — com aviso quando a tag ou pasta não existe e ajuda da sintaxe (botão ?).',
      'Pesquisas recentes (opcional), com remover e limpar.',
      ':h busca no histórico do Chrome (permissão opcional pedida na hora; ↑ ↓ Enter; Ctrl/Shift+Enter abre em segundo plano; ordenação configurável); :g e :d pesquisam no Google e no DuckDuckGo em nova aba.',
      'Resultados da busca permitem abrir, editar, mover, copiar, selecionar, excluir e arrastar sem sair da página.',
      'Detalhes do favorito (botão ⓘ) com todos os campos e favoritos relacionados (mesmo domínio e/ou tags em comum).',
      'Configurações › Busca: pesquisas recentes, máximo de resultados, histórico (ligar e ordenar) e critérios de relacionados.',
      'Nos painéis do Gerenciar, “Busca” como local agora aceita a mesma sintaxe.',
    ],
  },
  {
    version: '0.3.1', date: '2026-12-02',
    added: ['Botão Voltar (e Subir um nível) em cada painel e em cada aba de local; Shift+Backspace também volta.', 'Árvore de pastas do Gerenciar recolhível como no VS Code (começa recolhida e expande até a pasta aberta).'],
    fixed: ['A contagem de favoritos de pastas agora inclui as subpastas em qualquer profundidade.'],
  },
  {
    version: '0.3.0', date: '2026-12-02',
    added: [
      'Gerenciar com três modos: Lista, Miniaturas e Reorganizar (opção em Configurações › Gerenciar).',
      'Reorganizar: dois painéis lado a lado, cada um com abas de local (pasta, tag ou busca), caminho clicável e filtro próprio.',
      'Arrastar e soltar em todo o Gerenciar: arrastar move, Ctrl (ou Alt) copia; reordenar dentro da pasta; soltar em pasta, aba ou painel; pastas inteiras e seleção múltipla.',
      'Teclado: setas, Enter, Espaço, Backspace/Alt+↑ (subir), Delete, Ctrl+A; F5 copia e F6 move para o outro painel (também há botões).',
      'Copiar favoritos e pastas (subárvore) com tags, anotações e “não verificar”; cópia na mesma pasta é numerada. “Desfazer” em mover e copiar, inclusive restaurando a ordem.',
      'Seleção ganha “Copiar para…”; a barra de ações fica sempre visível (sem empurrar as linhas).',
    ],
    fixed: ['Cancelar um arraste (Esc ou soltar fora) limpa todos os destaques.'],
  },
  {
    version: '0.2.0', date: '2026-12-01',
    added: [
      'Sincronização completa com os favoritos do Chrome nos dois sentidos, sem laços: criar, editar, mover e excluir aqui reflete no Chrome e vice-versa.',
      'Gerenciar agora edita: novo favorito/pasta, editar, mover (“Mover para…”), excluir, seleção múltipla com mover, tags e excluir em lote.',
      'Lixeira: exclusões (aqui ou no Chrome) ficam guardadas e podem ser restauradas; botão “Desfazer” após excluir ou mover.',
      'Página de Tags (criar, editar, cor, excluir, contagem).',
      'Propriedade “Não verificar automaticamente” em favoritos e pastas (vale para tudo dentro da pasta).',
      'Configurações: Sincronização (ação ao excluir no Chrome, conferência periódica, sincronizar agora) e Lixeira (ligar, retenção em dias).',
      'Banco passa para a versão 2 (migração automática, dados preservados).',
    ],
  },
  {
    version: '0.1.0', date: '2026-11-30',
    added: [
      'Fundação do Fenix: manifesto MV3, banco IndexedDB próprio, sistema de design (temas escuro/claro/sistema) e casca da interface.',
      'Proteção contra perda de dados desde a primeira versão: marcador fora do banco, estados do armazenamento e tela de decisão. Nada é recriado ou apagado sozinho.',
      'Leitura inicial dos favoritos do Chrome, sem duplicar registros ao rodar de novo.',
      'Registro de opções: padrões e validação saem da mesma tabela (uma opção nova não pode ficar sem validação).',
    ],
  },
];
