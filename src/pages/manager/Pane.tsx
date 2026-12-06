import { useThumbs } from '@/ui-core/thumbs';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { dragging, endDrag, startDrag, useDragging, wantsCopy, zoneOf } from '@/ui-core/dnd';
import { useItemOps } from '@/ui-core/manager-ops';
import { faviconUrl } from '@/ui-core/favicon';
import { InfoTip, Button, EmptyState, Icon, Input, MenuPopup, Spinner, type MenuGroup } from '@/components/ui';
import { useOpenThumbs } from '@/components/ThumbsModal';
import { FolderCollage, FolderThumb, ThumbBox } from '@/components/ThumbBox';
import { navigate } from '@/ui-core/router';
import { openUrl } from '@/ui-core/browser';
import { BatchTagsModal, BookmarkDialog, FolderDialog } from '@/components/dialogs/EditDialogs';
import { DetailsModal } from '@/components/dialogs/DetailsModal';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { FolderPickerModal } from '@/components/dialogs/FolderPicker';
import { plural } from '@/core/i18n';
import type { Bookmark, FolderNode, ItemRef, Tag } from '@/core/types';
import { descendantIdsOf, findNode, folderEntries, keyOf, locLabel, pathTo, refOf, resolveLoc, titleOf, type Entry, type Loc, type PaneState } from './location';

export interface PaneHandle {
  selection(): ItemRef[];
  folder(): FolderNode | undefined;
  clearSelection(): void;
  focus(): void;
}
interface Props {
  id: string; state: PaneState; onState: (s: PaneState) => void;
  tree: FolderNode[]; tags: Tag[]; view: 'list' | 'thumbs';
  /** Painel do Reorganizar: abas de local, seletor de local, estado ativo. */
  dual: boolean; active: boolean; onActivate: () => void;
  /** Sem a barra de local (usado pela página Busca). */
  bare?: boolean;
}
type Dialog =
  | { t: 'bookmark'; edit?: Bookmark } | { t: 'folder'; edit?: FolderNode }
  | { t: 'move'; items: ItemRef[]; disabled?: Set<string> } | { t: 'copy'; items: ItemRef[] } | { t: 'jump' }
  | { t: 'del'; items: ItemRef[] } | { t: 'tags' } | { t: 'details'; bm: Bookmark };
type Hint = { key: string; zone: 'before' | 'inside' | 'after'; copy: boolean } | { key: 'pane'; zone: 'pane'; copy: boolean } | { key: string; zone: 'tab'; copy: boolean };

