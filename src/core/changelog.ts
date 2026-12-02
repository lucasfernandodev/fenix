export interface ChangelogEntry { version: string; date: string; added?: string[]; improved?: string[]; fixed?: string[] }

export const CHANGELOG: ChangelogEntry[] = [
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
