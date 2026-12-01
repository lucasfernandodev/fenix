import { BLOCKING, type Counts, type DbProbe, type InitMarker, type StorageAction, type StorageState, type StorageStatus } from './types';
import type { StorageReason } from '@/database/db';

export const isEmptyCounts = (c: Counts): boolean => c.bookmarks === 0 && c.folders === 0 && c.tags === 0;

export interface DecideInput {
  marker: InitMarker | null;
  /** Presente quando a abertura falhou. */
  failure?: { reason: StorageReason; message: string };
  probe?: DbProbe;
}

/** Função pura: nunca interpreta "vazio" como instalação nova quando há evidência de dados anteriores. */
export function decideState(i: DecideInput): StorageState {
  const hadData = !!i.marker?.hadData && !i.marker.allowCreate;
  if (i.failure) {
    switch (i.failure.reason) {
      case 'create-refused': return 'missing-with-history';
      case 'newer-schema': return 'newer-schema';
      case 'migration-failed': return 'migration-failed';
      case 'quota': return 'quota';
      default: return 'unreadable';
    }
  }
  const p = i.probe;
  if (!p) return 'unreadable';
  if (!p.existed) return hadData ? 'missing-with-history' : 'new-install';
  if (p.missingStores.length || p.missingIndexes.length) return 'schema-inconsistent';
  if (isEmptyCounts(p.counts) && hadData) return 'empty-unexpected';
  return 'healthy';
}

const TEXTS: Record<StorageState, { title: string; message: string; actions: StorageAction[] }> = {
  'new-install': { title: 'Instalação nova', message: 'Nenhum dado anterior foi encontrado.', actions: [] },
  healthy: { title: 'Armazenamento íntegro', message: 'O banco foi aberto e confere com o último registro.', actions: [] },
  'empty-unexpected': {
    title: 'O banco está vazio, mas já teve dados',
    message: 'Havia dados nesta instalação e agora o banco não tem nenhum. O Fenix não vai recriar nem sobrescrever nada sozinho. Se você tem um backup em arquivo, restaure-o depois de continuar. Se isto for esperado, confirme para seguir com dados vazios.',
    actions: ['retry', 'accept-empty'],
  },
  'missing-with-history': {
    title: 'O banco de dados não foi encontrado',
    message: 'Existem sinais de que o Fenix já guardou dados aqui, mas o banco sumiu. Nada foi criado para não esconder o problema. Tente de novo (o navegador pode ter falhado ao abrir) ou, se os dados realmente foram perdidos, confirme para começar vazio e restaure um backup em arquivo.',
    actions: ['retry', 'accept-empty'],
  },
  'schema-inconsistent': { title: 'Estrutura do banco inesperada', message: 'Faltam tabelas ou índices esperados. Nenhuma alteração foi feita. Baixe o diagnóstico e tente de novo; não apague os dados.', actions: ['retry'] },
  'newer-schema': { title: 'Dados de uma versão mais nova', message: 'O banco foi gravado por uma versão mais nova do Fenix. Atualize a extensão; nada foi alterado.', actions: ['retry'] },
  'migration-failed': { title: 'A migração do banco falhou', message: 'Seus dados continuam na versão anterior, sem alterações. Baixe o diagnóstico e tente de novo.', actions: ['retry'] },
  quota: { title: 'Sem espaço para gravar', message: 'O navegador recusou a gravação por falta de espaço. Libere espaço e tente de novo.', actions: ['retry'] },
  unreadable: { title: 'Não foi possível ler o banco', message: 'A abertura falhou. Os dados não foram tocados. Tente de novo; se persistir, baixe o diagnóstico.', actions: ['retry'] },
};

export function status(state: StorageState, counts?: Counts, detail?: string): StorageStatus {
  const t = TEXTS[state];
  return { state, blocking: BLOCKING.has(state), title: t.title, message: detail ? `${t.message} (${detail})` : t.message, actions: t.actions, counts };
}
