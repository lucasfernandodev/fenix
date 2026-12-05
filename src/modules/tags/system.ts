import type { Tag } from '@/core/types';

/** Tags do sistema: existem sempre, são somente leitura (sem excluir/renomear) e a aplicação a favoritos é opcional. */
export interface SystemTagDef { key: NonNullable<Tag['system']>; name: string; color: string; description: string }
export const SYSTEM_TAGS: readonly SystemTagDef[] = [
  { key: 'resources', name: 'resources', color: '#8b8b8b', description: 'Endereços que levam direto a um arquivo (imagem, vídeo, PDF, CSS, JS…), aplicada pelo Classificador. Favoritos com esta tag não são verificados automaticamente enquanto “Pular recursos” estiver ligado.' },
];
export const SYSTEM_TAG_NAMES: ReadonlySet<string> = new Set(SYSTEM_TAGS.map((t) => t.name));
