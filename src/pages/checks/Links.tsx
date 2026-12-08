import { useEffect, useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { navigate } from '@/ui-core/router';
import { hasHostAccess, openIncognito, openSame, openUrl, requestHostAccess } from '@/ui-core/browser';
import { useItemOps } from '@/ui-core/manager-ops';
import { Button, EmptyState, Input, MenuPopup, Modal, Spinner, SwitchRow } from '@/components/ui';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { BookmarkDialog } from '@/components/dialogs/EditDialogs';
import { plural } from '@/core/i18n';
import type { Bookmark } from '@/core/types';
import type { LinkResult, LinkState } from '@/modules/checks/links';
import { Clipped, copyText } from './shared';

const LABEL: Record<LinkState, string> = { ok: 'Funcionando', redirected: 'Redirecionado', broken: 'Quebrado', server: 'Erro do servidor', unreachable: 'Inacessível', blocked: 'Bloqueou a verificação' };
type Filter = 'problem' | 'redirected' | 'blocked' | 'ok' | 'all';
const FILTERS: Array<{ id: Filter; label: string; test: (s: LinkState) => boolean }> = [
  { id: 'problem', label: 'Com problema', test: (s) => s === 'broken' || s === 'server' || s === 'unreachable' },
  { id: 'redirected', label: 'Redirecionados', test: (s) => s === 'redirected' },
  { id: 'blocked', label: 'Bloquearam', test: (s) => s === 'blocked' },
  { id: 'ok', label: 'Funcionando', test: (s) => s === 'ok' },
  { id: 'all', label: 'Todos', test: () => true },
];
type Row = { result: LinkResult; bookmark: Bookmark };

export function Links() {
  const { rev, toast, attempt, settings } = useApp();
  const ops = useItemOps();
  const trashOn = settings?.trash.enabled ?? true;
  const report = useAsync(() => api.checks.linkReport(), [rev.meta, rev.bookmark]);
  const tree = useAsync(() => api.folders.tree(), [rev.folder]);
  const tags = useAsync(() => api.tags.list(), [rev.tag]);
  const [job, setJob] = useState<Awaited<ReturnType<typeof api.checks.linkStatus>> | null>(null);
  const [filter, setFilter] = useState<Filter>('problem');
  const [domain, setDomain] = useState('');
  const [skip, setSkip] = useState(true);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ row: Row; x: number; y: number } | null>(null);
  const [dlg, setDlg] = useState<{ t: 'details' | 'edit' | 'move'; row: Row } | { t: 'del'; ids: string[] } | null>(null);

  useEffect(() => { void api.checks.linkStatus().then(setJob); }, []);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(() => { void api.checks.linkStatus().then((s) => { setJob(s); report.reload(); }); }, 800);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.running]);

  const rows = report.data?.rows ?? [];
  const paths = report.data?.paths ?? {};
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
    const d = domain.trim().toLowerCase();
    return rows.filter((r) => f.test(r.result.state) && (filter === 'all' || !r.result.ignored) && (!d || r.bookmark.domain.includes(d))).sort((a, b) => a.bookmark.title.localeCompare(b.bookmark.title, 'pt-BR'));
  }, [rows, filter, domain]);
  const count = (id: Filter) => rows.filter((r) => (FILTERS.find((x) => x.id === id) as (typeof FILTERS)[number]).test(r.result.state) && (id === 'all' || !r.result.ignored)).length;
  const picked = shown.filter((r) => sel.has(r.bookmark.id));

  // Permissão de acesso a sites: pedida no clique, ANTES de qualquer await.
  const start = async (ids?: string[]) => {
    const granted = await requestHostAccess();
    if (!granted && !(await hasHostAccess())) { toast('Sem permissão de acesso aos sites não dá para verificar links.', 'error'); return; }
    const s = await attempt(() => api.checks.linkStart(ids, skip));
    if (s) setJob(s);
  };

  const act = async (action: 'useFinalUrl' | 'ignore' | 'unignore', ids: string[]) => { const r = await attempt(() => api.checks.linkAction(action, ids)); if (r) { toast(`${plural(r.changed, 'item atualizado', 'itens atualizados')}.`, 'success'); report.reload(); } };
  const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0;
  const withUrl = picked.filter((r) => r.result.finalUrl);

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="primary" disabled={!!job?.running} onClick={() => void start()}>Verificar todos os links</Button>
          <Button disabled={!!job?.running || !picked.length} onClick={() => void start(picked.map((r) => r.bookmark.id))}>Reverificar selecionados</Button>
          {job?.running && <Button variant="danger" onClick={() => void api.checks.linkCancel()}>Cancelar</Button>}
        </div>
        <SwitchRow title="Pular excluídos" help="Favoritos e pastas marcados para não verificar, e recursos (tag “resources”), não geram nenhuma requisição. Desligue só para esta execução." checked={skip} onChange={setSkip} />
        <p className="muted small">A verificação roda sem cookies. Sites que bloqueiam robôs (403, 429, Cloudflare, AWS WAF) aparecem como “Bloquearam”, não como quebrados. Endereços da rede local não são acessados{settings?.links.allowPrivateHosts ? ' (liberado em Configurações)' : ''}. Redirecionamentos: só o destino final é checado.</p>
        {job && (job.running || job.startedAt > 0) && (
          <div role="status" className="small">
            {job.running ? <>Verificando… {job.done} de {job.total} ({pct}%)</> : <>{job.cancelled ? 'Cancelada' : 'Concluída'}: {job.done} de {job.total} verificados</>}
            {(job.skippedExcluded > 0 || job.skippedPrivate > 0) && <span className="muted"> · pulados: {job.skippedExcluded} excluídos, {job.skippedPrivate} de rede local</span>}
            <div className="chk-bar" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
          </div>
        )}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar toolbar--wrap">
          {FILTERS.map((f) => <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => { setFilter(f.id); setSel(new Set()); }}>{f.label} ({count(f.id)})</button>)}
          <span className="grow" />
          <Input aria-label="Filtrar por domínio" placeholder="Domínio…" value={domain} onChange={(e) => setDomain(e.target.value)} style={{ width: 160 }} />
        </div>
        <div className={`toolbar toolbar--wrap ${picked.length ? 'toolbar--sel' : ''}`}>
          <span className="grow small">{picked.length ? plural(picked.length, 'selecionado', 'selecionados') : plural(shown.length, 'link', 'links')}</span>
          <Button size="sm" disabled={!withUrl.length} onClick={() => void act('useFinalUrl', withUrl.map((r) => r.bookmark.id))}>Usar URL final ({withUrl.length})</Button>
          <Button size="sm" disabled={!picked.length} onClick={() => void act('ignore', picked.map((r) => r.bookmark.id))}>Ignorar</Button>
          <Button size="sm" variant="danger" icon="trash" disabled={!picked.length} onClick={() => setDlg({ t: 'del', ids: picked.map((r) => r.bookmark.id) })}>Excluir</Button>
        </div>
        {report.loading && !report.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !shown.length ? <EmptyState icon="shield" title={rows.length ? 'Nada neste filtro' : 'Nenhuma verificação ainda'}>{rows.length ? 'Troque o filtro para ver outros resultados.' : 'Clique em “Verificar todos os links”.'}</EmptyState>
          : shown.map((r) => (
            <div key={r.bookmark.id} className="list-row" onContextMenu={(e) => { e.preventDefault(); setMenu({ row: r, x: e.clientX, y: e.clientY }); }}>
              <input type="checkbox" aria-label={`Selecionar ${r.bookmark.title}`} checked={sel.has(r.bookmark.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.bookmark.id)) n.delete(r.bookmark.id); else n.add(r.bookmark.id); return n; })} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="chk-title"><Clipped text={r.bookmark.title} /></div>
                <div className="chk-url muted small"><Clipped text={r.bookmark.url} />{r.result.finalUrl && <> → <Clipped text={r.result.finalUrl} /></>}</div>
              </div>
              <span className={`badge badge--${r.result.state}`} title={r.result.note ?? ''}>{LABEL[r.result.state]}{r.result.code ? ` ${r.result.code}` : ''}</span>
              {r.result.ignored && <span className="badge">ignorado</span>}
              <Button size="sm" variant="ghost" icon="info" aria-label={`Detalhes de ${r.bookmark.title}`} onClick={() => setDlg({ t: 'details', row: r })} />
            </div>
          ))}
      </div>

      {menu && <MenuPopup label="Ações do link" point={{ x: menu.x, y: menu.y }} onClose={() => setMenu(null)} groups={[{ items: [
        { label: 'Detalhes', onSelect: () => setDlg({ t: 'details', row: menu.row }) },
        { label: 'Abrir em nova aba', onSelect: () => openUrl(menu.row.bookmark.url, true) },
        { label: 'Abrir nesta aba', onSelect: () => openSame(menu.row.bookmark.url) },
        { label: 'Abrir em janela anônima', onSelect: () => { void openIncognito(menu.row.bookmark.url).catch((er: Error) => toast(er.message, 'error')); } },
        { label: 'Editar…', onSelect: () => setDlg({ t: 'edit', row: menu.row }) },
        { label: 'Mover para…', onSelect: () => setDlg({ t: 'move', row: menu.row }) },
        { label: 'Copiar URL', onSelect: () => { void copyText(menu.row.bookmark.url).then((ok) => toast(ok ? 'URL copiada.' : 'Não foi possível copiar.', ok ? 'success' : 'error')); } },
        { label: 'Ver pasta de origem', onSelect: () => navigate(`/manager?folder=${encodeURIComponent(menu.row.bookmark.folderId)}`) },
        { label: 'Excluir', danger: true, onSelect: () => setDlg({ t: 'del', ids: [menu.row.bookmark.id] }) },
      ] }]} />}

      {dlg?.t === 'details' && (
        <Modal title="Detalhes da verificação" onClose={() => setDlg(null)} footer={<>
          <Button onClick={() => { const id = dlg.row.bookmark.id; setDlg(null); void start([id]); }}>Reverificar</Button>
          {dlg.row.result.finalUrl && <Button onClick={() => { const id = dlg.row.bookmark.id; setDlg(null); void act('useFinalUrl', [id]); }}>Usar URL final</Button>}
          <Button onClick={() => { const r = dlg.row; setDlg(null); void act(r.result.ignored ? 'unignore' : 'ignore', [r.bookmark.id]); }}>{dlg.row.result.ignored ? 'Deixar de ignorar' : 'Ignorar'}</Button>
          <Button variant="danger" onClick={() => setDlg({ t: 'del', ids: [dlg.row.bookmark.id] })}>Excluir</Button>
        </>}>
          <dl className="chk-dl">
            <dt>Título</dt><dd className="wrap">{dlg.row.bookmark.title}</dd><dt>URL</dt><dd className="wrap">{dlg.row.bookmark.url}</dd>
            {dlg.row.result.finalUrl && <><dt>URL final</dt><dd className="wrap">{dlg.row.result.finalUrl}</dd></>}
            <dt>Resultado</dt><dd>{LABEL[dlg.row.result.state]}{dlg.row.result.code ? ` (HTTP ${dlg.row.result.code})` : ''}</dd>
            <dt>Tentativas</dt><dd>{dlg.row.result.attempts.join(' → ')} <span className="muted small">(a última deu o resultado)</span></dd>
            {dlg.row.result.contentType && <><dt>Content-Type</dt><dd>{dlg.row.result.contentType}</dd></>}
            {dlg.row.result.note && <><dt>Observação</dt><dd className="wrap">{dlg.row.result.note}</dd></>}
            <dt>Pasta</dt><dd className="wrap">{paths[dlg.row.bookmark.folderId]}</dd><dt>Verificado em</dt><dd>{new Date(dlg.row.result.checkedAt).toLocaleString('pt-BR')}</dd>
          </dl>
        </Modal>
      )}
      {dlg?.t === 'edit' && tags.data && <BookmarkDialog initial={dlg.row.bookmark} tags={tags.data} onClose={() => setDlg(null)} onSave={async (f) => !!(await attempt(() => api.bookmarks.update(dlg.row.bookmark.id, f)))} />}
      {dlg?.t === 'move' && tree.data && <FolderPickerModal title="Mover para…" tree={tree.data} onClose={() => setDlg(null)} onPick={(fid) => { const id = dlg.row.bookmark.id; setDlg(null); void ops.move([{ kind: 'bookmark', id }], fid, 'a pasta escolhida'); }} />}
      {dlg?.t === 'del' && (
        <Modal title="Excluir favoritos" onClose={() => setDlg(null)} footer={<><Button onClick={() => setDlg(null)}>Cancelar</Button><Button variant="danger" onClick={() => { const ids = dlg.ids; setDlg(null); void ops.remove(ids.map((id) => ({ kind: 'bookmark' as const, id })), trashOn).then(() => setSel(new Set())); }}>Excluir {plural(dlg.ids.length, 'favorito', 'favoritos')}</Button></>}>
          <p>{plural(dlg.ids.length, 'favorito será excluído', 'favoritos serão excluídos')}. {trashOn ? 'Vai para a lixeira, com Desfazer.' : 'A lixeira está desligada: não terá volta.'}</p>
        </Modal>
      )}
    </div>
  );
}
