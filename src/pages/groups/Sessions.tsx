import { useEffect, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { navigate } from '@/ui-core/router';
import { Button, EmptyState, Segmented, Spinner } from '@/components/ui';
import { plural } from '@/core/i18n';

const when = (at: number): string => new Date(at).toLocaleString('pt-BR');

export function Sessions({ initialId }: { initialId?: string }) {
  const { settings, rev, toast, attempt } = useApp();
  const list = useAsync(() => api.sessions.list(), [rev.meta, rev.settings]);
  const [id, setId] = useState<string | null>(initialId ?? null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [lazy, setLazy] = useState<'now' | 'lazy'>('lazy');
  const [skipOpen, setSkipOpen] = useState(true);
  const cur = id ?? list.data?.[0]?.id ?? null;
  const det = useAsync(() => (cur ? api.sessions.get(cur) : Promise.resolve(null)), [cur, rev.meta]);
  useEffect(() => { setSel(new Set()); }, [cur]);
  if (!settings) return null;
  if (!settings.sessions.enabled) return <EmptyState icon="layers" title="Sessões desligadas">Ative em Configurações para guardar as abas abertas e restaurá-las depois.<div style={{ marginTop: 12 }}><Button variant="primary" onClick={() => navigate('/settings/sessions')}>Abrir configurações</Button></div></EmptyState>;
  if (list.loading && !list.data) return <div className="center" style={{ padding: 24 }}><Spinner /></div>;
  const open = async (indexes?: number[]) => {
    if (!cur) return;
    const r = await attempt(() => api.sessions.open(cur, { indexes, skipOpen, lazy: lazy === 'lazy' }));
    if (r) toast(`${plural(r.opened, 'aba aberta', 'abas abertas')}${r.skipped ? `, ${plural(r.skipped, 'já estava aberta', 'já estavam abertas')}` : ''}.`, 'success');
  };
  const tabs = det.data?.tabs ?? [];
  return (
    <div className="stack">
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button icon="plus" onClick={() => void attempt(async () => { await api.sessions.saveNow(); toast('Sessão guardada.', 'success'); list.reload(); })}>Guardar abas agora</Button>
      </div>
      {!list.data?.length ? <EmptyState icon="layers" title="Nenhuma sessão guardada ainda">A sessão anterior aparece aqui na próxima vez que o navegador abrir.</EmptyState> : (
        <div className="with-side" style={{ alignItems: 'start' }}>
          <div className="stack" style={{ gap: 4 }} role="list" aria-label="Sessões">
            {list.data.map((s) => <button key={s.id} role="listitem" type="button" className="tree-row" aria-selected={s.id === cur} onClick={() => setId(s.id)}>{when(s.at)} · {plural(s.count, 'aba', 'abas')}{s.manual ? ' · manual' : ''}</button>)}
          </div>
          <div className="stack">
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Segmented label="Como abrir" value={lazy} onChange={setLazy} options={[{ value: 'lazy', label: 'Sob demanda' }, { value: 'now', label: 'Carregar tudo' }]} />
              <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={skipOpen} onChange={(e) => setSkipOpen(e.target.checked)} />Pular as já abertas</label>
              <Button variant="primary" disabled={!tabs.length} onClick={() => void open(sel.size ? [...sel] : undefined)}>{sel.size ? `Abrir ${sel.size} selecionadas` : 'Abrir todas'}</Button>
              <Button variant="danger" disabled={!cur} onClick={() => void attempt(async () => { await api.sessions.remove(cur as string); setId(null); list.reload(); })}>Excluir sessão</Button>
            </div>
            <div className="card" style={{ padding: 0 }}>
              {tabs.map((t, i) => (
                <label key={`${t.url}-${i}`} className="row" style={{ gap: 8, padding: '6px 12px', alignItems: 'flex-start' }}>
                  <input type="checkbox" aria-label={`Selecionar ${t.title}`} checked={sel.has(i)} onChange={() => setSel((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t.title}<br /><span className="faint small">{t.url}</span></span>
                  {t.open && <span className="small muted" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>já aberta</span>}
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
