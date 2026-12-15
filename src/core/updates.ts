/** Atualização automática pelo GitHub Pages (0.28.0): textos e decisões puras, sem chamar o navegador. */
export const UPDATE_URL = 'https://lucasfernandodev.github.io/fenix/updates/updates.xml';

export type InstallType = 'admin' | 'development' | 'normal' | 'sideload' | 'other';
export interface InstallInfo { label: string; detail: string; auto: boolean }

/** O que o `management.getSelf().installType` significa para as atualizações. */
export function describeInstall(t: string | undefined, updateUrl: string | undefined): InstallInfo {
  const hasUrl = !!updateUrl;
  switch (t) {
    case 'development': return { label: 'Pasta descompactada (modo do desenvolvedor)', detail: 'O Chrome não atualiza extensões carregadas assim, mesmo com endereço de atualização. Para receber atualizações, instale pelo .crx (README › Atualização automática).', auto: false };
    case 'admin': return { label: 'Instalada por política', detail: hasUrl ? 'O Chrome consulta o endereço de atualização sozinho, a cada poucas horas.' : 'A política não informou endereço de atualização.', auto: hasUrl };
    case 'normal': return { label: 'Instalada pelo navegador', detail: hasUrl ? 'O Chrome consulta o endereço de atualização sozinho, a cada poucas horas.' : 'Sem endereço de atualização.', auto: hasUrl };
    case 'sideload': return { label: 'Instalada por fora do navegador (sideload)', detail: hasUrl ? 'O Chrome consulta o endereço de atualização sozinho, a cada poucas horas.' : 'Sem endereço de atualização.', auto: hasUrl };
    default: return { label: 'Origem desconhecida', detail: hasUrl ? 'Há endereço de atualização.' : 'Sem endereço de atualização.', auto: hasUrl };
  }
}

export type CheckStatus = 'update_available' | 'no_update' | 'throttled' | 'error';
export interface CheckResult { status: CheckStatus; version?: string; at: number; error?: string }
export interface Applied { from: string; to: string; at: number }

/** Mensagem da verificação (a versão instalada é a do manifesto). */
export function describeCheck(r: CheckResult, installed: string): { tone: 'ok' | 'warn' | 'info' | 'bad'; text: string } {
  switch (r.status) {
    case 'no_update': return { tone: 'ok', text: `Você está na versão mais recente (${installed}).` };
    case 'update_available': return { tone: 'info', text: r.version && r.version !== installed ? `A versão ${r.version} está disponível. O Chrome está baixando; quando terminar, instale e recarregue abaixo.` : 'Há uma atualização disponível. O Chrome está baixando; quando terminar, instale e recarregue abaixo.' };
    case 'throttled': return { tone: 'warn', text: 'O Chrome limita verificações muito seguidas. Tente de novo em alguns minutos.' };
    default: return { tone: 'bad', text: `Não foi possível verificar${r.error ? `: ${r.error}` : '.'}` };
  }
}

/** Compara versões `x.y.z`; >0 se a é mais nova. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0), pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}

/** Registro a gravar quando o navegador atualiza a extensão (`runtime.onInstalled` com reason `update`). */
export const appliedRecord = (d: { reason: string; previousVersion?: string }, current: string, now: number): Applied | null =>
  d.reason === 'update' && d.previousVersion && d.previousVersion !== current ? { from: d.previousVersion, to: current, at: now } : null;

export const CHECK_KEY = 'fenix:update-check';
export const APPLIED_KEY = 'fenix:last-update';

/** Só aceita o formato esperado do que veio do armazenamento. */
export const parseCheck = (v: unknown): CheckResult | null => {
  const o = v as Partial<CheckResult> | null;
  return o && typeof o.at === 'number' && (['update_available', 'no_update', 'throttled', 'error'] as string[]).includes(o.status as string) ? { status: o.status as CheckStatus, at: o.at, version: typeof o.version === 'string' ? o.version : undefined, error: typeof o.error === 'string' ? o.error : undefined } : null;
};
export const parseApplied = (v: unknown): Applied | null => {
  const o = v as Partial<Applied> | null;
  return o && typeof o.from === 'string' && typeof o.to === 'string' && typeof o.at === 'number' ? { from: o.from, to: o.to, at: o.at } : null;
};
