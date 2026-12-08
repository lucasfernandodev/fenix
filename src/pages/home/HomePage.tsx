import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { useItemOps } from '@/ui-core/manager-ops';
import { Button, EmptyState, Spinner } from '@/components/ui';
import { BatchTagsModal, BookmarkDialog, FolderDialog } from '@/components/dialogs/EditDialogs';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { DetailsModal } from '@/components/dialogs/DetailsModal';
import { SearchView } from '@/pages/search/SearchPage';
import { joinPath } from '@/core/paths';
import { descendantIdsOf, findNode, pathTo } from '@/pages/manager/location';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import type { FolderNode } from '@/core/types';
import { plural } from '@/core/i18n';
import type { Bookmark, Folder } from '@/core/types';
import type { CarouselConfig, CarouselView } from '@/modules/home/service';
import { BookmarkCard, Carousel, type CardActions } from './Carousel';
import { TopSites } from './TopSites';

function SessionOffer() {
  const { rev, settings, attempt, toast } = useApp();
  const offer = useAsync(() => api.sessions.offer(), [rev.meta, rev.settings]);
  const o = offer.data;
  if (!settings?.sessions.enabled || !o) return null;
  return (
    <div className="card row" role="status" style={{ gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', margin: '0 auto 12px', maxWidth: 720 }}>
      <span>{plural(o.missing, 'aba da sessão anterior não está aberta', 'abas da sessão anterior não estão abertas')}.</span>
      <span className="row" style={{ gap: 8 }}>
        <Button variant="primary" onClick={() => void attempt(async () => { const r = await api.sessions.open(o.id, { skipOpen: true, lazy: true }); toast(`${plural(r.opened, 'aba restaurada', 'abas restauradas')}.`, 'success'); await api.sessions.dismiss(o.id); })}>Restaurar</Button>
        <Button onClick={() => void attempt(() => api.sessions.dismiss(o.id))}>Agora não</Button>
      </span>
    </div>
  );
}

const namesOf = (t: FolderNode[], id: string): string[] => pathTo(t, id).map((n) => n.name);

type Dialog =
  | { t: 'add'; folderId: string } | { t: 'edit'; b: Bookmark } | { t: 'details'; b: Bookmark } | { t: 'move'; ids: string[] }
  | { t: 'pick'; index: number | 'new' } | { t: 'tags' }
  | { t: 'folderEdit'; f: Folder } | { t: 'folderMove'; f: Folder } | { t: 'folderDel'; f: Folder };

/** Homepage: campo de pesquisa central, Mais visitados e carrosséis de pastas, sobre uma imagem de fundo opcional (local ao dispositivo). */
export function HomePage() {
  const { rev, settings, updateSettings, attempt, toast } = useApp();
  const ops = useItemOps();
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const items = (settings?.carousels.items ?? []) as CarouselConfig[];
  const cars = useAsync(() => api.home.carousels(), [rev.bookmark, rev.folder, rev.tag, rev.settings]);
  const tree = useAsync(() => api.folders.tree(), [rev.folder, rev.bookmark]);
  const tags = useAsync(() => api.tags.list(), [rev.tag]);
  const bg = useAsync(() => api.home.background(), [settings?.homepage.backgroundVersion]);
  const trashOn = settings?.trash.enabled ?? true;
  const tagList = tags.data ?? [];
  const views: CarouselView[] = cars.data ?? [];

  useEffect(() => { if (searching) setSelected(new Set()); }, [searching]);
  const setItems = useCallback((next: CarouselConfig[]) => updateSettings({ carousels: { items: next } }), [updateSettings]);
  const patch = (i: number, p: Partial<CarouselConfig>) => void setItems(items.map((c, k) => (k === i ? { ...c, ...p } : c)));

  const actions: CardActions = useMemo(() => ({
    folderEdit: (f) => setDialog({ t: 'folderEdit', f }), folderMove: (f) => setDialog({ t: 'folderMove', f }), folderRemove: (f) => setDialog({ t: 'folderDel', f }),
    select: (id, on) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; }),
    edit: (b) => setDialog({ t: 'edit', b }), details: (b) => setDialog({ t: 'details', b }), moveTo: (b) => setDialog({ t: 'move', ids: [b.id] }),
    remove: (b) => void ops.remove([{ kind: 'bookmark', id: b.id }], trashOn),
    drop: (its, folderId, name, copy) => void (copy ? ops.copy : ops.move)(its, folderId, name),
  }), [ops, trashOn]);

  const reorderDrop = (to: number) => {
    const from = dragIdx; setDragIdx(null);
    if (from === null || from < 0 || from === to) return;
    const next = [...items]; const [m] = next.splice(from, 1); next.splice(to, 0, m); void setItems(next);
  };
  const pick = (folderId: string) => {
    const d = dialog; setDialog(null);
    if (d?.t !== 'pick') return;
    const path = joinPath(namesOf(tree.data ?? [], folderId));
    if (d.index === 'new') void setItems([...items, { folderPath: path, hidden: false, layout: settings!.carousels.defaultLayout, itemsVisible: settings!.carousels.defaultVisible, thumbs: false, sort: 'default' }]);
    else patch(d.index, { folderPath: path });
  };

  if (!settings) return <div className="center" style={{ padding: 48 }}><Spinner /></div>;
  const h = settings.homepage;
  const all = views.flatMap((v) => v.items.flatMap((it) => (it.kind === 'bookmark' ? [it.bookmark] : [])));
  const selBookmarks = all.filter((b) => selected.has(b.id));
  const clear = () => setSelected(new Set());
  const detailsPath = (b: Bookmark) => namesOf(tree.data ?? [], b.folderId);

  return (
    <div className="home" data-searching={searching || undefined}
      style={{ ['--search-opacity' as string]: h.searchOpacity / 100, ['--car-opacity' as string]: h.carouselOpacity / 100, ['--car-blur' as string]: `${h.carouselBlur}px`, ['--search-blur' as string]: `${h.searchBlur}px` } as React.CSSProperties}>
      {h.background && bg.data && <div className="home-bg" aria-hidden="true" style={{ backgroundImage: `url(${bg.data})`, opacity: h.backgroundOpacity / 100 }} />}
      <div className="home-search"><SearchView hero onActive={setSearching} renderResults={(found) => (
        <div className="results-grid">
          {found.map((b) => <BookmarkCard key={b.id} b={b} layout="result" source="search" sourceFolderId={b.folderId} subtitle={`${b.domain} · ${namesOf(tree.data ?? [], b.folderId).join(' / ')}`} tags={tagList} selected={selected.has(b.id)} anySelected={selected.size > 0} actions={actions} openInBackground={settings.general.openInBackground} domainRank={settings.priorities.domains[b.domain]} />)}
        </div>
      )} /></div>
      {!searching && (
        <div className="home-body">
          <SessionOffer />
          {h.topSites && <TopSites />}
          {views.length === 0 && !cars.loading && (
            <EmptyState icon="folder" title="Nenhum carrossel ainda">Carrosséis mostram o conteúdo de uma pasta direto na Homepage.
              <div style={{ marginTop: 12 }}><Button variant="primary" icon="plus" onClick={() => setDialog({ t: 'pick', index: 'new' })}>Adicionar carrossel</Button></div></EmptyState>
          )}
          {views.map((v) => (
            <Carousel key={v.index} view={v} tags={tagList} selected={selected} actions={actions} openInBackground={settings.general.openInBackground} priorities={settings.priorities.domains}
              onConfig={(p) => patch(v.index, p)} onAdd={() => v.folder && setDialog({ t: 'add', folderId: v.folder.id })} onChangeFolder={() => setDialog({ t: 'pick', index: v.index })}
              onRemove={() => { const prev = items; void setItems(items.filter((_, k) => k !== v.index)); toast('Carrossel removido (a pasta continua intacta).', 'success', { label: 'Desfazer', run: () => { void setItems(prev); } }); }}
              reorder={{ onStart: setDragIdx, onDrop: reorderDrop, draggingIndex: dragIdx }} />
          ))}
          {views.length > 0 && <div className="home-add"><Button size="sm" icon="plus" onClick={() => setDialog({ t: 'pick', index: 'new' })}>Adicionar carrossel</Button></div>}
        </div>
      )}
      {selected.size > 0 && !searching && (
        <div className="selbar selbar--float" role="toolbar" aria-label="Seleção">
          <span>{plural(selected.size, 'selecionado', 'selecionados')}</span>
          <Button size="sm" onClick={() => setDialog({ t: 'move', ids: [...selected] })}>Mover para…</Button>
          <Button size="sm" onClick={() => setDialog({ t: 'tags' })}>Tags</Button>
          <Button size="sm" variant="danger" onClick={() => void ops.remove([...selected].map((id) => ({ kind: 'bookmark' as const, id })), trashOn).then((ok) => ok && clear())}>Excluir</Button>
          <Button size="sm" variant="ghost" onClick={clear}>Limpar</Button>
        </div>
      )}
      {dialog?.t === 'add' && <BookmarkDialog tags={tagList} onClose={() => setDialog(null)} onSave={async (f) => !!(await attempt(() => api.bookmarks.create({ ...f, folderId: dialog.folderId })))} />}
      {dialog?.t === 'edit' && <BookmarkDialog initial={dialog.b} tags={tagList} onClose={() => setDialog(null)} onSave={async (f) => !!(await attempt(() => api.bookmarks.update(dialog.b.id, f)))} />}
      {dialog?.t === 'details' && <DetailsModal bookmark={dialog.b} folderPath={detailsPath(dialog.b)} tags={tagList} onEdit={() => setDialog({ t: 'edit', b: dialog.b })} onClose={() => setDialog(null)} />}
      {dialog?.t === 'move' && <FolderPickerModal title="Mover para…" tree={tree.data ?? []} onClose={() => setDialog(null)}
        onPick={(id) => { const ids = dialog.ids; setDialog(null); const name = namesOf(tree.data ?? [], id).slice(-1)[0] ?? ''; void ops.move(ids.map((i) => ({ kind: 'bookmark' as const, id: i })), id, name).then((ok) => ok && clear()); }} />}
      {dialog?.t === 'pick' && <FolderPickerModal title={dialog.index === 'new' ? 'Pasta do novo carrossel' : 'Alterar pasta do carrossel'} confirmLabel="Usar esta pasta" tree={tree.data ?? []} onClose={() => setDialog(null)} onPick={pick} />}
      {dialog?.t === 'folderEdit' && <FolderDialog initial={dialog.f} onClose={() => setDialog(null)} onSave={async (name, excluded) => !!(await attempt(async () => {
        if (name.trim() !== dialog.f.name) await api.folders.rename(dialog.f.id, name);
        if (excluded !== !!dialog.f.excluded) await api.folders.setExcluded(dialog.f.id, excluded);
        return true;
      }))} />}
      {dialog?.t === 'folderMove' && <FolderPickerModal title={`Mover “${dialog.f.name}” para…`} tree={tree.data ?? []} disabled={(() => { const n = findNode(tree.data ?? [], dialog.f.id); return n ? descendantIdsOf(n) : new Set([dialog.f.id]); })()} onClose={() => setDialog(null)}
        onPick={(id) => { const f = dialog.f; setDialog(null); const name = namesOf(tree.data ?? [], id).slice(-1)[0] ?? ''; void ops.move([{ kind: 'folder', id: f.id }], id, name); }} />}
      {dialog?.t === 'folderDel' && <ConfirmModal danger title="Excluir pasta" confirmLabel="Excluir" text={`Excluir “${dialog.f.name}” e tudo que há dentro dela?${trashOn ? ' Ela vai para a lixeira e pode ser restaurada.' : ''}`} onClose={() => setDialog(null)} onConfirm={() => void ops.remove([{ kind: 'folder', id: dialog.f.id }], trashOn)} />}
      {dialog?.t === 'tags' && <BatchTagsModal tags={tagList} onClose={() => setDialog(null)} onApply={(add, remove) => void attempt(async () => { await api.tags.apply(selBookmarks.map((b) => b.id), add, remove); toast('Tags atualizadas.', 'success'); })} />}
    </div>
  );
}
