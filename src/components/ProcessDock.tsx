import { useEffect, useRef, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { navigate, useRoute } from '@/ui-core/router';
import { Button, Spinner } from '@/components/ui';
import { lastThumbRun, useOpenThumbs, useThumbsModalOpen } from '@/components/ThumbsModal';

type Prog = { running: boolean; done: number; total: number };
export const percent = (p: Prog): number => (p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0);

/**
 * Botão flutuante (canto inferior direito) com os processos longos que seguem rodando em segundo plano.
 * Só aparece se houver algo em andamento FORA da tela onde ele é acompanhado (janela de miniaturas aberta / página Links);
 * processos cancelados ou concluídos somem sozinhos. Pode ser desligado em Configurações › Interface.
 */
export function ProcessDock() {
  const { settings } = useApp();
  const enabled = settings?.ui.processDock !== false;
  const route = useRoute();
  const modalOpen = useThumbsModalOpen();
  const openThumbs = useOpenThumbs();
  const [thumbs, setThumbs] = useState<Prog>({ running: false, done: 0, total: 0 });
  const [links, setLinks] = useState<Prog>({ running: false, done: 0, total: 0 });
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const busy = thumbs.running || links.running;

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const tick = async () => {
      const [t, l] = await Promise.all([api.thumbs.jobStatus().catch(() => null), api.checks.linkStatus().catch(() => null)]);
      if (!live) return;
      if (t) setThumbs((p) => (p.running === t.running && p.done === t.done && p.total === t.total ? p : { running: t.running, done: t.done, total: t.total }));
      if (l) setLinks((p) => (p.running === l.running && p.done === l.done && p.total === l.total ? p : { running: l.running, done: l.done, total: l.total }));
    };
    void tick();
    const id = setInterval(() => void tick(), busy ? 800 : 1500);
    return () => { live = false; clearInterval(id); };
  }, [enabled, busy]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const showThumbs = thumbs.running && !modalOpen;
  const showLinks = links.running && !route.path.startsWith('/checks/links');
  const items = [showThumbs && 'thumbs', showLinks && 'links'].filter(Boolean) as Array<'thumbs' | 'links'>;
  useEffect(() => { if (!items.length) setOpen(false); }, [items.length]);
  if (!enabled || !items.length) return null;

  const row = (kind: 'thumbs' | 'links') => {
    const p = kind === 'thumbs' ? thumbs : links; const pct = percent(p);
    return (
      <li key={kind} className="pdock-row">
        <div className="pdock-title">{kind === 'thumbs' ? 'Baixando miniaturas' : 'Verificando links'}</div>
        <div className="pdock-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={kind === 'thumbs' ? 'Andamento das miniaturas' : 'Andamento da verificação de links'}><span style={{ width: `${pct}%` }} /></div>
        <div className="pdock-line"><span className="muted small">{p.done} de {p.total} ({pct}%)</span>
          {kind === 'thumbs'
            ? <Button size="sm" onClick={() => { setOpen(false); const r = lastThumbRun(); openThumbs(r?.target ?? {}, r?.title); }}>Abrir janela</Button>
            : <Button size="sm" onClick={() => { setOpen(false); navigate('/checks/links'); }}>Ir para a página</Button>}
        </div>
      </li>
    );
  };
  const total = items.length;
  return (
    <div className="pdock" ref={root}>
      {open && <div className="pdock-pop" role="dialog" aria-label="Processos em andamento"><ul className="plain-list">{items.map(row)}</ul></div>}
      <button type="button" className="pdock-btn" data-testid="process-dock" aria-expanded={open} aria-label={`Processos em andamento (${total})`} onClick={() => setOpen((v) => !v)}>
        <Spinner />{total > 1 ? <span className="pdock-count">{total}</span> : <span className="small">{percent(items[0] === 'thumbs' ? thumbs : links)}%</span>}
      </button>
    </div>
  );
}
