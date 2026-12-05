import { useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { navigate } from '@/ui-core/router';
import { Button, EmptyState, Spinner } from '@/components/ui';
import { plural } from '@/core/i18n';
import { RESOURCE_LABEL, RESOURCE_ORDER, type ResourceKind } from '@/modules/checks/resources';
import { BmLine } from './shared';

const SRC: Record<string, string> = { url: 'pela extensão do endereço', 'content-type': 'pelo Content-Type', 'content-disposition': 'pelo Content-Disposition' };
const PAGE = 100;

/** Recursos: favoritos com a tag `resources`, por categoria. Dá para tirar a tag de quem foi marcado errado (o favorito e o endereço não mudam). */
export function Resources() {
  const { rev, toast, attempt } = useApp();
  const data = useAsync(() => api.checks.resourceList(), [rev.bookmark, rev.tag]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [more, setMore] = useState<Record<string, number>>({});
  const rows = data.data?.rows ?? []; const paths = data.data?.paths ?? {};
  const groups = useMemo(() => RESOURCE_ORDER.map((k) => ({ kind: k as ResourceKind, rows: rows.filter((r) => r.kind === k) })).filter((g) => g.rows.length), [rows]);
  const remove = async (ids: string[]) => {
    const r = await attempt(() => api.checks.removeResourceTag(ids));
    if (r) { setSel(new Set()); toast(`${plural(r.changed, 'favorito deixou de ser recurso', 'favoritos deixaram de ser recurso')}. Os favoritos continuam como estavam.`, 'success'); }
  };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="stack">
      <div className="card">
        <p>Favoritos que o <a href="#/checks/classifier" onClick={(e) => { e.preventDefault(); navigate('/checks/classifier'); }}>Classificador</a> (ou você) marcou com a tag <span className="badge">resources</span>, separados por categoria. “Não é recurso” só tira a tag: o favorito e o endereço ficam como estão, e o classificador não marca esse favorito de novo.</p>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className={`toolbar toolbar--wrap ${sel.size ? 'toolbar--sel' : ''}`}>
          <span className="grow small">{sel.size ? plural(sel.size, 'selecionado', 'selecionados') : plural(rows.length, 'recurso', 'recursos')}</span>
          <Button size="sm" disabled={!sel.size} onClick={() => void remove([...sel])}>Não é recurso (tirar a tag)</Button>
        </div>
        {data.loading && !data.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !rows.length ? <EmptyState icon="check" title="Nenhum recurso">Nenhum favorito está marcado como recurso. Use o Classificador para procurar.</EmptyState>
          : groups.map((g) => (
            <section key={g.kind} aria-label={RESOURCE_LABEL[g.kind]} data-kind={g.kind}>
              <div className="res-cat"><span className="grow">{RESOURCE_LABEL[g.kind]}</span><span className="badge">{g.rows.length}</span></div>
              {g.rows.slice(0, more[g.kind] ?? PAGE).map((r) => (
                <div key={r.bookmark.id} className="list-row">
                  <input type="checkbox" aria-label={`Selecionar ${r.bookmark.title}`} checked={sel.has(r.bookmark.id)} onChange={() => toggle(r.bookmark.id)} />
                  <div className="grow" style={{ minWidth: 0 }}><BmLine b={r.bookmark} path={paths[r.bookmark.folderId]} /></div>
                  {r.source && <span className="badge" title="Como foi identificado">{SRC[r.source]}</span>}
                  <Button size="sm" onClick={() => void remove([r.bookmark.id])} title="Tira só a tag; o favorito e o endereço não mudam">Não é recurso</Button>
                </div>
              ))}
              {g.rows.length > (more[g.kind] ?? PAGE) && <div className="list-row"><Button size="sm" onClick={() => setMore({ ...more, [g.kind]: (more[g.kind] ?? PAGE) + PAGE * 5 })}>Mostrar mais ({g.rows.length - (more[g.kind] ?? PAGE)})</Button></div>}
            </section>
          ))}
      </div>
    </div>
  );
}
