import { useEffect, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { hasHostAccess, requestHostAccess } from '@/ui-core/browser';
import { Button, MenuButton, type MenuGroup } from '@/components/ui';
import type { ThumbJob } from '@/modules/thumbs/service';

type Target = { folderId: string; subfolders?: boolean } | { urls: string[] };

/** "Baixar miniaturas" → vira "Cancelar miniaturas (feitas/total)" enquanto roda. */
export function ThumbsJobButton({ target, size = 'sm' }: { target: Target; size?: 'sm' | 'md' }) {
  const { toast, attempt } = useApp();
  const [job, setJob] = useState<ThumbJob | null>(null);
  useEffect(() => { void api.thumbs.jobStatus().then(setJob); }, []);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(() => { void api.thumbs.jobStatus().then((s) => { setJob(s); if (!s.running) summarize(s); }); }, 700);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.running]);
  const summarize = (s: ThumbJob) => s.total === 0 ? toast('Nada a baixar: todas já têm miniatura.', 'info') : toast(`Miniaturas: ${s.ok} ok${s.fallback ? `, ${s.fallback} só ícone` : ''}${s.failed ? `, ${s.failed} falharam` : ''}${s.skipped ? `, ${s.skipped} pulados` : ''}${s.cancelled ? ' (cancelado)' : ''}.`, s.failed || s.fallback ? 'info' : 'success');
  // A permissão é pedida direto no clique, antes de qualquer await.
  const run = async (mode: 'auto' | 'og' | 'capture', redo: 'missing' | 'failed' | 'all') => {
    const granted = await requestHostAccess();
    if (!granted && !(await hasHostAccess())) { toast('Sem a permissão de acesso aos sites não dá para baixar miniaturas.', 'error'); return; }
    const s = await attempt(() => api.thumbs.start({ ...target, mode, redo }));
    if (s) setJob(s);
  };
  if (job?.running) return <Button size={size} variant="danger" onClick={() => void api.thumbs.cancel()}>Cancelar miniaturas ({job.done}/{job.total})</Button>;
  const groups: MenuGroup[] = [{ items: [
    { label: 'Só og:image (sem abrir janela)', onSelect: () => void run('og', 'missing') },
    { label: 'Capturar a tela das páginas', onSelect: () => void run('capture', 'missing') },
    { label: 'Refazer só as que falharam', onSelect: () => void run('auto', 'failed') },
    { label: 'Refazer todas', onSelect: () => void run('auto', 'all') },
  ] }];
  return (
    <span className="row" style={{ gap: 4 }}>
      <Button size={size} onClick={() => void run('auto', 'missing')}>Baixar miniaturas</Button>
      <MenuButton label="Mais opções de miniaturas" groups={groups} />
    </span>
  );
}
