import { ThumbsJobButton } from '@/components/ThumbsModal';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { dragging, wantsCopy } from '@/ui-core/dnd';
import { useItemOps } from '@/ui-core/manager-ops';
import { useRoute } from '@/ui-core/router';
import { Button, EmptyState, Icon, MenuPopup, Segmented, Spinner } from '@/components/ui';
import type { FolderNode } from '@/core/types';
import { descendantIdsOf, findNode, pathTo, sortTree, type PaneState } from './location';
import { FolderDialog } from '@/components/dialogs/EditDialogs';
import { Pane, type PaneHandle } from './Pane';
import { useItemMenu } from './useItemMenu';

type ViewMode = 'list' | 'thumbs' | 'reorganize';
interface Reorg { left: PaneState; right: PaneState; activePane: 'left' | 'right' }

function TreeRows({ onCtx, nodes, depth, sel, onSelect, hint, setHint, onDropOn, open, toggle, root }: { onCtx: (n: FolderNode, x: number, y: number) => void; root: FolderNode[]; open: Set<string>; toggle: (id: string) => void; nodes: FolderNode[]; depth: number; sel: string | null; onSelect: (id: string) => void; hint: string | null; setHint: (id: string | null) => void; onDropOn: (ev: React.DragEvent, n: FolderNode) => void }) {
  return (
    <>
      {nodes.map((n) => (
        <div key={n.id}>
          <div className="tree-line" style={{ paddingLeft: depth * 16 }}>
          {n.children.length ? <button type="button" className="tree-twisty" aria-label={`${open.has(n.id) ? 'Recolher' : 'Expandir'} ${n.name}`} aria-expanded={open.has(n.id)} onClick={() => toggle(n.id)}><Icon name={open.has(n.id) ? 'chevronDown' : 'chevronRight'} size={14} /></button> : <span className="tree-twisty tree-twisty--none" />}
          <button type="button" className="tree-row grow" role="treeitem" aria-expanded={n.children.length ? open.has(n.id) : undefined} aria-selected={sel === n.id} data-drop={hint === n.id ? 'inside' : undefined} onClick={() => onSelect(n.id)} onContextMenu={(ev) => { ev.preventDefault(); onCtx(n, ev.clientX, ev.clientY); }} onDoubleClick={() => n.children.length && toggle(n.id)}
            onDragOver={(ev) => { const p = dragging(); if (!p) return; const ok = p.items.every((it) => it.kind !== 'folder' || !descendantIdsOf(findNode(root, it.id) ?? { ...n, id: '', children: [] }).has(n.id)) && !p.items.some((it) => it.kind === 'folder' && it.id === n.id); if (!ok) return; ev.preventDefault(); ev.dataTransfer.dropEffect = wantsCopy(ev) ? 'copy' : 'move'; setHint(n.id); }}
            onDragLeave={() => setHint(null)} onDrop={(ev) => { if (!dragging()) return; ev.preventDefault(); setHint(null); onDropOn(ev, n); }}>
            <Icon name="folder" size={16} /><span className="grow truncate">{n.name}</span>{n.excluded && <span className="badge" title="Não verificar automaticamente">ignorada</span>}<span className="badge" title="Favoritos na pasta e nas subpastas">{n.totalCount}</span>
          </button>
          </div>
          {open.has(n.id) && <TreeRows onCtx={onCtx} root={root} open={open} toggle={toggle} nodes={n.children} depth={depth + 1} sel={sel} onSelect={onSelect} hint={hint} setHint={setHint} onDropOn={onDropOn} />}
        </div>
      ))}
    </>
  );
}

