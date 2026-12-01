export interface ChangelogEntry { version: string; date: string; added?: string[]; improved?: string[]; fixed?: string[] }

export const CHANGELOG: ChangelogEntry[] = [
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