export const Pane = forwardRef<PaneHandle, Props>(function Pane({ id, state, onState, tree, tags, view, dual, active, onActivate, bare }, ref) {
  const { rev, settings, toast, attempt } = useApp();
  const ops = useItemOps();
  const drag = useDragging();
  const rootRef = useRef<HTMLDivElement>(null);
  const loc = resolveLoc(state.tabs[state.active] ?? { kind: 'folder', ref: null }, tree, tags);
  const node = loc.kind === 'folder' ? findNode(tree, loc.ref) : undefined;

  const data = useAsync<Bookmark[]>(() => {
    if (loc.kind === 'folder') return loc.ref ? api.bookmarks.inFolder(loc.ref) : Promise.resolve([]);
    if (loc.kind === 'tag') return api.bookmarks.find({ tagId: loc.ref ?? '' });
    return api.bookmarks.find({ query: loc.ref ?? '' });
  }, [loc.kind, loc.ref, rev.bookmark, rev.tag]);

  const [filter, setFilter] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; e: Entry } | null>(null);
  const openThumbs = useOpenThumbs();
  const [hint, setHint] = useState<Hint | null>(null);
  const [searchText, setSearchText] = useState(loc.kind === 'search' ? loc.ref ?? '' : '');

  const all: Entry[] = useMemo(() => {
    const bms = data.data ?? [];
    return loc.kind === 'folder' && node ? folderEntries(node, bms) : bms.map((bm): Entry => ({ kind: 'bookmark', bm, position: bm.position }));
  }, [data.data, node, loc.kind]);
  const q = filter.trim().toLowerCase();
  const entries = useMemo(() => (q ? all.filter((e) => (e.kind === 'folder' ? e.node.name : `${e.bm.title} ${e.bm.url}`).toLowerCase().includes(q)) : all), [all, q]);
  const byKey = useMemo(() => new Map(all.map((e) => [keyOf(e), e])), [all]);
  const selected = entries.filter((e) => sel.has(keyOf(e)));

  useEffect(() => { setSel(new Set()); setCursor(null); setFilter(''); anchor.current = null; setSearchText(loc.kind === 'search' ? loc.ref ?? '' : ''); }, [loc.kind, loc.ref]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSel((s) => { const n = new Set([...s].filter((k) => byKey.has(k))); return n.size === s.size ? s : n; }); }, [byKey]);
  useEffect(() => { if (!drag) setHint(null); }, [drag]);
  useEffect(() => { if (cursor) rootRef.current?.querySelector(`[data-key="${CSS.escape(cursor)}"]`)?.scrollIntoView({ block: 'nearest' }); }, [cursor]);

  useImperativeHandle(ref, () => ({
    selection: () => selected.map(refOf), folder: () => node, clearSelection: () => setSel(new Set()), focus: () => rootRef.current?.focus(),
  }), [selected, node]);

  // Histórico de locais por aba (botão Voltar). Qualquer mudança de local — duplo clique, caminho, árvore, seletor — entra nele.
  const hist = useRef(new Map<number, Loc[]>());
  const prev = useRef<{ tab: number; key: string; loc: Loc } | null>(null);
  const backing = useRef(false);
  const locKey = `${loc.kind}:${loc.ref ?? ''}`;
  const [histLen, setHistLen] = useState(0);
  useEffect(() => {
    const p = prev.current;
    if (p && p.tab === state.active && p.key !== locKey) {
      if (backing.current) backing.current = false;
      else { const h = hist.current.get(p.tab) ?? []; hist.current.set(p.tab, [...h, p.loc].slice(-50)); }
    }
    prev.current = { tab: state.active, key: locKey, loc };
    setHistLen(hist.current.get(state.active)?.length ?? 0);
  }, [locKey, state.active]); // eslint-disable-line react-hooks/exhaustive-deps
  const goBack = () => {
    const h = hist.current.get(state.active) ?? []; const last = h[h.length - 1]; if (!last) return;
    hist.current.set(state.active, h.slice(0, -1)); backing.current = true;
    onState({ ...state, tabs: state.tabs.map((t, i) => (i === state.active ? resolveLoc(last, tree, tags) : t)) });
  };
  const setLoc = (l: Loc) => onState({ ...state, tabs: state.tabs.map((t, i) => (i === state.active ? l : t)) });
  const openEntry = (e: Entry) => { if (e.kind === 'folder') setLoc({ kind: 'folder', ref: e.node.id }); else window.open(e.bm.url, '_blank', 'noopener'); };
  const up = () => { if (node?.parentId) setLoc({ kind: 'folder', ref: node.parentId }); };

  // ---- seleção
  const pick = (e: Entry, ev: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    const k = keyOf(e);
    setCursor(k);
    if (ev.shiftKey && anchor.current) {
      const keys = entries.map(keyOf); const a = keys.indexOf(anchor.current), b = keys.indexOf(k);
      if (a >= 0 && b >= 0) { setSel(new Set(keys.slice(Math.min(a, b), Math.max(a, b) + 1))); return; }
    }
    anchor.current = k;
    if (ev.ctrlKey || ev.metaKey) setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    else setSel(new Set([k]));
  };

  // ---- exclusão
  const deleteItems = (items: ItemRef[]) => void ops.remove(items, !!settings?.trash.enabled).then((ok) => { if (ok) setSel(new Set()); });
  const requestDelete = (items: ItemRef[]) => {
    if (!items.length) return;
    if (items.length > 1 || items.some((i) => i.kind === 'folder') || settings?.general.confirmSingleDelete) setDialog({ t: 'del', items }); else deleteItems(items);
  };

  // ---- arrastar
  const draggedNodes = (items: ItemRef[]) => items.filter((i) => i.kind === 'folder').map((i) => findNode(tree, i.id)).filter((n): n is FolderNode => !!n);
  const canInto = (items: ItemRef[], dest: FolderNode) => draggedNodes(items).every((n) => !descendantIdsOf(n).has(dest.id));
  const onItemDragStart = (ev: React.DragEvent, e: Entry) => {
    const k = keyOf(e);
    const group = sel.has(k) ? selected : [e];
    if (!sel.has(k)) { setSel(new Set([k])); setCursor(k); }
    startDrag(ev, { items: group.map(refOf), source: id, sourceFolderId: node?.id ?? null }, group.length > 1 ? plural(group.length, 'item', 'itens') : titleOf(e));
  };
  const place = (ev: React.DragEvent, e: Entry | null, el: HTMLElement | null): Hint | null => {
    const p = dragging(); if (!p) return null;
    const copy = wantsCopy(ev);
    if (e && e.kind === 'folder' && el) {
      const z = zoneOf(ev, el, view === 'thumbs', loc.kind === 'folder');
      if (z === 'inside') return canInto(p.items, e.node) ? { key: keyOf(e), zone: 'inside', copy } : null;
      return loc.kind === 'folder' ? { key: keyOf(e), zone: z, copy } : null;
    }
    if (e && el && loc.kind === 'folder') return { key: keyOf(e), zone: zoneOf(ev, el, view === 'thumbs', false), copy };
    return null;
  };
  const perform = (ev: React.DragEvent, h: Hint, e: Entry | null) => {
    const p = dragging(); if (!p) return;
    const copy = wantsCopy(ev);
    endDrag(); setHint(null);
    if (h.zone === 'tab') { const dest = findNode(tree, h.key); if (dest) void (copy ? ops.copy : ops.move)(p.items, dest.id, dest.name); return; }
    if (h.zone === 'pane') { if (node) void (copy ? ops.copy : ops.move)(p.items, node.id, node.name); return; }
    if (!e) return;
    if (h.zone === 'inside' && e.kind === 'folder') { void (copy ? ops.copy : ops.move)(p.items, e.node.id, e.node.name); return; }
    if (!node) return;
    const idx = h.zone === 'before' ? e.position : e.position + 1;
    const movedBefore = copy ? 0 : p.items.filter((it) => { const x = byKey.get(`${it.kind}:${it.id}`); return x && x.position < idx; }).length;
    void (copy ? ops.copy : ops.move)(p.items, node.id, node.name, idx - movedBefore);
  };
  const itemDnd = (e: Entry) => ({
    draggable: true,
    onDragStart: (ev: React.DragEvent) => onItemDragStart(ev, e),
    onDragOver: (ev: React.DragEvent) => {
      const h = place(ev, e, ev.currentTarget as HTMLElement);
      if (!h) { setHint((c) => (c && c.key === keyOf(e) ? null : c)); return; }
      ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = h.copy ? 'copy' : 'move'; setHint(h);
    },
    onDragLeave: (ev: React.DragEvent) => { if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node)) setHint((c) => (c && c.key === keyOf(e) ? null : c)); },
    onDrop: (ev: React.DragEvent) => { const h = place(ev, e, ev.currentTarget as HTMLElement); if (!h) return; ev.preventDefault(); ev.stopPropagation(); perform(ev, h, e); },
  });
  const paneDnd = {
    onDragOver: (ev: React.DragEvent) => {
      const p = dragging(); if (!p || !node) return;
      ev.preventDefault(); ev.dataTransfer.dropEffect = wantsCopy(ev) ? 'copy' : 'move'; setHint({ key: 'pane', zone: 'pane', copy: wantsCopy(ev) });
    },
    onDragLeave: (ev: React.DragEvent) => { if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node)) setHint((c) => (c && c.key === 'pane' ? null : c)); },
    onDrop: (ev: React.DragEvent) => { if (!dragging() || !node) return; ev.preventDefault(); perform(ev, { key: 'pane', zone: 'pane', copy: wantsCopy(ev) }, null); },
  };

  // ---- teclado
  const onKeyDown = (ev: React.KeyboardEvent) => {
    if ((ev.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return;
    const keys = entries.map(keyOf);
    const i = cursor ? keys.indexOf(cursor) : -1;
    const go = (n: number) => { const k = keys[Math.max(0, Math.min(keys.length - 1, n))]; if (!k) return; ev.preventDefault(); const e = byKey.get(k) as Entry; pick(e, { ctrlKey: false, metaKey: false, shiftKey: ev.shiftKey }); };
    if (ev.key === 'ArrowDown' || (view === 'thumbs' && ev.key === 'ArrowRight')) go(i + 1);
    else if (ev.key === 'ArrowUp' && ev.altKey) { ev.preventDefault(); up(); }
    else if (ev.key === 'ArrowUp' || (view === 'thumbs' && ev.key === 'ArrowLeft')) go(i - 1);
    else if (ev.key === 'Home') go(0); else if (ev.key === 'End') go(keys.length - 1);
    else if (ev.key === 'Enter' && cursor) { ev.preventDefault(); const e = byKey.get(cursor); if (e) openEntry(e); }
    else if (ev.key === ' ' && cursor) { ev.preventDefault(); const e = byKey.get(cursor); if (e) pick(e, { ctrlKey: true, metaKey: false, shiftKey: false }); }
    else if (ev.key === 'Backspace') { ev.preventDefault(); if (ev.shiftKey) goBack(); else up(); }
    else if (ev.key === 'Delete') { ev.preventDefault(); requestDelete(selected.map(refOf)); }
    else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'a') { ev.preventDefault(); setSel(new Set(keys)); }
  };

  // ---- abas de local
  const tabLabel = (l: Loc) => locLabel(resolveLoc(l, tree, tags), tree, tags);
  const addTab = () => onState({ tabs: [...state.tabs, loc].slice(0, 12), active: Math.min(state.tabs.length, 11) });
  const closeTab = (i: number) => { if (state.tabs.length < 2) return; const tabs = state.tabs.filter((_, j) => j !== i); onState({ tabs, active: Math.min(i < state.active ? state.active - 1 : state.active, tabs.length - 1) }); };

  const path = node ? pathTo(tree, node.id) : [];
  const ui = settings?.ui;
  const fav = (e: Entry) => e.kind === 'folder' ? <Icon name="folder" size={thumbs() ? 28 : 16} /> : ui?.showFavicons === false ? null : <img className="fav" src={faviconUrl(e.bm.url, thumbs() ? 64 : 32)} alt="" width={thumbs() ? 32 : 16} height={thumbs() ? 32 : 16} loading="lazy" />;
  function thumbs() { return view === 'thumbs'; }
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const thumbMap = useThumbs(view === 'thumbs' ? entries.flatMap((e) => (e.kind === 'bookmark' ? [e.bm.url] : [])) : [], view === 'thumbs');

  // colagem das pastas (só no modo miniatura e com a opção ligada)
  const wantPreviews = view === 'thumbs' && settings?.manager.folderPreviews !== false;
  const folderIds = useMemo(() => (wantPreviews ? entries.flatMap((e) => (e.kind === 'folder' ? [e.node.id] : [])) : []), [entries, wantPreviews]);
  const previews = useAsync(async (): Promise<Record<string, Array<{ url: string; thumb?: string }>>> => (folderIds.length ? api.thumbs.folderPreviews(folderIds) : {}), [folderIds.join('|'), rev.thumb, rev.bookmark]);
  // colunas: 0 = automático; número fixo = no máximo N, reduzido quando o painel não comporta (cartões nunca ficam menores que 96 px)
  const bodyRef = useRef<HTMLDivElement>(null);
  const perRow = settings?.manager.cardsPerRow ?? 0;
  const [cols, setCols] = useState(0);
  useEffect(() => {
    const el = bodyRef.current; if (!el || view !== 'thumbs' || !perRow) { setCols(0); return; }
    const calc = () => { const w = el.clientWidth - 24; setCols(Math.max(1, Math.min(perRow, Math.floor((w + 12) / (96 + 12))))); };
    calc(); const ro = new ResizeObserver(calc); ro.observe(el); return () => ro.disconnect();
  }, [perRow, view]);

  // clicar em área vazia do painel (ou, no modo de painel único, em qualquer lugar fora dele e fora de janelas/menus) tira o foco do item
  const clearFocus = () => { setSel(new Set()); setCursor(null); anchor.current = null; };
  useEffect(() => {
    if (dual) return;
    const down = (ev: MouseEvent) => {
      const t = ev.target as HTMLElement | null;
      if (!t || rootRef.current?.contains(t) || t.closest('[role=dialog],[role=menu],.modal,.menu-pop,[role=tree],[role=tooltip]')) return;
      setSel((s) => (s.size ? new Set() : s)); setCursor(null);
    };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [dual]);

  const renderEntry = (e: Entry) => {
    const k = keyOf(e); const on = sel.has(k); const h = hint && hint.key === k && hint.zone !== 'pane' && hint.zone !== 'tab' ? hint : null;
    const bm = e.kind === 'bookmark' ? e.bm : null;
    const actions = (
      <div className="item-actions">
        {e.kind === 'bookmark' && ui?.detailsPanel !== false && <Button size="sm" variant="ghost" icon="info" aria-label={`Detalhes de ${titleOf(e)}`} title="Detalhes e relacionados" onClick={(ev) => { ev.stopPropagation(); setDialog({ t: 'details', bm: e.bm }); }} />}
        <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${titleOf(e)}`} title="Editar" onClick={(ev) => { ev.stopPropagation(); setDialog(e.kind === 'folder' ? { t: 'folder', edit: e.node } : { t: 'bookmark', edit: e.bm }); }} />
        <Button size="sm" variant="ghost" icon="move" aria-label={`Mover ${titleOf(e)}`} title="Mover para…" onClick={(ev) => { ev.stopPropagation(); setDialog({ t: 'move', items: [refOf(e)], disabled: e.kind === 'folder' ? descendantIdsOf(e.node) : undefined }); }} />
        <Button size="sm" variant="ghost" icon="trash" aria-label={`Excluir ${titleOf(e)}`} title="Excluir" onClick={(ev) => { ev.stopPropagation(); requestDelete([refOf(e)]); }} />
      </div>
    );
    const common = { 'onContextMenu': (ev: React.MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); if (!sel.has(k)) { setSel(new Set([k])); anchor.current = k; } setCursor(k); setMenu({ x: ev.clientX, y: ev.clientY, e }); }, 'data-key': k, 'data-selected': on || undefined, 'data-cursor': cursor === k || undefined, 'data-drop': h?.zone, 'data-copy': h?.copy || undefined, 'aria-selected': on, onClick: (ev: React.MouseEvent) => pick(e, ev), onDoubleClick: () => openEntry(e), ...itemDnd(e) };
    const check = <input type="checkbox" tabIndex={-1} aria-label={`Selecionar ${titleOf(e)}`} checked={on} onClick={(ev) => ev.stopPropagation()} onChange={() => pick(e, { ctrlKey: true, metaKey: false, shiftKey: false })} />;
    const tagsLine = bm && ui?.showTagsOnCards !== false && bm.tags.length > 0 && <div className="tagline">{bm.tags.map((t) => tagMap.get(t)).filter(Boolean).map((t) => <span key={t!.id} className="tagchip tagchip--static" style={{ ['--tag' as string]: t!.color }}>{t!.name}</span>)}</div>;
    if (view === 'thumbs') {
      return (
        <div key={k} role="option" className="card-item" {...common}>
          <div className="card-item-top">{check}{actions}</div>
          {e.kind === 'bookmark'
            ? <ThumbBox src={thumbMap[e.bm.url]} url={e.bm.url} seed={e.bm.domain || e.bm.url} />
            : wantPreviews && previews.data?.[e.node.id]?.length ? <FolderCollage items={previews.data[e.node.id]} seed={e.node.name} /> : <FolderThumb seed={e.node.name} />}
          <div className="card-item-title truncate">{titleOf(e)}{(e.kind === 'folder' ? e.node.excluded : e.bm.excluded) && <span className="badge" style={{ marginLeft: 6 }}>ignorado</span>}</div>
          {(e.kind === 'folder' || ui?.showDomainOnCards !== false) && <div className="bm-url truncate">{e.kind === 'folder' ? plural(e.node.totalCount, 'favorito', 'favoritos') : e.bm.domain}</div>}
        </div>
      );
    }
    return (
      <div key={k} role="option" className="bm-row" {...common}>
        {check}{fav(e)}
        <div className="grow">
          <div className="bm-title truncate">{titleOf(e)}{(e.kind === 'folder' ? e.node.excluded : e.bm.excluded) && <span className="badge" style={{ marginLeft: 8 }}>ignorado</span>}</div>
          <div className="bm-url truncate">{e.kind === 'folder' ? `${plural(e.node.totalCount, 'favorito', 'favoritos')}${e.node.children.length ? ` · ${plural(e.node.children.length, 'subpasta', 'subpastas')}` : ''}` : e.bm.url}</div>
          {tagsLine}
        </div>
        {actions}
      </div>
    );
  };

  /** Menu de contexto: age no que está selecionado (se o item clicado não estava, ele passa a ser o único selecionado). */
  const menuGroups = (e: Entry): MenuGroup[] => {
    const group = sel.has(keyOf(e)) ? selected : [e];
    const refs = group.map(refOf); const bms = group.flatMap((x) => (x.kind === 'bookmark' ? [x.bm] : []));
    const disabled = new Set(group.filter((x) => x.kind === 'folder').flatMap((x) => [...descendantIdsOf((x as { node: FolderNode }).node)]));
    const one = group.length === 1 ? group[0] : null;
    const head: MenuGroup['items'] = !one ? [] : one.kind === 'folder'
      ? [{ label: 'Abrir pasta', onSelect: () => openEntry(one) }]
      : [{ label: 'Abrir em nova aba', onSelect: () => openUrl(one.bm.url, !!settings?.general.openInBackground) }, { label: 'Abrir em segundo plano', onSelect: () => openUrl(one.bm.url, true) },
         { label: 'Copiar endereço', onSelect: () => { void navigator.clipboard?.writeText(one.bm.url).then(() => toast('Endereço copiado.', 'success')).catch(() => toast('Não foi possível copiar.', 'error')); } }];
    const edit: MenuGroup['items'] = !one ? [] : [
      ...(one.kind === 'bookmark' && ui?.detailsPanel !== false ? [{ label: 'Detalhes e relacionados', onSelect: () => setDialog({ t: 'details', bm: one.bm }) }] : []),
      { label: 'Editar', onSelect: () => setDialog(one.kind === 'folder' ? { t: 'folder', edit: one.node } : { t: 'bookmark', edit: one.bm }) },
    ];
    const folders = group.flatMap((x) => (x.kind === 'folder' ? [x.node] : []));
    return [
      { items: head }, { items: edit },
      { items: [
        { label: 'Mover para…', onSelect: () => setDialog({ t: 'move', items: refs, disabled }) },
        { label: 'Copiar para…', onSelect: () => setDialog({ t: 'copy', items: refs }) },
        ...(bms.length ? [{ label: 'Tags…', onSelect: () => setDialog({ t: 'tags' }) }] : []),
      ] },
      { items: [
        ...(bms.length ? [{ label: bms.length > 1 ? 'Atualizar miniaturas' : 'Atualizar miniatura', onSelect: () => openThumbs({ urls: bms.map((b) => b.url) }) }] : []),
        ...(folders.length === 1 && !bms.length ? [{ label: 'Baixar miniaturas…', onSelect: () => openThumbs({ folderId: folders[0].id }) }, { label: 'Comparar com outra pasta…', onSelect: () => navigate(`/checks/compare?a=${encodeURIComponent(folders[0].id)}`) }] : []),
      ] },
      { items: [{ label: 'Excluir', danger: true, onSelect: () => requestDelete(refs) }] },
    ].filter((g) => g.items.length);
  };
  const modeText = hint ? (hint.copy ? 'Copiar' : 'Mover') : null;
  return (
    <div ref={rootRef} className={`pane ${dual ? 'pane--dual' : ''}`} data-active={active || undefined} data-drop={hint?.zone === 'pane' ? 'pane' : undefined} data-pane={id} tabIndex={0} onFocus={onActivate} onMouseDown={onActivate} onKeyDown={onKeyDown} aria-label={dual ? `Painel ${id === 'left' ? 'esquerdo' : 'direito'}` : 'Itens'} {...paneDnd}>
      {dual && (
        <div className="pane-tabs" role="tablist" aria-label="Locais abertos">
          {state.tabs.map((t, i) => {
            const dest = t.kind === 'folder' ? findNode(tree, resolveLoc(t, tree, tags).ref) : undefined;
            const tabHint = hint && hint.zone === 'tab' && hint.key === dest?.id;
            return (
              <div key={i} role="tab" aria-selected={i === state.active} className="pane-tab" data-drop={tabHint ? 'inside' : undefined} onClick={() => onState({ ...state, active: i })}
                onDragOver={(ev) => { if (dragging() && dest && canInto(dragging()!.items, dest)) { ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = wantsCopy(ev) ? 'copy' : 'move'; setHint({ key: dest.id, zone: 'tab', copy: wantsCopy(ev) }); } }}
                onDragLeave={() => setHint((c) => (c && c.zone === 'tab' ? null : c))}
                onDrop={(ev) => { if (dragging() && dest) { ev.preventDefault(); ev.stopPropagation(); perform(ev, { key: dest.id, zone: 'tab', copy: wantsCopy(ev) }, null); } }}>
                <span className="truncate">{tabLabel(t)}</span>
                {state.tabs.length > 1 && <button type="button" className="pane-tab-x" aria-label={`Fechar aba ${tabLabel(t)}`} onClick={(ev) => { ev.stopPropagation(); closeTab(i); }}><Icon name="x" size={12} /></button>}
              </div>
            );
          })}
          <button type="button" className="pane-tab-add" aria-label="Nova aba de local" title="Nova aba (copia o local atual)" onClick={addTab}><Icon name="plus" size={14} /></button>
        </div>
      )}
      {!bare && <div className="toolbar toolbar--wrap">
        <Button size="sm" variant="ghost" icon="back" aria-label="Voltar para o local anterior" title="Voltar (Shift+Backspace)" disabled={histLen === 0} onClick={goBack} />
        {node?.parentId != null && <Button size="sm" variant="ghost" icon="up" aria-label="Subir um nível" title="Subir um nível (Backspace)" onClick={up} />}
        {dual && (
          <>
            <select className="input input--sm" aria-label="Tipo de local" value={loc.kind} onChange={(ev) => { const k = ev.target.value as Loc['kind']; setLoc(k === 'folder' ? { kind: 'folder', ref: tree[0]?.id ?? null } : k === 'tag' ? { kind: 'tag', ref: tags[0]?.id ?? null } : { kind: 'search', ref: null }); }}>
              <option value="folder">Pasta</option><option value="tag">Tag</option><option value="search">Busca</option>
            </select>
            {loc.kind === 'folder' && <Button size="sm" icon="folder" onClick={() => setDialog({ t: 'jump' })}>Ir para…</Button>}
            {loc.kind === 'tag' && <select className="input input--sm" aria-label="Tag" value={loc.ref ?? ''} onChange={(ev) => setLoc({ kind: 'tag', ref: ev.target.value })}>{tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
            {loc.kind === 'search' && <form className="row" onSubmit={(ev) => { ev.preventDefault(); setLoc({ kind: 'search', ref: searchText.trim() || null }); }}><Input aria-label="Buscar nos favoritos" className="input--sm" placeholder="Buscar…" value={searchText} onChange={(ev) => setSearchText(ev.target.value)} /></form>}
          </>
        )}
        {loc.kind === 'folder' && (
          <nav className="crumbs grow" aria-label="Caminho">
            {path.map((p, i) => <span key={p.id} className="crumb-wrap">{i > 0 && <Icon name="chevronRight" size={12} />}<button type="button" className="crumb" aria-current={i === path.length - 1 ? 'page' : undefined} onClick={() => setLoc({ kind: 'folder', ref: p.id })}>{p.name}</button></span>)}
          </nav>
        )}
        {loc.kind !== 'folder' && !dual && <span className="grow muted small truncate">{locLabel(loc, tree, tags)}</span>}
        {loc.kind !== 'folder' && dual && <span className="grow" />}
        {modeText && <span className="chip" role="status">{modeText}</span>}
        {node && <>
          <Button size="sm" icon="plus" onClick={() => setDialog({ t: 'bookmark' })}>Favorito</Button>
          <Button size="sm" icon="folder" onClick={() => setDialog({ t: 'folder' })}>Nova Pasta</Button>
          {node.parentId !== null && <>
            <Button size="sm" variant="ghost" icon="edit" aria-label="Editar pasta atual" title="Editar pasta" onClick={() => setDialog({ t: 'folder', edit: node })} />
            <Button size="sm" variant="ghost" icon="trash" aria-label="Excluir pasta atual" title="Excluir pasta" onClick={() => requestDelete([{ kind: 'folder', id: node.id }])} />
          </>}
        </>}
      </div>}
      <div className="toolbar toolbar--filter">
        <Input aria-label="Filtrar neste painel" className="input--sm" placeholder="Filtrar aqui…" value={filter} onChange={(ev) => setFilter(ev.target.value)} />
        <InfoTip label="O que o filtro faz?">
          <strong>Filtrar aqui</strong> esconde, só na tela, os itens desta pasta que não têm o texto digitado: procura no nome das pastas e no título e endereço (URL) dos favoritos, sem diferenciar maiúsculas de minúsculas. Não procura dentro das subpastas, não muda nada nos seus favoritos e é limpo ao trocar de pasta. Para buscar em todos os favoritos, use a busca da Homepage.
        </InfoTip>
        <span className="small muted nowrap">{plural(entries.length, 'item', 'itens')}</span>
      </div>
      {/* Sempre presente (desabilitada sem seleção): se aparecesse só ao selecionar, empurraria as linhas sob o ponteiro. */}
      <div className={`toolbar toolbar--sel toolbar--wrap ${selected.length ? '' : 'toolbar--idle'}`} aria-label="Ações da seleção">
        <span className="grow">{selected.length ? plural(selected.length, 'selecionado', 'selecionados') : 'Nada selecionado'}</span>
        <Button size="sm" icon="move" disabled={!selected.length} onClick={() => setDialog({ t: 'move', items: selected.map(refOf), disabled: new Set(selected.filter((e) => e.kind === 'folder').flatMap((e) => [...descendantIdsOf((e as { node: FolderNode }).node)])) })}>Mover para…</Button>
        <Button size="sm" disabled={!selected.length} onClick={() => setDialog({ t: 'copy', items: selected.map(refOf) })}>Copiar para…</Button>
        <Button size="sm" icon="tag" disabled={!selected.some((e) => e.kind === 'bookmark')} onClick={() => setDialog({ t: 'tags' })}>Tags</Button>
        <Button size="sm" variant="danger" icon="trash" disabled={!selected.length} onClick={() => requestDelete(selected.map(refOf))}>Excluir</Button>
        <Button size="sm" variant="ghost" disabled={!selected.length} onClick={() => setSel(new Set())}>Limpar</Button>
      </div>
      <div ref={bodyRef} className={`pane-body ${view === 'thumbs' ? 'pane-body--thumbs' : ''}`} style={view === 'thumbs' && cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined} data-cols={view === 'thumbs' ? cols || 'auto' : undefined} onClick={(ev) => { if (!(ev.target as HTMLElement).closest('[role=option]')) clearFocus(); }} role="listbox" aria-multiselectable="true" aria-label="Itens">
        {data.loading && !data.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !entries.length ? <EmptyState icon={loc.kind === 'folder' ? 'folder' : 'search'} title={q ? 'Nada corresponde ao filtro' : loc.kind === 'folder' ? 'Pasta vazia' : loc.kind === 'tag' ? 'Nenhum favorito com esta tag' : loc.ref ? 'Nada encontrado' : 'Digite algo para buscar'}>{node && !q ? 'Arraste itens para cá.' : undefined}</EmptyState>
          : entries.map(renderEntry)}
      </div>

      {menu && <MenuPopup label={`Ações de ${titleOf(menu.e)}`} point={{ x: menu.x, y: menu.y }} groups={menuGroups(menu.e)} onClose={() => setMenu(null)} />}
      {dialog?.t === 'bookmark' && (node || dialog.edit) && <BookmarkDialog initial={dialog.edit} tags={tags} onClose={() => setDialog(null)} onSave={async (f) => !!(await attempt(() => dialog.edit ? api.bookmarks.update(dialog.edit.id, f) : api.bookmarks.create({ ...f, folderId: (node as FolderNode).id })))} />}
      {dialog?.t === 'folder' && node && <FolderDialog initial={dialog.edit} onClose={() => setDialog(null)} onSave={async (name, excluded) => !!(await attempt(async () => {
        if (!dialog.edit) return api.folders.create(name, node.id, excluded);
        if (name.trim() !== dialog.edit.name) await api.folders.rename(dialog.edit.id, name);
        if (excluded !== !!dialog.edit.excluded) await api.folders.setExcluded(dialog.edit.id, excluded);
        return true;
      }))} />}
      {dialog?.t === 'jump' && <FolderPickerModal title="Ir para a pasta…" confirmLabel="Abrir" tree={tree} onClose={() => setDialog(null)} onPick={(fid) => { setDialog(null); setLoc({ kind: 'folder', ref: fid }); }} />}
      {dialog?.t === 'move' && <FolderPickerModal title="Mover para…" tree={tree} disabled={dialog.disabled} onClose={() => setDialog(null)} onPick={(fid) => { setDialog(null); const d = findNode(tree, fid); if (d) void ops.move(dialog.items, fid, d.name); }} />}
      {dialog?.t === 'copy' && <FolderPickerModal title="Copiar para…" confirmLabel="Copiar aqui" tree={tree} onClose={() => setDialog(null)} onPick={(fid) => { setDialog(null); const d = findNode(tree, fid); if (d) void ops.copy(dialog.items, fid, d.name); }} />}
      {dialog?.t === 'del' && <ConfirmModal danger title="Excluir" confirmLabel="Excluir" onClose={() => setDialog(null)} onConfirm={() => deleteItems(dialog.items)}
        text={`${plural(dialog.items.length, 'item será excluído', 'itens serão excluídos')}${dialog.items.some((i) => i.kind === 'folder') ? ', incluindo tudo dentro das pastas' : ''}.${settings?.trash.enabled ? ' Ficam na lixeira e podem ser restaurados.' : ' Isso não pode ser desfeito.'}`} />}
      {dialog?.t === 'details' && <DetailsModal bookmark={dialog.bm} tags={tags} folderPath={pathTo(tree, dialog.bm.folderId).map((n) => n.name)} onClose={() => setDialog(null)} onEdit={() => setDialog({ t: 'bookmark', edit: dialog.bm })} />}
      {dialog?.t === 'tags' && <BatchTagsModal tags={tags} onClose={() => setDialog(null)} onApply={(add, remove) => void attempt(async () => { await api.tags.apply(selected.filter((e) => e.kind === 'bookmark').map((e) => (e as { bm: Bookmark }).bm.id), add, remove); toast('Tags atualizadas.', 'success'); })} />}
    </div>
  );
});
