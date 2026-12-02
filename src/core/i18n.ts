/** Catálogo de textos (pt-BR). Mantê-los aqui permite traduzir depois sem caçar strings pela interface. */
const PT = {
  'nav.home': 'Homepage', 'nav.search': 'Busca', 'nav.manager': 'Gerenciar', 'nav.tags': 'Tags', 'nav.checks': 'Verificações',
  'nav.groups': 'Grupos', 'nav.trash': 'Lixeira', 'nav.settings': 'Configurações',
  'common.cancel': 'Cancelar', 'common.close': 'Fechar', 'common.retry': 'Tentar de novo', 'common.loading': 'Carregando…',
  'soon.title': 'Em desenvolvimento', 'soon.body': 'Esta área chega na fase {phase} do roteiro.',
} as const;
export type MsgKey = keyof typeof PT;
export function t(key: MsgKey, vars?: Record<string, string | number>): string {
  let s: string = PT[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
export function plural(n: number, one: string, many: string): string { return `${n} ${n === 1 ? one : many}`; }
