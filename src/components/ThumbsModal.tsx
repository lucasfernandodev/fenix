import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { hasHostAccess, requestHostAccess } from '@/ui-core/browser';
import { Button, Modal, Segmented, Spinner, SwitchRow } from '@/components/ui';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { plural } from '@/core/i18n';
import type { ThumbJob, ThumbPlan, ThumbTarget } from '@/modules/thumbs/service';

export type { ThumbTarget };
type Phase = 'config' | 'run' | 'done';
/** Último alvo iniciado: o botão de processos reabre a janela com ele. */
let lastRun: { target: ThumbTarget; title?: string } | null = null;
export const lastThumbRun = () => lastRun;
const clip = (s: string, n = 56): string => (s.length > n ? s.slice(0, n) + '...' : s);

/**
 * ÚNICA janela de miniaturas: pasta (menu de contexto, Gerenciar), favorito (menu, detalhes, edição), grupos e teste.
 * Opções, prévia dos ignorados, progresso, falhas e “Refazer miniaturas falhadas” vivem só aqui.
 */
const BLOCK_WHY = { private: 'é um endereço da rede local e “Permitir endereços da rede local” está desligado em Configurações › Miniaturas', domain: 'o domínio está na lista “Domínios sem miniatura” em Configurações › Miniaturas' } as const;

