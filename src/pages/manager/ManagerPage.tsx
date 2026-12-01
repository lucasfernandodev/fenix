import { useEffect, useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { Button, EmptyState, Icon, Spinner } from '@/components/ui';
import { BatchTagsModal, BookmarkDialog, FolderDialog } from '@/components/dialogs/EditDialogs';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { FolderPickerModal, descendantIds } from '@/components/dialogs/FolderPicker';
import { plural } from '@/core/i18n';
import type { Bookmark, FolderNode, Tag } from '@/core/types';

function findNode(nodes: FolderNode[], id: string | null): FolderNode | undefined {
  for (const n of nodes) { if (n.id === id) return n; const c = findNode(n.children, id); if (c) return c; }
  return undefined;
}
function isRoot(nodes: FolderNode[], id: string) { return nodes.some((n) => n.id === id); }

function Row({ node, depth, selected, onSelect }: { node: FolderNode; depth: number; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <>
      <button type="button" className="tree-row" role="treeitem" aria-selected={selected === node.id} style={{ paddingLeft: 8 + depth * 16 }} onClick={() => onSelect(node.id)}>
        <Icon name="folder" size={16} /><span className="grow truncate">{node.name}</span>{node.excluded && <span className="badge" title="Não verificar automaticamente">ignorada</span>}<span className="badge">{node.bookmarkCount}</span>
      </button>
      {node.children.map((c) => <Row key={c.id} node={c} depth={depth + 1} selected={selected} onSelect={onSelect} />)}
    </>
  );
}

type Dialog =
  | { t: 'bookmark'; edit?: Bookmark } | { t: 'folder'; edit?: FolderNode }
  | { t: 'moveBookmarks'; ids: string[] } | { t: 'moveFolder'; node: FolderNode }
  | { t: 'delBookmarks'; ids: string[] } | { t: 'delFolder'; node: FolderNode } | { t: 'tags' };

export function ManagerPage() {
  const { rev, settings, toast, attempt } = useApp();
  const tree = useAsync(() => api.folders.tree(), [rev.folder, rev.bookmark]);
  const tags = useAsync(() => api.tags.list(), [rev.tag]);
  const [sel, setSel] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);

  useEffect(() => {
    if (!tree.data?.length) return;
    if (!sel || !findNode(tree.data, sel)) setSel(tree.data[0].id);
  }, [tree.data, sel]);
  useEffect(() => { setChecked(new Set()); }, [sel]);
  const items = useAsync(() => (sel ? api.bookmarks.inFolder(sel) : Promise.resolve([] as Bookmark[])), [sel, rev.bookmark]);
  useEffect(() => { if (items.data) setChecked((c) => new Set([...c].filter((id) => items.data!.some((b) => b.id === id)))); }, [items.data]);

  const tagById = useMemo(() => new Map((tags.data ?? []).map((t: Tag) => [t.id, t])), [tags.data]);
  const folder = tree.data ? findNode(tree.data, sel) : undefined;

  if (tree.loading && !tree.data) return <div className="center" style={{ padding: 48 }}><Spinner /></div>;
  if (!tree.data?.length) return <section><div className="page-head"><h1>Gerenciar</h1></div><EmptyState icon="folder" title="Nenhuma pasta encontrada">O Chrome não devolveu favoritos.</EmptyState></section>;

  const list = items.data ?? [];
  const selectedIds = list.filter((b) => checked.has(b.id)).map((b) => b.id);

  const afterDelete = (entryIds: string[], text: string) => {
    toast(text, 'success', entryIds.length ? { label: 'Desfazer', run: () => { void attempt(async () => { for (const id of entryIds) await api.trash.restore(id); }); } } : undefined);
  };
  const undoMove = (moved: Array<{ id: string; from: { folderId: string; position: number } }>) => {
    void attempt(async () => { for (const m of [...moved].reverse()) await api.bookmarks.move([m.id], m.from.folderId, m.from.position); });
  };
  const moveBookmarks = (ids: string[], folderId: string) => void attempt(async () => {
    const r = await api.bookmarks.move(ids, folderId);
    toast(`${plural(r.moved.length, 'favorito movido', 'favoritos movidos')}.`, 'success', { label: 'Desfazer', run: () => undoMove(r.moved) });
    setChecked(new Set());
  });
  const delBookmarks = (ids: string[]) => void attempt(async () => {
    const r = await api.bookmarks.delete(ids);
    afterDelete(r.entryIds, settings?.trash.enabled ? `${plural(r.trashed, 'favorito enviado', 'favoritos enviados')} à lixeira.` : `${plural(r.trashed, 'favorito excluído', 'favoritos excluídos')}.`);
    setChecked(new Set());
  });
  const requestDelete = (ids: string[]) => { if (ids.length > 1 || settings?.general.confirmSingleDelete) setDialog({ t: 'delBookmarks', ids }); else delBookmarks(ids); };

  return (
    <section>
      <div className="page-head"><h1>Gerenciar</h1></div>
      <div className="split">
        <div className="card" role="tree" aria-label="Pastas" style={{ padding: 'var(--sp-2)' }}>{tree.data.map((n) => <Row key={n.id} node={n} depth={0} selected={sel} onSelect={setSel} />)}</div>
        <div className="card" style={{ padding: 0 }}>
          <div className="toolbar">
            <strong className="grow truncate">{folder?.name}</strong>
            <Button size="sm" icon="plus" onClick={() => setDialog({ t: 'bookmark' })}>Favorito</Button>
            <Button size="sm" icon="folder" onClick={() => setDialog({ t: 'folder' })}>Pasta</Button>
            {folder && !isRoot(tree.data, folder.id) && <>
              <Button size="sm" variant="ghost" icon="edit" aria-label="Editar pasta" title="Editar pasta" onClick={() => setDialog({ t: 'folder', edit: folder })} />
              <Button size="sm" variant="ghost" icon="move" aria-label="Mover pasta" title="Mover pasta" onClick={() => setDialog({ t: 'moveFolder', node: folder })} />
              <Button size="sm" variant="ghost" icon="trash" aria-label="Excluir pasta" title="Excluir pasta" onClick={() => setDialog({ t: 'delFolder', node: folder })} />
            </>}
          </div>
          {selectedIds.length > 0 && (
            <div className="toolbar toolbar--sel">
              <span className="grow">{plural(selectedIds.length, 'selecionado', 'selecionados')}</span>
              <Button size="sm" icon="move" onClick={() => setDialog({ t: 'moveBookmarks', ids: selectedIds })}>Mover para…</Button>
              <Button size="sm" icon="tag" onClick={() => setDialog({ t: 'tags' })}>Tags</Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => requestDelete(selectedIds)}>Excluir</Button>
              <Button size="sm" variant="ghost" onClick={() => setChecked(new Set())}>Limpar</Button>
            </div>
          )}
          {items.loading && !items.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
            : !list.length ? <EmptyState icon="bookmark" title="Pasta sem favoritos" />
            : <>
              <label className="small muted bm-count"><input type="checkbox" aria-label="Selecionar todos" checked={selectedIds.length === list.length} onChange={(e) => setChecked(e.target.checked ? new Set(list.map((b) => b.id)) : new Set())} />{plural(list.length, 'favorito', 'favoritos')}</label>
              {list.map((b) => (
                <div key={b.id} className="bm-row" data-selected={checked.has(b.id) || undefined}>
                  <input type="checkbox" aria-label={`Selecionar ${b.title}`} checked={checked.has(b.id)} onChange={(e) => setChecked((c) => { const n = new Set(c); if (e.target.checked) n.add(b.id); else n.delete(b.id); return n; })} />
                  <div className="grow">
                    <div className="bm-title truncate">{b.title}{b.excluded && <span className="badge" style={{ marginLeft: 8 }}>ignorado</span>}</div>
                    <div className="bm-url truncate">{b.url}</div>
                    {b.tags.length > 0 && <div className="tagline">{b.tags.map((id) => tagById.get(id)).filter(Boolean).map((t) => <span key={t!.id} className="tagchip tagchip--static" style={{ ['--tag' as string]: t!.color }}>{t!.name}</span>)}</div>}
                  </div>
                  <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${b.title}`} title="Editar" onClick={() => setDialog({ t: 'bookmark', edit: b })} />
                  <Button size="sm" variant="ghost" icon="move" aria-label={`Mover ${b.title}`} title="Mover para…" onClick={() => setDialog({ t: 'moveBookmarks', ids: [b.id] })} />
                  <Button size="sm" variant="ghost" icon="trash" aria-label={`Excluir ${b.title}`} title="Excluir" onClick={() => requestDelete([b.id])} />
                </div>
              ))}
            </>}
        </div>
      </div>

      {dialog?.t === 'bookmark' && folder && (
        <BookmarkDialog initial={dialog.edit} tags={tags.data ?? []} onClose={() => setDialog(null)}
          onSave={async (f) => !!(await attempt(() => dialog.edit ? api.bookmarks.update(dialog.edit.id, f) : api.bookmarks.create({ ...f, folderId: folder.id })))} />
      )}
      {dialog?.t === 'folder' && folder && (
        <FolderDialog initial={dialog.edit} onClose={() => setDialog(null)}
          onSave={async (name, excluded) => !!(await attempt(async () => {
            if (!dialog.edit) return api.folders.create(name, folder.id, excluded);
            if (name.trim() !== dialog.edit.name) await api.folders.rename(dialog.edit.id, name);
            if (excluded !== !!dialog.edit.excluded) await api.folders.setExcluded(dialog.edit.id, excluded);
            return true;
          }))} />
      )}
      {dialog?.t === 'moveBookmarks' && <FolderPickerModal title="Mover para…" tree={tree.data} onClose={() => setDialog(null)} onPick={(fid) => { setDialog(null); moveBookmarks(dialog.ids, fid); }} />}
      {dialog?.t === 'moveFolder' && (
        <FolderPickerModal title={`Mover “${dialog.node.name}” para…`} tree={tree.data} disabled={descendantIds(dialog.node)} onClose={() => setDialog(null)}
          onPick={(fid) => { const n = dialog.node; setDialog(null); void attempt(async () => { await api.folders.move(n.id, fid); toast(`Pasta “${n.name}” movida.`, 'success'); }); }} />
      )}
      {dialog?.t === 'delBookmarks' && (
        <ConfirmModal danger title="Excluir favoritos" confirmLabel="Excluir" onClose={() => setDialog(null)} onConfirm={() => delBookmarks(dialog.ids)}
          text={`${plural(dialog.ids.length, 'favorito será excluído', 'favoritos serão excluídos')}.${settings?.trash.enabled ? ' Ficam na lixeira e podem ser restaurados.' : ' Isso não pode ser desfeito.'}`} />
      )}
      {dialog?.t === 'delFolder' && (
        <ConfirmModal danger title="Excluir pasta" confirmLabel="Excluir pasta" onClose={() => setDialog(null)}
          onConfirm={() => void attempt(async () => { const r = await api.folders.delete(dialog.node.id); afterDelete(r.entryId ? [r.entryId] : [], `Pasta “${dialog.node.name}” excluída (${plural(r.bookmarks, 'favorito', 'favoritos')}).`); })}
          text={`A pasta “${dialog.node.name}” e tudo dentro dela (${plural(dialog.node.bookmarkCount, 'favorito', 'favoritos')} nesta pasta${dialog.node.children.length ? ` e ${plural(dialog.node.children.length, 'subpasta', 'subpastas')}` : ''}) serão excluídos.${settings?.trash.enabled ? ' Ficam na lixeira.' : ' Isso não pode ser desfeito.'}`} />
      )}
      {dialog?.t === 'tags' && <BatchTagsModal tags={tags.data ?? []} onClose={() => setDialog(null)} onApply={(add, remove) => void attempt(async () => { await api.tags.apply(selectedIds, add, remove); toast('Tags atualizadas.', 'success'); })} />}
    </section>
  );
}
