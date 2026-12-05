import { useEffect, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { navigate } from '@/ui-core/router';
import { hasHostAccess, requestHostAccess } from '@/ui-core/browser';
import { Button, SwitchRow } from '@/components/ui';
import { plural } from '@/core/i18n';
import { RESOURCE_LABEL, RESOURCE_ORDER } from '@/modules/checks/resources';
import type { ClassifyJob } from '@/modules/checks/service';

/** Classificador: percorre os favoritos e aplica a tag de sistema `resources` aos que levam direto a um arquivo. */
export function Classifier() {
  const { settings, updateSettings, toast, attempt } = useApp();
  const [job, setJob] = useState<ClassifyJob | null>(null);
  useEffect(() => { void api.checks.classifyStatus().then(setJob); }, []);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(() => { void api.checks.classifyStatus().then(setJob); }, 600);
    return () => clearInterval(t);
  }, [job?.running]);
  if (!settings) return null;
  const c = settings.classifier;
  const set = (patch: Partial<typeof c>) => void updateSettings({ classifier: patch });
  // a permissão de acesso aos sites é pedida direto no clique, antes de qualquer await
  const start = async () => {
    const granted = await requestHostAccess();
    if (!granted && !(await hasHostAccess())) { toast('Sem a permissão de acesso aos sites não dá para ler os cabeçalhos dos endereços.', 'error'); return; }
    const s = await attempt(() => api.checks.classifyStart());
    if (s) setJob(s);
  };
  const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0;
  const skippedTotal = job ? Object.values(job.skipped).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="stack">
      <div className="card stack">
        <p>Percorre os favoritos e marca com a tag <span className="badge">resources</span> os endereços que levam <strong>direto a um arquivo</strong> (vídeo, áudio, PDF, imagem, CSS, JS…). A decisão não depende só da extensão: o classificador também lê o <code>Content-Type</code> e o <code>Content-Disposition</code> da resposta, o que identifica arquivos em endereços sem extensão.</p>
        <p className="muted small">Se não der para ter certeza, o favorito continua como documento, sem a tag. Só os cabeçalhos são lidos; nenhum arquivo é baixado. Os marcados aparecem em <a href="#/checks/resources" onClick={(e) => { e.preventDefault(); navigate('/checks/resources'); }}>Recursos</a>, onde a tag pode ser removida de quem foi marcado por engano.</p>
      </div>
      <div className="card stack">
        <h3 className="h3">Filtros</h3>
        <SwitchRow title="Pular links quebrados" help="Usa o resultado da última verificação de links (status “broken”)." checked={c.skipBroken} onChange={(v) => set({ skipBroken: v })} />
        <SwitchRow title="Pular links bloqueados" help="Sites que barraram a verificação (proteção anti-robô), conforme o último resultado da verificação de links." checked={c.skipBlocked} onChange={(v) => set({ skipBlocked: v })} />
        <SwitchRow title="Pular links redirecionados" help="Usa o resultado da última verificação de links (status “redirect”)." checked={c.skipRedirected} onChange={(v) => set({ skipRedirected: v })} />
        <p className="muted small">Favoritos e pastas com a verificação automática desativada são sempre ignorados. Quem nunca foi verificado entra normalmente.</p>
      </div>
      <div className="card stack">
        <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="primary" disabled={!!job?.running} onClick={() => void start()}>Classificar favoritos</Button>
          {job?.running && <Button variant="danger" onClick={() => void api.checks.classifyCancel()}>Cancelar</Button>}
        </div>
        {job && job.startedAt > 0 && (
          <div className="stack" data-testid="classifier-result">
            <div role="status">{job.running ? <>Classificando… {job.done} de {job.total} ({pct}%)</> : <>{job.cancelled ? 'Cancelado' : 'Concluído'}: {job.done} de {job.total} analisados</>}</div>
            <div className="chk-bar" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge--ok">{plural(job.found, 'recurso identificado', 'recursos identificados')}</span>
              {RESOURCE_ORDER.filter((k) => job.byKind[k]).map((k) => <span key={k} className="badge">{RESOURCE_LABEL[k]}: {job.byKind[k]}</span>)}
            </div>
            <p className="muted small">
              {job.already > 0 && <>{plural(job.already, 'já tinha a tag', 'já tinham a tag')} · </>}
              {skippedTotal > 0 && <>ignorados: {[['excluded', 'verificação automática desativada'], ['broken', 'quebrados'], ['blocked', 'bloqueados'], ['redirected', 'redirecionados'], ['private', 'rede local'], ['rejected', 'marcados como “não é recurso”']].filter(([k]) => job.skipped[k as keyof ClassifyJob['skipped']] > 0).map(([k, l]) => `${job.skipped[k as keyof ClassifyJob['skipped']]} ${l}`).join(', ')} · </>}
              {job.noResponse > 0 && <>{plural(job.noResponse, 'endereço sem resposta (só a extensão foi considerada)', 'endereços sem resposta (só a extensão foi considerada)')}</>}
            </p>
            {!job.running && job.found > 0 && <div><Button size="sm" onClick={() => navigate('/checks/resources')}>Ver recursos</Button></div>}
          </div>
        )}
      </div>
    </div>
  );
}
