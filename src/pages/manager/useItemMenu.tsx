import { useCallback, useState, type ReactNode } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useItemOps } from '@/ui-core/manager-ops';
import { navigate } from '@/ui-core/router';
import { hasHostAccess, requestHostAccess } from '@/ui-core/browser';
import { useOpenThumbs } from '@/components/ThumbsModal';
import { Button, Field, Input, Modal, type MenuGroup, type MenuItem } from '@/components/ui';
import { BatchTagsModal, BookmarkDialog, FolderDialog } from '@/components/dialogs/EditDialogs';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { DetailsModal } from '@/components/dialogs/DetailsModal';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { plural } from '@/core/i18n';
import type { Bookmark, FolderNode, ItemRef, Tag } from '@/core/types';
import { descendantIdsOf, findNode, pathTo } from './location';

/** Alvo de um menu de contexto: pasta (nó da árvore) ou favorito. */
export type Target = { kind: 'folder'; node: FolderNode } | { kind: 'bookmark'; bm: Bookmark };
export const refOfTarget = (t: Target): ItemRef => (t.kind === 'folder' ? { kind: 'folder', id: t.node.id } : { kind: 'bookmark', id: t.bm.id });
const nameOfTarget = (t: Target): string => (t.kind === 'folder' ? t.node.name : t.bm.title || t.bm.url);

type Dlg =
  | { t: 'rename'; target: Target } | { t: 'edit'; target: Target } | { t: 'details'; target: Target }
  | { t: 'move'; targets: Target[] } | { t: 'copy'; targets: Target[] } | { t: 'del'; targets: Target[] } | { t: 'tags'; ids: string[] };

