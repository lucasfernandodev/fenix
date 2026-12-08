import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/ui-core/context';
import { navigate, useRoute } from '@/ui-core/router';
import { endsNow, useProcesses, type ProcState } from '@/ui-core/processes';
import { Button, Icon, Spinner } from '@/components/ui';
import { lastThumbRun, useOpenThumbs, useThumbsModalOpen } from '@/components/ThumbsModal';

type Prog = { done: number; total: number; running?: boolean };
export const percent = (p: Prog): number => (p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0);

/** Quanto tempo um processo concluído continua na lista (se não for removido antes). */
export const DONE_TTL_MS = 60_000;
export interface DoneEntry { id: ProcState['id']; label: string; total: number; finishedAt: number }
/** Tira da lista os concluídos que já passaram de `ttl`. */
export const pruneDone = (list: DoneEntry[], now: number, ttl = DONE_TTL_MS): DoneEntry[] => { const k = list.filter((d) => now - d.finishedAt < ttl); return k.length === list.length ? list : k; };

const PAGE: Partial<Record<ProcState['id'], string>> = { links: '/checks/links' };

/**
 * Botão flutuante com os processos que seguem em segundo plano (miniaturas, verificação de links).
 * Mostra os que estão rodando FORA da tela onde são acompanhados; ao terminar, o processo fica 1 minuto com 100%,
 * “Conferir resultado” e “Remover”. O botão só some quando não sobra nenhum.
 */
export function ProcessDock({ top }: { top?: boolean }) {
  const { settings } = useApp();
  const enabled = settings?.ui.processDock !== false;
  const bgOn = settings?.processes.background !== false;
  const list = useProcesses();
  const route = useRoute();
  const modalOpen = useThumbsModalOpen();
  const openThumbs = useOpenThumbs();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<DoneEntry[]>([]);
  const prev = useRef<Record<string, ProcState>>({});
  const root = useRef<HTMLDivElement>(null);
  const onScreen = (id: ProcState['id']): boolean => (id === 'thumbs' ? modalOpen : PAGE[id] ? route.path.startsWith(PAGE[id] as string) : false);
  const screenRef = useRef(onScreen); screenRef.current = onScreen;

  useEffect(() => {
    const was = prev.current; const add: DoneEntry[] = []; const drop = new Set<string>();
    for (const p of list) {
      if (p.running) drop.add(p.id);
      else if (was[p.id]?.running && !p.cancelled && p.total > 0 && p.background && !screenRef.current(p.id)) { add.push({ id: p.id, label: p.label, total: p.total, finishedAt: Date.now() }); drop.add(p.id); }
    }
    prev.current = Object.fromEntries(list.map((p) => [p.id, p]));
    if (add.length || [...drop].some((id) => done.some((d) => d.id === id))) setDone((o) => [...o.filter((d) => !drop.has(d.id)), ...add]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  useEffect(() => {
    if (!done.length) return;
    const id = setInterval(() => setDone((o) => pruneDone(o, Date.now())), 1000);
    return () => clearInterval(id);
  }, [done.length]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const running = list.filter((p) => p.running && p.background && !endsNow(p, bgOn) && !onScreen(p.id));
  const finished = done.filter((d) => !onScreen(d.id));
  const count = running.length + finished.length;
  useEffect(() => { if (!count) setOpen(false); }, [count]);
  if (!enabled || !count) return null;

  const bar = (pct: number, label: string) => <div className="pdock-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}><span style={{ width: `${pct}%` }} /></div>;
  const remove = (id: string) => setDone((o) => o.filter((d) => d.id !== id));
  const check = (d: DoneEntry) => { setOpen(false); remove(d.id); if (d.id === 'thumbs') { const r = lastThumbRun(); openThumbs(r?.target ?? {}, r?.title, { result: true }); } else navigate(PAGE[d.id] ?? '/'); };
  const pop = (
    <div className="pdock-pop" role="dialog" aria-label="Processos em segundo plano">
      <ul className="plain-list">
        {running.map((p) => (
          <li key={p.id} className="pdock-row" data-testid={`pdock-${p.id}`}>
            <div className="pdock-title">{p.id === 'thumbs' ? 'Baixando miniaturas' : 'Verificando links'}</div>
            {bar(percent(p), `Andamento: ${p.label}`)}
            <div className="pdock-line"><span className="muted small">{p.done} de {p.total} ({percent(p)}%)</span>
              {p.id === 'thumbs'
                ? <Button size="sm" onClick={() => { setOpen(false); const r = lastThumbRun(); openThumbs(r?.target ?? {}, r?.title); }}>Abrir janela</Button>
                : <Button size="sm" onClick={() => { setOpen(false); navigate(PAGE[p.id] ?? '/'); }}>Ir para a página</Button>}
            </div>
          </li>
        ))}
        {finished.map((d) => (
          <li key={`done-${d.id}`} className="pdock-row" data-testid={`pdock-done-${d.id}`}>
            <div className="pdock-title">{d.label}: concluído</div>
            {bar(100, `Concluído: ${d.label}`)}
            <div className="pdock-line"><span className="muted small">100% ({d.total} de {d.total})</span>
              <span className="row" style={{ gap: 6 }}><Button size="sm" onClick={() => remove(d.id)}>Remover</Button><Button size="sm" variant="primary" onClick={() => check(d)}>Conferir resultado</Button></span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
  const btn = (
    <button type="button" className="pdock-btn" data-testid="process-dock" aria-expanded={open} aria-label={`Processos em segundo plano (${count})`} onClick={() => setOpen((v) => !v)}>
      {running.length ? <Spinner /> : <Icon name="check" size={16} />}
      {count > 1 ? <span className="pdock-count">{count}</span> : <span className="small">{running.length ? percent(running[0]) : 100}%</span>}
    </button>
  );
  return <div className="fdock-item" ref={root} data-top={top ? '' : undefined}>{btn}{open && pop}</div>;
}
