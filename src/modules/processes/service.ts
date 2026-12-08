import { AppError } from '@/core/errors';
import type { Settings } from '../settings/registry';
import { endsOnLeave, PROCESSES, processDef, type ProcessId } from './registry';

export interface JobLike { running: boolean; done: number; total: number; startedAt: number; finishedAt?: number; cancelled?: boolean }
export interface ProcessSource { status(): JobLike; cancel(): void }
export interface ProcessState { id: ProcessId; label: string; background: boolean; running: boolean; done: number; total: number; startedAt: number; finishedAt?: number; cancelled?: boolean }
export interface ProcessLogEntry { id: string; at: number; process: ProcessId; label: string; kind: 'interrupted' | 'left'; message: string; done: number; total: number }
export interface Kv { get<V = unknown>(key: string): Promise<V | undefined>; put(key: string, value: unknown): Promise<void> }
interface Marker { instance: string; startedAt: number; done: number; total: number }

const LOG_KEY = 'processLog';
export const LOG_MAX = 50;
const markerKey = (id: ProcessId): string => `processRun:${id}`;

/**
 * Visão única dos processos longos (miniaturas, links, classificador): estado, cancelamento e registro de execuções
 * encerradas de forma inesperada. O worker é efêmero: enquanto um processo roda gravamos um marcador com o progresso;
 * se, numa nova vida do worker, o marcador pertence a OUTRA instância, o processo foi morto no meio (vira uma linha no registro).
 */
export class ProcessService {
  readonly instance: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private d: { settings: () => Promise<Settings>; now: () => number; sources: Record<ProcessId, ProcessSource>; kv: Kv; instance?: string; watchMs?: number }) {
    this.instance = d.instance ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  private async record(e: Omit<ProcessLogEntry, 'id' | 'at' | 'label'>): Promise<void> {
    if (!(await this.d.settings()).processes.log) return;
    const log = await this.log();
    const entry: ProcessLogEntry = { ...e, id: `${this.d.now()}-${log.length}-${e.process}`, at: this.d.now(), label: processDef(e.process)?.label ?? e.process };
    await this.d.kv.put(LOG_KEY, [entry, ...log].slice(0, LOG_MAX));
  }

  /** Atualiza os marcadores e registra o que ficou pelo caminho. Barato: chamado a cada consulta e quando o worker acorda. */
  async sync(): Promise<void> {
    for (const def of PROCESSES) {
      const s = this.d.sources[def.id].status();
      const m = await this.d.kv.get<Marker | null>(markerKey(def.id));
      if (m && m.instance !== this.instance) {
        await this.record({ process: def.id, kind: 'interrupted', done: m.done, total: m.total, message: `Foi encerrado de forma inesperada com ${m.done} de ${m.total} concluídos (provavelmente o navegador parou o serviço em segundo plano). Nada foi desfeito; é só iniciar de novo.` });
        await this.d.kv.put(markerKey(def.id), null);
      }
      const cur = m && m.instance === this.instance ? m : null;
      if (s.running) { if (!cur || cur.done !== s.done || cur.total !== s.total) await this.d.kv.put(markerKey(def.id), { instance: this.instance, startedAt: s.startedAt, done: s.done, total: s.total } satisfies Marker); }
      else if (cur) await this.d.kv.put(markerKey(def.id), null); // terminou (ou foi cancelado) normalmente
    }
  }

  /** Enquanto algo roda, grava o progresso a cada poucos segundos (mesmo sem nenhuma página consultando). */
  watch(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.sync().catch(() => undefined);
      if (!PROCESSES.some((p) => this.d.sources[p.id].status().running)) { if (this.timer) clearInterval(this.timer); this.timer = null; }
    }, this.d.watchMs ?? 2000);
  }

  async status(): Promise<ProcessState[]> {
    await this.sync();
    return PROCESSES.map((def) => { const s = this.d.sources[def.id].status(); return { id: def.id, label: def.label, background: def.background, running: s.running, done: s.done, total: s.total, startedAt: s.startedAt, finishedAt: s.finishedAt, cancelled: s.cancelled }; });
  }

  cancel(id: string): void {
    const def = processDef(String(id)); if (!def) throw new AppError('NOT_FOUND', 'Processo desconhecido.');
    this.d.sources[def.id].cancel();
  }

  /** O usuário saiu (fechou a aba ou a janela) e não há mais nenhuma tela dele aberta: encerra o que não pode continuar sozinho. */
  async onLeft(): Promise<ProcessId[]> {
    const on = (await this.d.settings()).processes.background; const ended: ProcessId[] = [];
    for (const def of PROCESSES) {
      const s = this.d.sources[def.id].status();
      if (!s.running || !endsOnLeave(def, on)) continue;
      this.d.sources[def.id].cancel(); ended.push(def.id);
      await this.record({ process: def.id, kind: 'left', done: s.done, total: s.total, message: `Encerrado ao sair da página, com ${s.done} de ${s.total} concluídos (${def.background ? 'processos em segundo plano estão desligados' : 'este processo não roda em segundo plano'}).` });
    }
    return ended;
  }
  /** Registro de uma saída que a própria interface provocou (navegar para outra página confirmando o aviso). */
  async noteLeft(id: string): Promise<void> {
    const def = processDef(String(id)); if (!def) return;
    const s = this.d.sources[def.id].status();
    await this.record({ process: def.id, kind: 'left', done: s.done, total: s.total, message: `Encerrado ao sair da página, com ${s.done} de ${s.total} concluídos.` });
  }

  async log(): Promise<ProcessLogEntry[]> { const v = await this.d.kv.get<ProcessLogEntry[]>(LOG_KEY); return Array.isArray(v) ? v : []; }
  async clearLog(): Promise<void> { await this.d.kv.put(LOG_KEY, []); }
}