function RenameDialog({ current, label, onSave, onClose }: { current: string; label: string; onSave: (name: string) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const submit = async () => { if (!name.trim() || name.trim() === current) { onClose(); return; } setBusy(true); const ok = await onSave(name.trim()); setBusy(false); if (ok) onClose(); };
  return (
    <Modal title={`Renomear ${label}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={busy || !name.trim()} onClick={() => void submit()}>Renomear</Button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Novo nome">{(id) => <Input id={id} value={name} data-autofocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setName(e.target.value)} />}</Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function FolderDetails({ node, tree, onEdit, onClose }: { node: FolderNode; tree: FolderNode[]; onEdit: () => void; onClose: () => void }) {
  const rows: Array<[string, ReactNode]> = [
    ['Caminho', pathTo(tree, node.id).map((n) => n.name).join(' › ') || node.name],
    ['Subpastas', String(node.children.length)],
    ['Favoritos nesta pasta', String(node.bookmarkCount)],
    ['Favoritos com as subpastas', String(node.totalCount)],
    ['Verificação automática', node.excluded ? 'Ignorada (“não verificar automaticamente”)' : 'Normal'],
  ];
  return (
    <Modal title={node.name} onClose={onClose} footer={<><Button onClick={onClose}>Fechar</Button>{node.parentId !== null && <Button icon="edit" onClick={() => { onClose(); onEdit(); }}>Editar</Button>}</>}>
      <dl className="details">{rows.map(([k, v]) => <div key={k} className="details-row"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </Modal>
  );
}

/**
 * Menu de contexto ÚNICO de pastas e favoritos (Gerenciar: lista/miniaturas/árvore; Homepage: carrosséis e busca).
 * `build(alvos, abrir?)` devolve os grupos; `dialogs` precisa ser renderizado uma vez pela página.
 * Itens mínimos: Renomear, Editar, Detalhes, Copiar para…, Mover para…, Excluir (+ miniaturas, comparar, verificar links).
 */
export function useItemMenu({ tree, tags }: { tree: FolderNode[]; tags: Tag[] }) {
  const { settings, toast, attempt } = useApp();
  const ops = useItemOps();
  const openThumbs = useOpenThumbs();
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const trashOn = !!settings?.trash.enabled;

  const deleteNow = useCallback((ts: Target[]) => { void ops.remove(ts.map(refOfTarget), trashOn); }, [ops, trashOn]);
  const requestDelete = useCallback((ts: Target[]) => {
    if (ts.length > 1 || ts.some((t) => t.kind === 'folder') || settings?.general.confirmSingleDelete) setDlg({ t: 'del', targets: ts }); else deleteNow(ts);
  }, [deleteNow, settings?.general.confirmSingleDelete]);

  /** Favoritos de pastas e favoritos soltos (sem repetir). */
  const bookmarkIds = useCallback(async (ts: Target[]): Promise<string[]> => {
    const ids = new Set<string>();
    for (const t of ts) {
      if (t.kind === 'bookmark') { ids.add(t.bm.id); continue; }
      const live = findNode(tree, t.node.id) ?? t.node;
      for (const fid of descendantIdsOf(live)) for (const b of await api.bookmarks.inFolder(fid)) ids.add(b.id);
    }
    return [...ids];
  }, [tree]);

  /** Chamado DIRETO de um clique: a permissão de acesso aos sites é pedida antes de qualquer await. */
  const verifyLinks = useCallback((ts: Target[]) => {
    const asked = requestHostAccess();
    void (async () => {
      if (!(await asked) && !(await hasHostAccess())) { toast('Sem permissão de acesso aos sites não dá para verificar links.', 'error'); return; }
      const ids = await bookmarkIds(ts);
      if (!ids.length) { toast('Não há favoritos para verificar.', 'info'); return; }
      const s = await attempt(() => api.checks.linkStart(ids, true));
      if (s) { toast(`Verificando ${plural(ids.length, 'favorito', 'favoritos')}…`, 'info'); navigate('/checks/links'); }
    })();
  }, [attempt, bookmarkIds, toast]);

  const build = useCallback((targets: Target[], open: MenuItem[] = []): MenuGroup[] => {
    if (!targets.length) return [];
    const one = targets.length === 1 ? targets[0] : null;
    const folders = targets.filter((t): t is Extract<Target, { kind: 'folder' }> => t.kind === 'folder');
    const bms = targets.filter((t): t is Extract<Target, { kind: 'bookmark' }> => t.kind === 'bookmark');
    const topLevel = folders.some((f) => f.node.parentId === null); // pastas de topo do Chrome não mudam de nome, lugar nem somem
    const showDetails = one && (one.kind === 'folder' || settings?.ui.detailsPanel !== false);
    const edit: MenuItem[] = one ? [
      { label: 'Renomear', disabled: topLevel, onSelect: () => setDlg({ t: 'rename', target: one }) },
      { label: 'Editar', disabled: topLevel, onSelect: () => setDlg({ t: 'edit', target: one }) },
      ...(showDetails ? [{ label: 'Detalhes', onSelect: () => setDlg({ t: 'details', target: one }) }] : []),
    ] : [];
    const transfer: MenuItem[] = [
      { label: 'Copiar para…', onSelect: () => setDlg({ t: 'copy', targets }) },
      { label: 'Mover para…', disabled: topLevel, onSelect: () => setDlg({ t: 'move', targets }) },
      ...(bms.length ? [{ label: 'Tags…', onSelect: () => setDlg({ t: 'tags', ids: bms.map((b) => b.bm.id) }) }] : []),
    ];
    const tools: MenuItem[] = [
      ...(bms.length && !folders.length ? [{ label: bms.length > 1 ? 'Baixar miniaturas' : 'Baixar miniatura', onSelect: () => openThumbs({ urls: bms.map((b) => b.bm.url) }) }] : []),
      ...(folders.length === 1 && !bms.length ? [{ label: 'Baixar miniaturas da pasta…', onSelect: () => openThumbs({ folderId: folders[0].node.id }) }] : []),
      ...(folders.length === 2 && !bms.length ? [{ label: 'Comparar pastas', onSelect: () => navigate(`/checks/compare?a=${encodeURIComponent(folders[0].node.id)}&b=${encodeURIComponent(folders[1].node.id)}`) }] : []),
      ...(folders.length === 1 && !bms.length ? [{ label: 'Comparar com outra pasta…', onSelect: () => navigate(`/checks/compare?a=${encodeURIComponent(folders[0].node.id)}`) }] : []),
      { label: 'Verificar links quebrados', onSelect: () => verifyLinks(targets) },
    ];
    return [
      { items: open }, { items: edit }, { items: transfer }, { items: tools },
      { items: [{ label: 'Excluir', danger: true, disabled: topLevel, onSelect: () => requestDelete(targets) }] },
    ].filter((g) => g.items.length);
  }, [openThumbs, requestDelete, settings?.ui.detailsPanel, verifyLinks]);

  const disabledFor = (ts: Target[]) => new Set(ts.flatMap((t) => (t.kind === 'folder' ? [...descendantIdsOf(findNode(tree, t.node.id) ?? t.node)] : [])));
  const nameOfDest = (id: string) => findNode(tree, id)?.name ?? '';
  const close = () => setDlg(null);
  const folderOf = (t: Target): FolderNode | undefined => (t.kind === 'folder' ? findNode(tree, t.node.id) ?? t.node : undefined);

  const dialogs: ReactNode = dlg && (
    <>
      {dlg.t === 'rename' && <RenameDialog current={nameOfTarget(dlg.target)} label={dlg.target.kind === 'folder' ? 'pasta' : 'favorito'} onClose={close}
        onSave={async (name) => !!(await attempt(async () => { if (dlg.target.kind === 'folder') await api.folders.rename(dlg.target.node.id, name); else await api.bookmarks.update(dlg.target.bm.id, { title: name }); return true; }))} />}
      {dlg.t === 'edit' && dlg.target.kind === 'bookmark' && (() => { const b = dlg.target.bm; return <BookmarkDialog initial={b} tags={tags} onClose={close} onSave={async (f) => !!(await attempt(() => api.bookmarks.update(b.id, f)))} />; })()}
      {dlg.t === 'edit' && dlg.target.kind === 'folder' && (() => { const f = dlg.target.node; return (
        <FolderDialog initial={f} onClose={close} onSave={async (name, excluded) => !!(await attempt(async () => {
          if (name.trim() !== f.name) await api.folders.rename(f.id, name);
          if (excluded !== !!f.excluded) await api.folders.setExcluded(f.id, excluded);
          return true;
        }))} />); })()}
      {dlg.t === 'details' && dlg.target.kind === 'bookmark' && (() => { const b = dlg.target.bm; return <DetailsModal bookmark={b} tags={tags} folderPath={pathTo(tree, b.folderId).map((n) => n.name)} onClose={close} onEdit={() => setDlg({ t: 'edit', target: { kind: 'bookmark', bm: b } })} />; })()}
      {dlg.t === 'details' && dlg.target.kind === 'folder' && (() => { const n = folderOf(dlg.target)!; return <FolderDetails node={n} tree={tree} onClose={close} onEdit={() => setDlg({ t: 'edit', target: { kind: 'folder', node: n } })} />; })()}
      {dlg.t === 'move' && <FolderPickerModal title="Mover para…" tree={tree} disabled={disabledFor(dlg.targets)} onClose={close} onPick={(fid) => { const ts = dlg.targets; close(); void ops.move(ts.map(refOfTarget), fid, nameOfDest(fid)); }} />}
      {dlg.t === 'copy' && <FolderPickerModal title="Copiar para…" confirmLabel="Copiar aqui" tree={tree} onClose={close} onPick={(fid) => { const ts = dlg.targets; close(); void ops.copy(ts.map(refOfTarget), fid, nameOfDest(fid)); }} />}
      {dlg.t === 'del' && <ConfirmModal danger title="Excluir" confirmLabel="Excluir" onClose={close} onConfirm={() => deleteNow(dlg.targets)}
        text={`${plural(dlg.targets.length, 'item será excluído', 'itens serão excluídos')}${dlg.targets.some((t) => t.kind === 'folder') ? ', incluindo tudo dentro das pastas' : ''}.${trashOn ? ' Ficam na lixeira e podem ser restaurados.' : ' Isso não pode ser desfeito.'}`} />}
      {dlg.t === 'tags' && <BatchTagsModal tags={tags} onClose={close} onApply={(add, remove) => void attempt(async () => { await api.tags.apply(dlg.ids, add, remove); toast('Tags atualizadas.', 'success'); })} />}
    </>
  );
  return { build, dialogs };
}