export function ThumbsModal({ target, title, showResult, onClose }: { target: ThumbTarget; title?: string; showResult?: boolean; onClose: () => void }) {
  const { toast, attempt, rev, settings } = useApp();
  const [wait, setWait] = useState<'load' | 'timeout'>(settings?.thumbnails.captureWait ?? 'load');
  const [delaySec, setDelaySec] = useState((settings?.thumbnails.captureDelayMs ?? 1500) / 1000);
  const [askClose, setAskClose] = useState(false);
  const [phase, setPhase] = useState<Phase>('config');
  const [how, setHow] = useState<'og' | 'capture'>('og'); // padrão: baixar og:image
  const [update, setUpdate] = useState(false);
  const [skipBad, setSkipBad] = useState(true);
  const [skipDup, setSkipDup] = useState(true);
  const [sub, setSub] = useState(false);
  const [job, setJob] = useState<ThumbJob | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(0);
  const t: ThumbTarget = useMemo(() => ({ ...target, subfolders: target.folderId ? sub : undefined }), [target, sub]);
  const [plan, setPlan] = useState<ThumbPlan | null>(null);
  const [planErr, setPlanErr] = useState('');

  // prévia (muda com “subpastas”); se já há um download em andamento, abre direto no progresso
  useEffect(() => { void api.thumbs.jobStatus().then((s) => { if (s.running) { setJob(s); setPhase('run'); } else if (showResult && s.startedAt > 0) { setJob(s); setPhase('done'); } }); }, [showResult]);
  useEffect(() => {
    let live = true; setPlan(null); setPlanErr('');
    void api.thumbs.plan(t).then((p) => { if (live) setPlan(p); }).catch((e) => { if (live) setPlanErr(e instanceof Error ? e.message : 'Não foi possível preparar a lista.'); });
    return () => { live = false; };
  }, [t, rev.bookmark, rev.folder]);
  useEffect(() => {
    if (phase !== 'run') return;
    const tm = setInterval(() => { void api.thumbs.jobStatus().then((s) => { setJob(s); if (!s.running && s.startedAt >= started.current) setPhase('done'); }); }, 400);
    return () => clearInterval(tm);
  }, [phase]);

  const mode = how;
  const run = async (o: { urls?: string[]; redo: 'failed' | 'all'; skipBrokenRedirect: boolean; folder?: boolean }) => {
    // a permissão de acesso aos sites é pedida direto no clique, antes de qualquer await
    const granted = await requestHostAccess();
    if (!granted && !(await hasHostAccess())) { toast('Sem a permissão de acesso aos sites não dá para baixar miniaturas.', 'error'); return; }
    setBusy(true);
    started.current = Date.now() - 2000;
    const s = await attempt(() => api.thumbs.start({ ...(o.urls ? { urls: o.urls } : t), mode, redo: o.redo, skipBrokenRedirect: o.skipBrokenRedirect, skipDuplicates: skipDup, ...(mode === 'capture' ? { captureWait: wait, captureDelayMs: Math.round(delaySec * 1000) } : {}) }));
    setBusy(false);
    if (s) { lastRun = { target: o.urls ? { urls: o.urls } : t, title }; setJob(s); setPhase(s.running ? 'run' : 'done'); }
  };
  const start = () => void run({ redo: update ? 'all' : 'failed', skipBrokenRedirect: skipBad /* sem “atualizar”: tudo que ainda não tem miniatura boa, inclusive as que falharam antes */ });
  const retry = () => { const urls = (job?.failures ?? []).filter((f) => f.kind === 'failed').map((f) => f.url); if (urls.length) void run({ urls, redo: 'all', skipBrokenRedirect: false }); };

  const empty = !!plan && plan.total === 0;
  const bgOff = settings?.processes.background === false;
  /** Fechar a janela com download em andamento: se o segundo plano está desligado, o download termina junto. */
  const requestClose = () => { if (phase === 'run' && job?.running && bgOff) setAskClose(true); else onClose(); };
  // um único site e ele não vai ser baixado: diz por quê, de acordo com as configurações
  const ignoredAll = plan ? plan.excluded.length + plan.blocked.length : 0;
  const singleIgnored = plan && plan.total === 0 && ignoredAll === 1 ? (plan.excluded[0] ? 'Verificação automática desativada para este site (favorito, pasta ou tag “resources” marcados para ignorar)' : BLOCK_WHY[plan.blocked[0].reason]) : null;
  const failed = job?.failures.filter((f) => f.kind === 'failed') ?? [];
  const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0;
  const single = !target.folderId;
  const heading = title ?? (single ? (target.urls && target.urls.length > 1 ? 'Baixar miniaturas' : 'Miniatura do favorito') : 'Baixar miniaturas da pasta');

  const footer = phase === 'config' ? (
    <><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={busy || empty || !plan} onClick={start}>{update ? 'Atualizar miniaturas' : 'Baixar miniaturas'}</Button></>
  ) : phase === 'run' ? (
    <><Button onClick={requestClose}>{bgOff ? 'Fechar (encerra o download)' : 'Continuar em segundo plano'}</Button><Button variant="danger" onClick={() => void api.thumbs.cancel()}>Cancelar download</Button></>
  ) : (
    <><Button onClick={onClose}>Fechar</Button>{failed.length > 0 && <Button variant="primary" disabled={busy} onClick={retry}>Refazer miniaturas falhadas ({failed.length})</Button>}</>
  );

  return (
    <><Modal wide title={heading} onClose={requestClose} footer={footer}>
      <div className="stack" data-testid="thumbs-modal" data-phase={phase}>
        {phase === 'config' && (<>
          <p className="muted small" role="status">
            {planErr ? planErr : !plan ? 'Preparando a lista…' : empty ? 'Nenhum endereço para baixar (veja os ignorados abaixo).' : `${plural(plan.total, 'endereço', 'endereços')} na fila · ${plan.withThumb} já ${plan.withThumb === 1 ? 'tem' : 'têm'} miniatura${plan.duplicates ? ` · ${plural(plan.duplicates, 'favorito repetido', 'favoritos repetidos')}` : ''}.`}
          </p>
          {singleIgnored && <div className="card" role="alert" data-testid="thumbs-single-ignored" style={{ borderColor: 'var(--warning, var(--danger))' }}><strong>Este site será ignorado.</strong> <span className="small">{singleIgnored[0].toUpperCase() + singleIgnored.slice(1)}.</span></div>}
          {plan?.isFolder && plan.hasSubfolders && (
            <div className="card stack"><SwitchRow title="Incluir subpastas" help="Percorre todas as subpastas da pasta escolhida, com os respectivos favoritos." checked={sub} onChange={setSub} /></div>
          )}
          <div className="card stack">
            <h3 className="h3">Como obter a imagem</h3>
            <Segmented label="Como obter a imagem" value={how} onChange={setHow} options={[{ value: 'og', label: 'Baixar og:image' }, { value: 'capture', label: 'Usar captura de tela' }]} />
            {how === 'capture' && (<>
              <Segmented label="Quando fotografar" value={wait} onChange={setWait} options={[{ value: 'load', label: 'Esperar o site carregar' }, { value: 'timeout', label: 'Tempo fixo (timeout)' }]} />
              <label className="row small" style={{ gap: 8, alignItems: 'center' }}>{wait === 'load' ? 'Depois de carregar, aguardar' : 'Fotografar depois de'}
                <input className="input" type="number" min={0.5} max={8} step={0.5} style={{ width: 80 }} aria-label="Segundos de espera" data-testid="capture-seconds" value={delaySec} onChange={(e) => setDelaySec(Math.min(8, Math.max(0.5, Number(e.target.value) || 0.5)))} /> s
              </label>
              <p className="hint">{wait === 'load' ? 'Espera a página terminar de carregar (até 20 s) e então dá esse tempo para ela desenhar.' : 'Fotografa nesse tempo mesmo que a página ainda esteja carregando.'}</p>
            </>)}
            <p className="hint">{how === 'og' ? 'Usa a imagem de destaque que a própria página informa (og:image). Não abre nenhuma aba.' : 'Abre o favorito no navegador e fotografa a página. Se o endereço já estiver aberto em alguma aba, essa aba é usada; senão, uma aba nova é aberta e fechada em seguida.'}</p>
          </div>
          <div className="card stack">
            <h3 className="h3">Favoritos com miniaturas</h3>
            <SwitchRow title="Atualizar miniatura" help="Baixa de novo a imagem dos favoritos que já têm miniatura e troca a atual somente se der certo; se falhar, a atual é mantida." checked={update} onChange={setUpdate} />
          </div>
          <div className="card stack">
            <h3 className="h3">Ignorar</h3>
            <SwitchRow title="Pular sites quebrados/redirecionados" help={`Ignora favoritos cujo último resultado da verificação de links foi “quebrado” ou “redirecionado”.${plan && plan.brokenOrRedirect ? ` Agora: ${plural(plan.brokenOrRedirect, 'favorito', 'favoritos')}.` : ''}`} checked={skipBad} onChange={setSkipBad} />
            <SwitchRow title="Pular duplicados" help={`Favoritos com o mesmo endereço (sem “www”, protocolo, #fragmento e rastreamento) compartilham uma miniatura só: ela é baixada uma vez e vale para todos, e quem já tem miniatura não é baixado de novo.${plan && plan.duplicates ? ` Agora: ${plural(plan.duplicates, 'repetido', 'repetidos')}.` : ''}`} checked={skipDup} onChange={setSkipDup} />
          </div>
          {plan && plan.blocked.length > 0 && !singleIgnored && (
            <div className="card stack" role="note" data-testid="thumbs-blocked">
              <h3 className="h3">Ignorados pelas configurações ({plan.blocked.length})</h3>
              <ul className="plain-list small">{plan.blocked.slice(0, 20).map((b) => <li key={b.url} title={b.url}><strong>{clip(b.title || b.url, 40)}</strong> <span className="muted">{b.reason === 'private' ? 'rede local' : 'domínio excluído'}</span></li>)}</ul>
            </div>
          )}
          {plan && plan.excluded.length > 0 && !singleIgnored && (
            <div className="card stack" role="note" data-testid="thumbs-excluded">
              <h3 className="h3">Verificação automática desativada ({plan.excluded.length})</h3>
              <p className="small">Estes sites serão ignorados e não terão miniaturas geradas.</p>
              <ul className="plain-list small">{plan.excluded.slice(0, 40).map((e) => <li key={e.id} title={e.url}><strong>{clip(e.title || e.url, 40)}</strong> <span className="muted">{clip(e.url, 60)}</span></li>)}</ul>
              {plan.excluded.length > 40 && <p className="muted small">e mais {plan.excluded.length - 40}…</p>}
            </div>
          )}
        </>)}
        {phase !== 'config' && (
          <div className="stack">
            {!job ? <Spinner /> : (<>
              <div role="status">{job.running ? `Baixando… ${job.done} de ${job.total} (${pct}%)` : job.cancelled ? `Cancelado: ${job.done} de ${job.total} processados.` : job.total === 0 ? 'Nada a baixar: todos já têm miniatura ou foram ignorados.' : `Concluído: ${job.done} de ${job.total} processados.`}</div>
              <div className="chk-bar" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} data-testid="thumbs-counters">
                <span className="badge badge--ok">{plural(job.ok, 'ok', 'ok')}</span>
                {job.fallback > 0 && <span className="badge">{job.fallback} só ícone</span>}
                <span className={`badge ${job.failed ? 'badge--broken' : ''}`}>{plural(job.failed, 'falhou', 'falharam')}</span>
                {job.skipped > 0 && <span className="badge" title={`${job.skippedExcluded} com verificação automática desativada, ${job.skippedStatus} quebrados/redirecionados, ${job.skippedDuplicates} duplicados`}>{job.skipped} ignorados</span>}
              </div>
              {!job.running && failed.length > 0 && (
                <div className="card stack" role="alert" data-testid="thumbs-errors" style={{ borderColor: 'var(--danger)' }}>
                  <strong>{plural(failed.length, 'miniatura falhou', 'miniaturas falharam')}.</strong>
                  {job.preserved > 0 && <span className="small">Em {job.preserved} delas já havia miniatura e a anterior foi mantida.</span>}
                  <ul className="plain-list small">{failed.slice(0, 30).map((f) => <li key={f.url} title={f.url}><strong>{clip(f.url, 48)}</strong> <span className="muted">{clip(f.reason, 90)}</span></li>)}</ul>
                  {failed.length > 30 && <span className="muted small">e mais {failed.length - 30}…</span>}
                </div>
              )}
            </>)}
          </div>
        )}
      </div>
    </Modal>
    {askClose && <ConfirmModal danger title="Fechar e encerrar o download?" confirmLabel="Fechar e encerrar" text="Processos em segundo plano estão desligados em Configurações: fechar esta janela finaliza o download. O que já foi baixado é mantido." onClose={() => setAskClose(false)} onConfirm={() => { void (async () => { await api.processes.noteLeft('thumbs').catch(() => undefined); await api.thumbs.cancel(); })(); onClose(); }} />}
    </>
  );
}

