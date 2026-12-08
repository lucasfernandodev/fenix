/**
 * Processos longos iniciados pelo usuário. FONTE ÚNICA do sinalizador `background`:
 *  - `background: true`  → pode seguir rodando depois que o usuário fecha a janela ou sai da página (se `processes.background` estiver ligado);
 *  - `background: false` → só vale enquanto o usuário está na tela dele: sair da página ou fechar a aba encerra o processo (com aviso).
 */
export type ProcessId = 'thumbs' | 'links' | 'classifier';
export interface ProcessDef { id: ProcessId; label: string; background: boolean; /** Onde o usuário acompanha. */ where: string }

export const PROCESSES: readonly ProcessDef[] = [
  { id: 'thumbs', label: 'Baixar miniaturas', background: true, where: 'janela “Baixar miniaturas”' },
  { id: 'links', label: 'Verificar links quebrados', background: true, where: 'Verificações › Links' },
  { id: 'classifier', label: 'Classificar recursos', background: false, where: 'Verificações › Classificador' },
];
export const processDef = (id: string): ProcessDef | undefined => PROCESSES.find((p) => p.id === id);

/** Este processo, agora, precisa terminar quando o usuário sair? (opção desligada OU processo que não suporta segundo plano) */
export const endsOnLeave = (def: { background: boolean }, backgroundOn: boolean): boolean => !def.background || !backgroundOn;
