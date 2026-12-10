import { useEffect, useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { useRoute } from '@/ui-core/router';
import { useItemOps } from '@/ui-core/manager-ops';
import { Button, EmptyState, Segmented, Spinner, SwitchRow } from '@/components/ui';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { plural } from '@/core/i18n';
import type { Bookmark, FolderNode } from '@/core/types';
import type { CompareMode } from '@/modules/checks/duplicates';
import { BmLine, copyText, exportCsv } from './shared';

type Tab = 'onlyA' | 'onlyB' | 'both';
const nameOf = (ns: FolderNode[], id: string | null): string | undefined => { for (const n of ns) { if (n.id === id) return n.name; const r = nameOf(n.children, id); if (r) return r; } return undefined; };

export function Compare() {
  const { rev, toast, attempt, settings } = useApp();
  const ops = useItemOps();
  const route = useRoute();
  const tree = useAsync(() => api.folders.tree(), [rev.folder]);
  const [a, setA] = useState<string | null>(route.query.get('a'));
  const [b, setB] = useState<string | null>(route.query.get('b'));
  const [mode, setMode] = useState<CompareMode>('equivalent');
  const [sub, setSub] = useState(false);
  const [tab, setTab] = useState<Tab>('onlyA');
  const [picker, setPicker] = useState<'a' | 'b' | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  useEffect(() => { const q = route.query.get('a'), w = route.query.get('b'); if (q) setA(q); if (w) setB(w); }, [route.query]);
  const res = useAsync(() => (a && b ? api.checks.compare(a, b, mode, sub) : Promise.resolve(null)), [a, b, mode, sub, rev.bookmark, rev.folder]);
  const r = res.data;
  const paths = r?.paths ?? {};
  const list: Array<{ bm: Bookmark; mate?: Bookmark }> = useMemo(() => !r ? [] : tab === 'onlyA' ? r.onlyA.map((bm) => ({ bm })) : tab === 'onlyB' ? r.onlyB.map((bm) => ({ bm })) : r.both.flatMap((p) => p.a.map((bm) => ({ bm, mate: p.b[0] }))), [r, tab]);
  const picked = list.filter((x) => sel.has(x.bm.id)).map((x) => x.bm);
  const nm = (id: string | null) => (id && tree.data ? nameOf(tree.data, id) : undefined) ?? '—';
  const trashOn = settings?.trash.enabled ?? true;
  const swap = () => { setA(b); setB(a); setSel(new Set()); };
  const target = tab === 'onlyB' ? a : b; // para onde copiar/mover
  const items = (xs: Bookmark[]) => xs.map((x) => ({ kind: 'bookmark' as const, id: x.id }));

  return (
    <div className="stack">
      <div className="card stack">
        <div className="chk-pair">
          <div><div className="muted small">Pasta A</div><Button onClick={() => setPicker('a')} icon="folder">{nm(a)}</Button></div>
          <Button variant="ghost" aria-label="Trocar A e B" title="Trocar A e B" onClick={swap}>⇄</Button>
          <div><div className="muted small">Pasta B</div><Button onClick={() => setPicker('b')} icon="folder">{nm(b)}</Button></div>
        </div>
        <Segmented label="Igualdade" value={mode} onChange={setMode} options={[{ value: 'equivalent', label: 'Equivalentes' }, { value: 'identical', label: 'Idênticos' }, { value: 'samePage', label: 'Mesma página' }]} />
        <p className="muted small">{mode === 'equivalent' ? 'URL normalizada igual (ignora protocolo, www, #, rastreamento).' : mode === 'identical' ? 'Endereço exatamente igual.' : 'Mesmo site e caminho, ignorando parâmetros (?…) e fragmento.'}</p>
        <SwitchRow title="Incluir subpastas" checked={sub} onChange={setSub} />
      </div>

      {!a || !b ? <EmptyState icon="folder" title="Escolha duas pastas">Selecione A e B para ver o que só existe em cada uma e o que está nas duas.</EmptyState>
        : res.loading && !r ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
        : r && (
          <div className="card" style={{ padding: 0 }}>
            <div className="toolbar toolbar--wrap">
              <Segmented label="Resultado" value={tab} onChange={(v) => { setTab(v); setSel(new Set()); }} options={[{ value: 'onlyA', label: `Só em A (${r.onlyA.length})` }, { value: 'onlyB', label: `Só em B (${r.onlyB.length})` }, { value: 'both', label: `Nas duas (${r.both.length})` }]} />
              <span className="grow" />
              <Button size="sm" onClick={() => setSel(sel.size === list.length ? new Set() : new Set(list.map((x) => x.bm.id)))} disabled={!list.length}>{sel.size === list.length && list.length ? 'Limpar seleção' : 'Selecionar todos'}</Button>
            </div>
            <div className={`toolbar toolbar--wrap ${picked.length ? 'toolbar--sel' : ''}`}>
              <span className="grow small">{picked.length ? plural(picked.length, 'selecionado', 'selecionados') : plural(list.length, 'item', 'itens')}</span>
              {tab !== 'both' && target && <>
                <Button size="sm" disabled={!picked.length} onClick={() => void ops.copy(items(picked), target, nm(target))}>Copiar para {tab === 'onlyA' ? 'B' : 'A'}</Button>
                <Button size="sm" disabled={!picked.length} onClick={() => void ops.move(items(picked), target, nm(target))}>Mover para {tab === 'onlyA' ? 'B' : 'A'}</Button>
              </>}
              {tab === 'both' && <>
                <Button size="sm" variant="danger" disabled={!picked.length} onClick={() => void ops.remove(items(picked), trashOn).then(() => setSel(new Set()))}>Excluir repetidos de A</Button>
                <Button size="sm" variant="danger" disabled={!picked.length} onClick={() => void ops.remove(items(list.filter((x) => sel.has(x.bm.id)).flatMap((x) => (x.mate ? [x.mate] : []))), trashOn).then(() => setSel(new Set()))}>Excluir repetidos de B</Button>
              </>}
              <Button size="sm" disabled={!list.length} onClick={() => { void attempt(async () => { const ok = await copyText((picked.length ? picked : list.map((x) => x.bm)).map((x) => x.url).join('\n')); toast(ok ? 'URLs copiadas.' : 'Não foi possível copiar.', ok ? 'success' : 'error'); }); }}>Copiar URLs</Button>
              <Button size="sm" disabled={!list.length} onClick={() => exportCsv(`fenix-comparacao-${tab}.csv`, (picked.length ? picked : list.map((x) => x.bm)).map((x) => ({ b: x, path: paths[x.folderId] ?? '' })))}>Exportar CSV</Button>
            </div>
            {!list.length ? <EmptyState icon="check" title="Nada aqui">Nenhum item neste grupo.</EmptyState>
              : list.map(({ bm, mate }) => (
                <div key={bm.id} className="list-row">
                  <input type="checkbox" aria-label={`Selecionar ${bm.title}`} checked={sel.has(bm.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(bm.id)) n.delete(bm.id); else n.add(bm.id); return n; })} />
                  <div className="grow" style={{ minWidth: 0 }}><BmLine b={bm} path={paths[bm.folderId]} extra={mate ? <span> · também em B: {mate.title.slice(0, 24)}</span> : undefined} /></div>
                </div>
              ))}
          </div>
        )}
      {picker && tree.data && <FolderPickerModal title={`Escolher pasta ${picker.toUpperCase()}`} confirmLabel="Escolher" tree={tree.data} onClose={() => setPicker(null)} onPick={(id) => { if (picker === 'a') setA(id); else setB(id); setPicker(null); setSel(new Set()); }} />}
    </div>
  );
}
