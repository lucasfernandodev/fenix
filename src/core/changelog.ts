export interface ChangelogEntry { version: string; date: string; added?: string[]; improved?: string[]; fixed?: string[] }

export const CHANGELOG: ChangelogEntry[] = [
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