export function ManagerPage() {
  const { rev, settings, updateSettings, toast, attempt } = useApp();
  const ops = useItemOps();
  const route = useRoute();
  const wanted = route.path.startsWith('/manager') ? route.query.get('folder') : null;
  const appliedFolder = useRef<string | null>(null);
  const tree = useAsync(() => api.folders.tree(), [rev.folder, rev.bookmark]);
  const tags = useAsync(() => api.tags.list(), [rev.tag]);
  const mode = (settings?.manager.viewMode ?? 'list') as ViewMode;
  const [single, setSingle] = useState<PaneState>({ tabs: [{ kind: 'folder', ref: null }], active: 0 });
  const [reorg, setReorg] = useState<Reorg | null>(null);
  const [treeHint, setTreeHint] = useState<string | null>(null);
  const [ctx, setCtx] = useState<{ node: FolderNode; x: number; y: number } | null>(null);
  const [newIn, setNewIn] = useState<FolderNode | null>(null); // “Nova pasta aqui”, pelo menu da árvore
  const itemMenu = useItemMenu({ tree: tree.data ?? [], tags: tags.data ?? [] });
  const left = useRef<PaneHandle>(null), right = useRef<PaneHandle>(null);
  const saved = useRef<string>('');
  const [open, setOpen] = useState<Set<string>>(new Set()); // árvore começa recolhida
  /** A “Barra de favoritos” do navegador já abre expandida na primeira carga (uma vez; depois vale o que o usuário fizer). */
  const barOpened = useRef(false);
  useEffect(() => {
    if (barOpened.current || !tree.data?.length) return;
    barOpened.current = true;
    const bar = tree.data.find((n) => n.chromeFolderId === '1') ?? tree.data[0];
    if (bar.children.length) setOpen((o) => (o.has(bar.id) ? o : new Set([...o, bar.id])));
  }, [tree.data]);
  const toggle = useCallback((id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);

  // O estado do Reorganizar vem das configurações uma vez e é gravado (com atraso) a cada mudança.
  useEffect(() => { if (settings && !reorg) { const r = settings.manager.reorganize as Reorg; saved.current = JSON.stringify(r); setReorg(r); } }, [settings, reorg]);
  useEffect(() => {
    if (!reorg) return;
    const s = JSON.stringify(reorg);
    if (s === saved.current) return;
    const t = setTimeout(() => { saved.current = s; void updateSettings({ manager: { reorganize: reorg } }); }, 400);
    return () => clearTimeout(t);
  }, [reorg, updateSettings]);

  // "Ver todos" / "Ver local do favorito": ?folder=<id> abre essa pasta (no Reorganizar, no painel esquerdo)
  useEffect(() => {
    if (!wanted) { appliedFolder.current = null; return; }
    if (appliedFolder.current === wanted || !tree.data || !findNode(tree.data, wanted) || !settings) return;
    if (mode === 'reorganize') {
      if (!reorg) return;
      appliedFolder.current = wanted;
      setReorg({ ...reorg, activePane: 'left', left: { tabs: [...reorg.left.tabs.slice(0, reorg.left.active), { kind: 'folder', ref: wanted }, ...reorg.left.tabs.slice(reorg.left.active + 1)], active: reorg.left.active } });
    } else { appliedFolder.current = wanted; setSingle({ tabs: [{ kind: 'folder', ref: wanted }], active: 0 }); }
  }, [wanted, tree.data, settings, mode, reorg]);

  const setMode = (m: ViewMode) => void updateSettings({ manager: { viewMode: m } });
  const active = reorg?.activePane ?? 'left';
  const transfer = useCallback((kind: 'copy' | 'move') => {
    const src = (active === 'left' ? left : right).current, dst = (active === 'left' ? right : left).current;
    const items = src?.selection() ?? []; const dest = dst?.folder();
    if (!items.length) { toast('Selecione itens no painel ativo.', 'info'); return; }
    if (!dest) { toast('O outro painel precisa estar em uma pasta.', 'info'); return; }
    void (kind === 'copy' ? ops.copy : ops.move)(items, dest.id, dest.name);
  }, [active, ops, toast]);

  // a pasta aberta fica visível: expande os ancestrais (como no VS Code), sem recolher o resto
  const openRef = single.tabs[0].ref;
  useEffect(() => {
    const nodes = tree.data; if (!nodes?.length || !openRef) return;
    const anc = pathTo(nodes, openRef).slice(0, -1).map((n) => n.id);
    setOpen((o) => (anc.every((id) => o.has(id)) ? o : new Set([...o, ...anc])));
  }, [openRef, tree.data]);

  if (tree.loading && !tree.data) return <div className="center" style={{ padding: 48 }}><Spinner /></div>;
  const nodes = tree.data ?? [];
  if (!nodes.length) return <section><div className="page-head"><h1>Gerenciar</h1></div><EmptyState icon="folder" title="Nenhuma pasta encontrada">O Chrome não devolveu favoritos.</EmptyState></section>;
  const tagList = tags.data ?? [];
  const selId = single.tabs[0].ref && findNode(nodes, single.tabs[0].ref) ? single.tabs[0].ref : nodes[0].id;

  return (
    <section>
      <div className="page-head page-head--row">
        <h1>Gerenciar</h1>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {mode === 'thumbs' && (
          <label className="cols-ctl">Cards por linha
            <select className="input input--sm" aria-label="Cards por linha" value={settings?.manager.cardsPerRow ?? 0} onChange={(e) => void updateSettings({ manager: { cardsPerRow: Number(e.target.value) } })}>
              <option value={0}>Automático</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        {mode === 'thumbs' && <ThumbsJobButton target={{ folderId: selId }} />}
        <Segmented<ViewMode> label="Modo de exibição" value={mode} onChange={setMode} options={[{ value: 'list', label: 'Lista' }, { value: 'thumbs', label: 'Miniaturas' }, { value: 'reorganize', label: 'Reorganizar' }]} />
        </div>
      </div>
      {mode !== 'reorganize' && (
        <div className="split">
          <div className="card" role="tree" aria-label="Pastas" style={{ padding: 'var(--sp-2)' }}>
            <TreeRows onCtx={(node, x, y) => setCtx({ node, x, y })} root={nodes} open={open} toggle={toggle} nodes={sortTree(nodes, settings?.ui.folderSort ?? 'default')} depth={0} sel={selId} hint={treeHint} setHint={setTreeHint}
              onSelect={(id) => setSingle({ tabs: [{ kind: 'folder', ref: id }], active: 0 })}
              onDropOn={(ev, n) => { const p = dragging(); if (!p) return; void (wantsCopy(ev) ? ops.copy : ops.move)(p.items, n.id, n.name); }} />
          </div>
          {ctx && <MenuPopup label={`Ações da pasta ${ctx.node.name}`} point={{ x: ctx.x, y: ctx.y }} onClose={() => setCtx(null)} groups={itemMenu.build([{ kind: 'folder', node: ctx.node }], [{ label: 'Abrir pasta', onSelect: () => setSingle({ tabs: [{ kind: 'folder', ref: ctx.node.id }], active: 0 }) }, { label: 'Nova pasta aqui…', onSelect: () => setNewIn(ctx.node) }])} />}
          {newIn && <FolderDialog onClose={() => setNewIn(null)} onSave={async (name, excluded) => !!(await attempt(async () => { const f = await api.folders.create(name, newIn.id, excluded); setOpen((o) => new Set([...o, newIn.id])); toast(`Pasta criada em “${newIn.name}”.`, 'success'); return f; }))} />}
          {itemMenu.dialogs}
          <div className="card pane-card">
            <Pane id="main" state={{ tabs: [{ kind: 'folder', ref: selId }], active: 0 }} onState={setSingle} tree={nodes} tags={tagList} view={mode === 'thumbs' ? 'thumbs' : 'list'} dual={false} active onActivate={() => undefined} />
          </div>
        </div>
      )}
      {mode === 'reorganize' && reorg && (
        <div className="reorg" onKeyDownCapture={(ev) => { if (ev.key === 'F5' || ev.key === 'F6') { ev.preventDefault(); transfer(ev.key === 'F5' ? 'copy' : 'move'); } }}>
          <div className="reorg-bar">
            <span className="muted small grow">Arraste entre os painéis para mover; segure Ctrl para copiar. Teclado: F5 copia, F6 move para o outro painel.</span>
            <Button size="sm" onClick={() => transfer('copy')} title="Copiar para o outro painel (F5)">Copiar {active === 'left' ? '→' : '←'} (F5)</Button>
            <Button size="sm" variant="primary" onClick={() => transfer('move')} title="Mover para o outro painel (F6)">Mover {active === 'left' ? '→' : '←'} (F6)</Button>
          </div>
          <div className="reorg-panes">
            <Pane ref={left} id="left" state={reorg.left} onState={(s) => setReorg({ ...reorg, left: s })} tree={nodes} tags={tagList} view="list" dual active={active === 'left'} onActivate={() => reorg.activePane !== 'left' && setReorg((r) => (r ? { ...r, activePane: 'left' } : r))} />
            <Pane ref={right} id="right" state={reorg.right} onState={(s) => setReorg({ ...reorg, right: s })} tree={nodes} tags={tagList} view="list" dual active={active === 'right'} onActivate={() => reorg.activePane !== 'right' && setReorg((r) => (r ? { ...r, activePane: 'right' } : r))} />
          </div>
        </div>
      )}
    </section>
  );
}
