/** Versões que a interface consegue comparar para saber se a extensão precisa ser recarregada. */
export interface ExtVersions {
  /** Versão do código desta página (embutida no pacote). */
  bundle: string;
  /** Versão do manifesto que o navegador carregou (só muda ao recarregar a extensão). */
  manifest: string;
  /** Versão do serviço em segundo plano, se respondeu. */
  worker?: string | null;
  /** Atualização já baixada, esperando o navegador aplicar (`runtime.onUpdateAvailable`). */
  pending?: string | null;
  /** O serviço recusou um método que esta página usa: versões incompatíveis. */
  apiMismatch?: boolean;
}
export type ReloadReason = 'update-pending' | 'new-version' | 'incompatible';
export interface ReloadState { needed: boolean; reason?: ReloadReason; title: string; text: string }

/** Decide se é preciso recarregar a extensão e explica por quê (em ordem: atualização pendente, nova versão, incompatibilidade). */
export function reloadState(v: ExtVersions): ReloadState {
  if (v.pending && v.pending !== v.manifest) return { needed: true, reason: 'update-pending', title: `Nova versão ${v.pending} disponível`, text: `O navegador já baixou a versão ${v.pending} (em uso: ${v.manifest}). Recarregue a extensão para usá-la.` };
  if (v.bundle !== v.manifest) return { needed: true, reason: 'new-version', title: `Nova versão ${v.bundle} detectada`, text: `Os arquivos da extensão são da versão ${v.bundle}, mas o navegador ainda está com a ${v.manifest}. Recarregue a extensão para terminar a atualização.` };
  if (v.apiMismatch || (v.worker && v.worker !== v.bundle)) return { needed: true, reason: 'incompatible', title: 'Versões incompatíveis', text: `Esta página é da versão ${v.bundle}${v.worker ? ` e o serviço em segundo plano é da ${v.worker}` : ', mas o serviço em segundo plano não reconhece o que ela pede'}. Recarregue a extensão para que as duas partes fiquem na mesma versão.` };
  return { needed: false, title: '', text: '' };
}