type Opener = (target: ThumbTarget, title?: string, opts?: { result?: boolean }) => void;
const Ctx = createContext<Opener>(() => undefined);
const ModalOpenCtx = createContext(false);
/** Há uma janela de miniaturas aberta agora? (o botão de processos some enquanto ela está na tela) */
export const useThumbsModalOpen = (): boolean => useContext(ModalOpenCtx);
/** Abre a janela de miniaturas de qualquer ponto da interface (todos usam o mesmo mecanismo). */
export const useOpenThumbs = (): Opener => useContext(Ctx);
export function ThumbsHost({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ target: ThumbTarget; title?: string; result?: boolean; k: number } | null>(null);
  const k = useRef(0);
  const opener = useCallback<Opener>((target, title, opts) => setOpen({ target, title, result: opts?.result, k: ++k.current }), []);
  return <Ctx.Provider value={opener}><ModalOpenCtx.Provider value={!!open}>{children}</ModalOpenCtx.Provider>{open && <ThumbsModal key={open.k} target={open.target} title={open.title} showResult={open.result} onClose={() => setOpen(null)} />}</Ctx.Provider>;
}

/** Botão “Baixar miniaturas”: abre a janela; durante um download vira “Miniaturas (feitas/total)”. */
export function ThumbsJobButton({ target, size = 'sm' }: { target: ThumbTarget; size?: 'sm' | 'md' }) {
  const open = useOpenThumbs();
  const [job, setJob] = useState<ThumbJob | null>(null);
  useEffect(() => { void api.thumbs.jobStatus().then(setJob); }, []);
  useEffect(() => {
    if (!job?.running) return;
    const tm = setInterval(() => { void api.thumbs.jobStatus().then(setJob); }, 700);
    return () => clearInterval(tm);
  }, [job?.running]);
  return <Button size={size} onClick={() => open(target)}>{job?.running ? `Miniaturas (${job.done}/${job.total})` : 'Baixar miniaturas'}</Button>;
}
