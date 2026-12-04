import { useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { useItemOps } from '@/ui-core/manager-ops';
import { Button, EmptyState, Input, Modal, Segmented, Spinner, SwitchRow } from '@/components/ui';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { plural } from '@/core/i18n';
import type { Bookmark, FolderNode } from '@/core/types';
import type { Criterion, GroupSort } from '@/modules/checks/duplicates';
import { BmLine, Clipped, clipText } from './shared';

const folderName = (ns: FolderNode[], id: string): string | undefined => { for (const n of ns) { if (n.id === id) return n.name; const r = folderName(n.children, id); if (r) return r; } return undefined; };
const NOTE: Record<Criterion, string> = {
  identical: 'Endereços exatamente iguais, letra por letra.',
  normalized: 'Iguais depois de ignorar protocolo, www, fragmento (#) e parâmetros de rastreamento — conforme Configurações. Parâmetros que mudam a página (?id=3) são mantidos.',
  domain: 'Mesmo site. Isso é um relacionamento, não prova de duplicata: páginas diferentes do mesmo domínio aparecem juntas.',
  similar: 'Endereços parecidos no mesmo site (porcentagem de semelhança do caminho). Confira antes de excluir.',
};

export function Duplicates() {
  const { rev, settings, toast, attempt } = useApp();
  const ops = useItemOps();
  const [criterion, setCriterion] = useState<Criterion>('normalized');
  const [sort, setSort] = useState<GroupSort>('most');
  const [threshold, setThreshold] = useState(80);
  const data = useAsync(() => api.checks.duplicates(criterion, sort, threshold), [criterion, sort, threshold, rev.bookmark, rev.folder]);
  const tree = useAsync(() => api.folders.tree(), [rev.folder]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [dlg, setDlg] = useState<{ t: 'keep'; keep: Bookmark; others: Bookmark[] } | { t: 'del' } | { t: 'move' } | { t: 'side'; items: Bookmark[] } | null>(null);
  const [merge, setMerge] = useState(true);
  const groups = data.data?.groups ?? [];
  const paths = data.data?.paths ?? {};
  const byId = useMemo(() => new Map(groups.flatMap((g) => g.bookmarks).map((b) => [b.id, b])), [groups]);
  const picked = [...sel].filter((id) => byId.has(id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectAllButOldest = () => setSel(new Set(groups.flatMap((g) => [...g.bookmarks].sort((a, b) => a.createdAt - b.createdAt).slice(1).map((b) => b.id))));
  const trashOn = settings?.trash.enabled ?? true;

  const keepOne = async (keep: Bookmark, others: Bookmark[]) => {
    const r = await attempt(() => api.checks.keepOne(keep.id, others.map((o) => o.id), merge));
    if (!r) return;
    setSel(new Set());
    toast(`${plural(r.trashed, 'duplicado excluído', 'duplicados excluídos')}${merge ? ' e metadados mesclados' : ''}.`, 'success', r.entryIds.length ? { label: 'Desfazer', run: () => { void attempt(async () => { for (const e of r.entryIds) await api.trash.restore(e); }); } } : undefined);
  };

  return (
    <div className="stack">
      <div className="card stack">
        <Segmented label="Critério" value={criterion} onChange={(v) => { setCriterion(v); setSel(new Set()); }} options={[{ value: 'identical', label: 'URL idêntica' }, { value: 'normalized', label: 'Normalizada' }, { value: 'domain', label: 'Mesmo domínio' }, { value: 'similar', label: 'URL semelhante' }]} />
        <p className="muted small">{NOTE[criterion]}</p>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          {criterion === 'similar' && <label className="small">Semelhança mínima (%) <Input type="number" min={50} max={99} value={threshold} style={{ width: 80 }} onChange={(e) => setThreshold(Math.min(99, Math.max(50, Number(e.target.value) || 80)))} /></label>}
          <label className="small">Ordenar grupos por{' '}
            <select className="input" value={sort} onChange={(e) => setSort(e.target.value as GroupSort)}>
              <option value="most">Mais duplicatas</option><option value="least">Menos duplicatas</option><option value="title">Título</option><option value="domain">Domínio</option>
            </select></label>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className={`toolbar toolbar--wrap ${picked.length ? 'toolbar--sel' : ''}`}>
          <span className="grow small">{data.loading && !data.data ? '' : picked.length ? plural(picked.length, 'selecionado', 'selecionados') : plural(groups.length, 'grupo', 'grupos')}</span>
          <Button size="sm" onClick={selectAllButOldest} disabled={!groups.length}>Selecionar todos menos o mais antigo de cada grupo</Button>
          <Button size="sm" disabled={!picked.length} onClick={() => setDlg({ t: 'move' })} icon="move">Mover…</Button>
          <Button size="sm" variant="danger" icon="trash" disabled={!picked.length} onClick={() => setDlg({ t: 'del' })}>Excluir selecionados</Button>
        </div>
        {data.loading && !data.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !groups.length ? <EmptyState icon="check" title="Nenhuma duplicata">Nada encontrado com este critério.</EmptyState>
          : groups.map((g) => (
            <div key={g.id} className="chk-group">
              <div className="chk-group-head">
                <strong title={g.key}>{clipText(g.key, 40)}</strong>
                <span className="badge">{plural(g.bookmarks.length, 'favorito', 'favoritos')}</span>
                {g.similarity !== undefined && <span className="badge" title="Menor semelhança entre os pares">{g.similarity}% semelhante</span>}
                <span className="grow" />
                <Button size="sm" variant="ghost" onClick={() => setDlg({ t: 'side', items: g.bookmarks })}>Comparar lado a lado</Button>
                <Button size="sm" variant="ghost" onClick={() => setSel((s) => { const n = new Set(s); const all = g.bookmarks.every((b) => n.has(b.id)); g.bookmarks.forEach((b) => (all ? n.delete(b.id) : n.add(b.id))); return n; })}>Selecionar grupo</Button>
              </div>
              {g.bookmarks.map((b) => (
                <div key={b.id} className="list-row">
                  <input type="checkbox" aria-label={`Selecionar ${b.title}`} checked={sel.has(b.id)} onChange={() => toggle(b.id)} />
                  <div className="grow" style={{ minWidth: 0 }}><BmLine b={b} path={paths[b.folderId]} /></div>
                  <Button size="sm" onClick={() => setDlg({ t: 'keep', keep: b, others: g.bookmarks.filter((x) => x.id !== b.id) })}>Manter este</Button>
                </div>
              ))}
            </div>
          ))}
      </div>

      {dlg?.t === 'keep' && (
        <Modal title="Manter este e excluir os demais" onClose={() => setDlg(null)} footer={<><Button onClick={() => setDlg(null)}>Cancelar</Button><Button variant="danger" onClick={() => { const d = dlg; setDlg(null); void keepOne(d.keep, d.others); }}>Excluir {plural(dlg.others.length, 'favorito', 'favoritos')}</Button></>}>
          <div className="stack">
            <p>Fica: <strong title={dlg.keep.title}>{clipText(dlg.keep.title)}</strong>. {trashOn ? 'Os demais vão para a lixeira (com Desfazer).' : 'A lixeira está desligada: a exclusão não terá volta.'}</p>
            <ul className="small">{dlg.others.map((o) => <li key={o.id}><Clipped text={o.title} /> — <Clipped text={o.url} /></li>)}</ul>
            <SwitchRow title="Mesclar metadados" help="Junta tags, descrição, anotações e a data mais antiga no favorito que fica. Descrições diferentes viram anotação: nada é descartado em silêncio." checked={merge} onChange={setMerge} />
          </div>
        </Modal>
      )}
      {dlg?.t === 'del' && (
        <Modal title="Excluir selecionados" onClose={() => setDlg(null)} footer={<><Button onClick={() => setDlg(null)}>Cancelar</Button><Button variant="danger" onClick={() => { setDlg(null); void ops.remove(picked.map((id) => ({ kind: 'bookmark' as const, id })), trashOn).then(() => setSel(new Set())); }}>Excluir {plural(picked.length, 'favorito', 'favoritos')}</Button></>}>
          <p>{plural(picked.length, 'favorito será excluído', 'favoritos serão excluídos')}. {trashOn ? 'Eles vão para a lixeira e dá para desfazer.' : 'A lixeira está desligada: não terá volta.'}</p>
          {groups.some((g) => g.bookmarks.every((b) => sel.has(b.id))) && <p className="small" style={{ color: 'var(--danger)' }}>Atenção: há grupos com TODOS os favoritos selecionados; nenhuma cópia ficaria.</p>}
        </Modal>
      )}
      {dlg?.t === 'move' && tree.data && <FolderPickerModal title="Mover selecionados para…" tree={tree.data} onClose={() => setDlg(null)} onPick={(fid) => { setDlg(null); void ops.move(picked.map((id) => ({ kind: 'bookmark' as const, id })), fid, folderName(tree.data ?? [], fid) ?? 'pasta'); }} />}
      {dlg?.t === 'side' && (
        <Modal title="Comparar lado a lado" onClose={() => setDlg(null)} footer={<Button onClick={() => setDlg(null)}>Fechar</Button>}>
          <div className="chk-side" style={{ gridTemplateColumns: `repeat(${dlg.items.length}, minmax(0, 1fr))` }}>
            {dlg.items.map((b) => (
              <dl key={b.id} className="chk-dl">
                <dt>Título</dt><dd className="wrap">{b.title}</dd><dt>URL</dt><dd className="wrap">{b.url}</dd><dt>Pasta</dt><dd className="wrap">{paths[b.folderId]}</dd>
                <dt>Tags</dt><dd>{b.tags.length || '—'}</dd><dt>Descrição</dt><dd className="wrap">{b.description || '—'}</dd><dt>Anotações</dt><dd className="wrap">{b.notes || '—'}</dd><dt>Criado em</dt><dd>{new Date(b.createdAt).toLocaleString('pt-BR')}</dd>
              </dl>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
