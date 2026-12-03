import { SETTINGS_FORMAT, SETTINGS_FORMAT_VERSION } from '@/core/constants';
import { BY_KEY, OPTIONS, cleanOption, safeKey, type Settings } from '@/modules/settings/registry';
import { cmpVersion, emptyReport, type Report } from './types';

const getPath = (o: unknown, key: string): unknown => { const [m, k] = key.split('.'); return ((o as Record<string, Record<string, unknown>>)?.[m] ?? {})[k]; };

/** Remove opções locais ao dispositivo (fundo da Homepage etc.): nunca saem em arquivos. */
export function stripLocal(s: Settings): Record<string, unknown> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const d of OPTIONS) { if (d.local) continue; const [m, k] = d.key.split('.'); (out[m] ??= {})[k] = structuredClone(getPath(s, d.key)); }
  return out;
}
const MODULES = (): string[] => [...new Set(OPTIONS.filter((d) => !d.local).map((d) => d.key.split('.')[0]))];

/** Arquivo de configurações: chaves planas, independentes da ordem. `unknown` = opções de versões futuras preservadas e reexportadas. */
export function buildSettingsFile(s: Settings, version: string, now: number, unknown: Record<string, unknown> = {}): Record<string, unknown> {
  const settings: Record<string, unknown> = {};
  for (const d of OPTIONS) if (!d.local) settings[d.key] = structuredClone(getPath(s, d.key));
  for (const [k, v] of Object.entries(unknown)) if (!(k in settings) && safeKey(k)) settings[k] = v;
  return { format: SETTINGS_FORMAT, formatVersion: SETTINGS_FORMAT_VERSION, extension: { name: 'Fenix', version }, exportedAt: new Date(now).toISOString(), categories: { modules: MODULES() }, modules: MODULES(), settings };
}

export type EntryStatus = 'valid' | 'invalid' | 'unknown' | 'local' | 'rejected';
export interface SettingsEntry { key: string; status: EntryStatus; value?: unknown; current?: unknown; changed?: boolean }
export interface SettingsPlan { report: Report; entries: SettingsEntry[]; missing: string[]; impacts: Array<{ key: string; message: string }> }

function impactOf(key: string, next: unknown, cur: unknown): string | null {
  if (JSON.stringify(next) === JSON.stringify(cur)) return null;
  if (key === 'backup.keepCount' && typeof next === 'number' && typeof cur === 'number' && next < cur) return `Guardar menos backups (${cur} → ${next}) pode apagar backups antigos.`;
  if (key === 'trash.retentionDays' && typeof next === 'number' && typeof cur === 'number' && next < cur) return `Reduzir a retenção da lixeira (${cur} → ${next} dias) pode esvaziar itens já guardados.`;
  if (key === 'trash.enabled' && next === false) return 'Desligar a lixeira faz as próximas exclusões serem definitivas.';
  if (key === 'sync.onNativeDelete' && next === 'remove') return 'Exclusões feitas no Chrome passarão a remover o favorito sem guardar na lixeira.';
  if (key === 'carousels.items' && Array.isArray(cur) && cur.length) return 'Seus carrosséis atuais serão substituídos pelos do arquivo.';
  const def = BY_KEY.get(key);
  if (def?.needsPermission && next === true) return `Esta opção precisa da permissão “${def.needsPermission}” do Chrome.`;
  return null;
}

/** Relatório SEM aplicar nada. Cada opção é validada sozinha: inválidas não impedem as válidas. */
export function planSettings(text: string, current: Settings, currentVersion: string): SettingsPlan {
  const report = emptyReport(); const plan: SettingsPlan = { report, entries: [], missing: [], impacts: [] };
  let root: Record<string, unknown> | null;
  try { const j = JSON.parse(text); root = j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { root = null; }
  if (!root) { report.errors.push('O arquivo não é um JSON válido.'); return plan; }
  if (root.format !== SETTINGS_FORMAT) { report.errors.push('Este arquivo não é de configurações do Fenix.'); return plan; }
  const fv = root.formatVersion;
  if (typeof fv !== 'number' || !Number.isInteger(fv) || fv < 1) { report.errors.push('Versão do formato ausente ou inválida.'); return plan; }
  if (fv > SETTINGS_FORMAT_VERSION) { report.errors.push(`Formato de configurações mais novo (${fv}) que o suportado (${SETTINGS_FORMAT_VERSION}). Atualize o Fenix.`); return plan; }
  const extV = (root.extension as { version?: unknown } | undefined)?.version;
  if (typeof extV === 'string' && cmpVersion(extV, currentVersion) > 0) { report.partial = true; report.warnings.push(`Arquivo de uma versão mais nova do Fenix (${extV}): só as opções conhecidas serão aplicadas.`); }
  const raw = root.settings && typeof root.settings === 'object' && !Array.isArray(root.settings) ? (root.settings as Record<string, unknown>) : null;
  if (!raw) { report.errors.push('O arquivo não tem a seção "settings".'); return plan; }
  const seen = new Set<string>();
  for (const key of Object.keys(raw)) {
    if (!safeKey(key)) { plan.entries.push({ key, status: 'rejected' }); report.dropped++; continue; }
    const def = BY_KEY.get(key);
    if (!def) { plan.entries.push({ key, status: 'unknown', value: raw[key] }); continue; }
    seen.add(key);
    if (def.local) { plan.entries.push({ key, status: 'local' }); continue; }
    const v = cleanOption(def, raw[key]); const cur = getPath(current, key);
    if (v === undefined) { plan.entries.push({ key, status: 'invalid', current: cur }); continue; }
    plan.entries.push({ key, status: 'valid', value: v, current: cur, changed: JSON.stringify(v) !== JSON.stringify(cur) });
    const imp = impactOf(key, v, cur); if (imp) plan.impacts.push({ key, message: imp });
  }
  plan.missing = OPTIONS.filter((d) => !d.local && !seen.has(d.key)).map((d) => d.key);
  const bad = plan.entries.filter((e) => e.status === 'invalid' || e.status === 'rejected').length;
  if (bad) report.warnings.push(`${bad} opção(ões) inválida(s) serão ignoradas.`);
  const unk = plan.entries.filter((e) => e.status === 'unknown').length;
  if (unk) report.warnings.push(`${unk} opção(ões) desconhecida(s) não serão aplicadas (ficam guardadas e voltam na exportação).`);
  return plan;
}

/** Resultado final: parte do estado atual, aplica só as válidas; ausentes mantêm o valor atual ou voltam ao padrão. Um único objeto para um único `put`. */
export function settingsPatch(plan: SettingsPlan, missing: 'keep' | 'default'): Record<string, Record<string, unknown>> {
  const patch: Record<string, Record<string, unknown>> = {};
  const put = (k: string, v: unknown) => { const [m, o] = k.split('.'); (patch[m] ??= {})[o] = v; };
  for (const e of plan.entries) if (e.status === 'valid') put(e.key, e.value);
  if (missing === 'default') for (const k of plan.missing) put(k, structuredClone(BY_KEY.get(k)?.default));
  return patch;
}
