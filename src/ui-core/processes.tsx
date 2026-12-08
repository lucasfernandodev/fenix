import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './client';
import { useApp } from './context';
import { parseHash } from './router';
import { endsOnLeave } from '@/modules/processes/registry';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';

export type ProcState = Awaited<ReturnType<typeof api.processes.status>>[number];
const Ctx = createContext<ProcState[]>([]);
/** Estado de todos os processos longos (uma consulta só, compartilhada por quem precisar). */
export const useProcesses = (): ProcState[] => useContext(Ctx);

/** Página onde o processo é acompanhado, quando ele está preso a uma rota (os demais têm janela própria). */
export const PROCESS_ROUTE: Partial<Record<ProcState['id'], string>> = { links: '/checks/links', classifier: '/checks/classifier' };
/** Este processo termina se o usuário sair? */
export const endsNow = (p: ProcState, backgroundOn: boolean): boolean => p.running && endsOnLeave(p, backgroundOn);

const same = (a: ProcState[], b: ProcState[]): boolean => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.running === b[i].running && x.done === b[i].done && x.total === b[i].total && x.cancelled === b[i].cancelled && x.finishedAt === b[i].finishedAt);

/**
 * Consulta os processos e vigia a saída do usuário:
 *  - porta aberta com o serviço: ao fechar/recarregar a aba, ele encerra o que não pode continuar sozinho;
 *  - `beforeunload`: o navegador avisa antes de fechar/recarregar;
 *  - troca de página dentro do app: pede confirmação (ver LeaveGuard).
 */
export function ProcessesProvider({ children }: { children: ReactNode }) {
  const { settings } = useApp();
  const [list, setList] = useState<ProcState[]>([]);
  const busy = list.some((p) => p.running);
  const bgOn = settings?.processes.background !== false;

  useEffect(() => {
    let live = true;
    const tick = async () => { const l = await api.processes.status().catch(() => null); if (live && l) setList((o) => (same(o, l) ? o : l)); };
    void tick();
    const id = setInterval(() => void tick(), busy ? 800 : 1500);
    return () => { live = false; clearInterval(id); };
  }, [busy]);

  useEffect(() => {
    let port: chrome.runtime.Port | null = null; let dead = false; let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      try {
        port = chrome.runtime.connect({ name: 'fenix-leave-guard' });
        port.onDisconnect.addListener(() => { port = null; if (!dead) timer = setTimeout(open, 1500); }); // o worker foi desligado por ociosidade: volta a conectar
      } catch { /* sem chrome.runtime (testes) */ }
    };
    open();
    return () => { dead = true; if (timer) clearTimeout(timer); try { port?.disconnect(); } catch { /* ok */ } };
  }, []);

  const mustWarn = list.some((p) => endsNow(p, bgOn));
  useEffect(() => {
    if (!mustWarn) return;
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [mustWarn]);

  return <Ctx.Provider value={list}>{children}<LeaveGuard bgOn={bgOn} /></Ctx.Provider>;
}

/** Sair da página de um processo que termina ao sair: volta para onde estava e pergunta antes. */
function LeaveGuard({ bgOn }: { bgOn: boolean }) {
  const list = useProcesses();
  const bound = useRef<ProcState[]>([]);
  bound.current = list.filter((p) => endsNow(p, bgOn) && PROCESS_ROUTE[p.id]);
  const lastHash = useRef(window.location.hash);
  const allow = useRef(false);
  const [ask, setAsk] = useState<{ to: string; procs: ProcState[] } | null>(null);

  useEffect(() => {
    const on = () => {
      const to = window.location.hash; const from = lastHash.current;
      if (allow.current) { allow.current = false; lastHash.current = to; return; }
      const fromPath = parseHash(from).path, toPath = parseHash(to).path;
      const leaving = bound.current.filter((p) => { const r = PROCESS_ROUTE[p.id] as string; return fromPath.startsWith(r) && !toPath.startsWith(r); });
      if (!leaving.length) { lastHash.current = to; return; }
      history.replaceState(null, '', from || window.location.pathname + window.location.search); // desfaz a troca
      window.dispatchEvent(new HashChangeEvent('hashchange')); // quem escuta a rota volta para a página de origem
      setAsk({ to, procs: leaving });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  if (!ask) return null;
  return <ConfirmModal danger title="Sair desta página?" confirmLabel="Sair e encerrar"
    text={`“${ask.procs.map((p) => p.label).join('”, “')}” está em andamento e será finalizado se você sair. O que já foi feito é mantido.${bgOn ? '' : ' (Processos em segundo plano estão desligados em Configurações.)'}`}
    onClose={() => setAsk(null)}
    onConfirm={() => { void (async () => { for (const p of ask.procs) { await api.processes.noteLeft(p.id).catch(() => undefined); await api.processes.cancel(p.id).catch(() => undefined); } })(); allow.current = true; window.location.hash = ask.to.replace(/^#/, ''); }} />;
}
