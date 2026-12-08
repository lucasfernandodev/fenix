import { useThumbs } from '@/ui-core/thumbs';
import { useMemo, useRef, useState } from 'react';
import { api } from '@/ui-core/client';
import { useAsync } from '@/ui-core/hooks';
import { FolderCollage, FolderThumb, type PreviewItem } from '@/components/ThumbBox';
import { useApp } from '@/ui-core/context';
import { Button, Icon, MenuButton, MenuPopup, type MenuGroup } from '@/components/ui';
import { useOpenThumbs } from '@/components/ThumbsModal';
import { dragging, endDrag, startDrag, useDragging, wantsCopy } from '@/ui-core/dnd';
import { faviconUrl } from '@/ui-core/favicon';
import { openIncognito, openSame, openUrl } from '@/ui-core/browser';
import { navigate } from '@/ui-core/router';
import { plural } from '@/core/i18n';
import type { Bookmark, Folder, Tag } from '@/core/types';
import type { CarouselView } from '@/modules/home/service';

type Cfg = CarouselView['config'];
export interface CardActions {
  select: (id: string, on: boolean) => void;
  folderEdit: (f: Folder) => void; folderMove: (f: Folder) => void; folderRemove: (f: Folder) => void;
  edit: (b: Bookmark) => void; details: (b: Bookmark) => void; moveTo: (b: Bookmark) => void; remove: (b: Bookmark) => void;
  drop: (items: Array<{ kind: 'bookmark' | 'folder'; id: string }>, folderId: string, folderName: string, copy: boolean) => void;
}
const LAYOUTS: Array<[Cfg['layout'], string]> = [['comfortable', 'Confortável'], ['compact', 'Compacto'], ['tile', 'Lado a lado']];
const SORTS: Array<[Cfg['sort'], string]> = [['default', 'Ordem do Chrome'], ['recent', 'Mais recentes'], ['oldest', 'Mais antigos'], ['alpha', 'A–Z'], ['priority', 'Prioridade do domínio']];

export type CardLayout = Cfg['layout'] | 'result';
/** Cartão de favorito: usado nos carrosséis e nos resultados da pesquisa da Homepage. */
export function BookmarkCard({ thumb, b, layout, source, sourceFolderId, subtitle, tags, selected, anySelected, actions, openInBackground, domainRank }: {
  thumb?: string; b: Bookmark; layout: CardLayout; source: string; sourceFolderId: string; subtitle?: string; tags: Tag[]; selected: boolean; anySelected: boolean; actions: CardActions; openInBackground: boolean; domainRank?: 'high' | 'medium';
}) {
  const { settings: appSettings, toast } = useApp(); const ui = appSettings?.ui;
  const openThumbs = useOpenThumbs();
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  const myTags = b.tags.map((id) => tags.find((t) => t.id === id)).filter((t): t is Tag => !!t);
  const groups: MenuGroup[] = [
    { items: [
      { label: 'Abrir em nova aba', onSelect: () => openUrl(b.url, openInBackground) },
      { label: 'Abrir em segundo plano', onSelect: () => openUrl(b.url, true) },
      { label: 'Abrir nesta aba', onSelect: () => openSame(b.url) },
      { label: 'Abrir em janela anônima', onSelect: () => { void openIncognito(b.url).catch((er: Error) => toast(er.message, 'error')); } },
      { label: 'Ver local do favorito', onSelect: () => navigate(`/manager?folder=${encodeURIComponent(b.folderId)}`) },
    ] },
    { items: [
      { label: 'Detalhes e relacionados', onSelect: () => actions.details(b) }, { label: 'Editar', onSelect: () => actions.edit(b) },
      { label: 'Mover para…', onSelect: () => actions.moveTo(b) }, { label: 'Atualizar miniatura', onSelect: () => openThumbs({ urls: [b.url] }) }, { label: 'Excluir', danger: true, onSelect: () => actions.remove(b) },
    ] },
  ];
  const click = (e: React.MouseEvent) => {
    if (anySelected && !e.ctrlKey && !e.metaKey && !e.shiftKey) { actions.select(b.id, !selected); return; }
    if (e.ctrlKey || e.metaKey) openUrl(b.url, openInBackground); else if (e.shiftKey) openUrl(b.url, true); else openUrl(b.url, openInBackground); // clique simples: em nova aba
  };
  const fav = layout === 'tile' || layout === 'comfortable' ? 32 : 24;
  return (
    <div className="ccard" data-layout={layout} data-selected={selected || undefined} role="group" aria-label={b.title} draggable
      onDragStart={(e) => startDrag(e, { items: [{ kind: 'bookmark', id: b.id }], source, sourceFolderId }, b.title)} onDragEnd={endDrag}
      onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY }); }}
      onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); openUrl(b.url, true); } }}>
      <button type="button" className="ccard-main" onClick={click} title={`${b.title}\n${b.url}`}>
        {thumb && <img className="ccard-thumb" src={thumb} alt="" loading="lazy" />}
        {ui?.showFavicons !== false && <img className="fav ccard-fav" src={faviconUrl(b.url, 64)} alt="" width={fav} height={fav} loading="lazy" />}
        <span className="ccard-text">
          <span className="ccard-title">{b.title || b.url}</span>
          <span className="ccard-domain">{subtitle ?? (ui?.showDomainOnCards === false ? '' : b.domain)}{domainRank && <span className="badge ccard-flag" title={domainRank === 'high' ? 'Prioridade alta' : 'Prioridade média'}>{domainRank === 'high' ? '★★' : '★'}</span>}{b.excluded && <span className="badge ccard-flag" title="Não verificar automaticamente">ignorado</span>}</span>
          {layout === 'comfortable' && ui?.showTagsOnCards !== false && myTags.length > 0 && <span className="ccard-tags">{myTags.slice(0, 3).map((t) => <span key={t.id} className="tagchip tagchip--static" style={{ ['--tag' as string]: t.color }}>{t.name}</span>)}{myTags.length > 3 && <span className="small muted">+{myTags.length - 3}</span>}</span>}
        </span>
      </button>
      <label className="ccard-check" title="Selecionar"><input type="checkbox" aria-label={`Selecionar ${b.title}`} checked={selected} onChange={(e) => actions.select(b.id, e.target.checked)} /></label>
      <div className="ccard-menu"><MenuButton label={`Ações de ${b.title}`} groups={groups} /></div>
      {ctx && <MenuPopup label={`Ações de ${b.title}`} groups={groups} point={ctx} onClose={() => setCtx(null)} />}
    </div>
  );
}

/** Pasta dentro do carrossel: com “Miniaturas nos cartões” mostra a colagem dos favoritos (ou o espaço reservado) e tem o mesmo menu de contexto do Gerenciar. */
function FolderCard({ folder, total, layout, thumbs, collage, actions }: { folder: Folder; total: number; layout: CardLayout; thumbs: boolean; collage?: PreviewItem[]; actions: CardActions }) {
  const openThumbs = useOpenThumbs();
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  const go = () => navigate(`/manager?folder=${encodeURIComponent(folder.id)}`);
  const groups: MenuGroup[] = [
    { items: [{ label: 'Abrir pasta', onSelect: go }] },
    { items: [
      { label: 'Editar', onSelect: () => actions.folderEdit(folder) }, { label: 'Mover para…', onSelect: () => actions.folderMove(folder) },
      { label: 'Baixar miniaturas…', onSelect: () => openThumbs({ folderId: folder.id }) }, { label: 'Excluir', danger: true, onSelect: () => actions.folderRemove(folder) },
    ] },
  ];
  return (
    <div className="ccard ccard--folder" data-testid="car-folder" data-thumbs={thumbs || undefined} role="group" aria-label={folder.name} onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY }); }}>
      <button type="button" className="ccard-main" onClick={go} title={`Abrir ${folder.name} no Gerenciar`}>
        {thumbs && layout !== 'compact' && <div className="ccard-thumb ccard-thumb--folder">{collage?.length ? <FolderCollage items={collage} seed={folder.name} /> : <FolderThumb seed={folder.name} />}</div>}
        <span className="ccard-line">{!(thumbs && layout !== 'compact') && <Icon name="folder" size={layout === 'tile' ? 32 : 24} />}<span className="ccard-text"><span className="ccard-title">{folder.name}</span><span className="ccard-domain">{plural(total, 'favorito', 'favoritos')}</span></span></span>
      </button>
      <div className="ccard-menu"><MenuButton label={`Ações da pasta ${folder.name}`} groups={groups} /></div>
      {ctx && <MenuPopup label={`Ações da pasta ${folder.name}`} groups={groups} point={ctx} onClose={() => setCtx(null)} />}
    </div>
  );
}

export function Carousel({ view, tags, selected, actions, openInBackground, priorities, onConfig, onAdd, onChangeFolder, onRemove, reorder }: {
  view: CarouselView; tags: Tag[]; selected: Set<string>; actions: CardActions; openInBackground: boolean; priorities: Record<string, 'medium' | 'high'>;
  onConfig: (patch: Partial<Cfg>) => void; onAdd: () => void; onChangeFolder: () => void; onRemove: () => void;
  reorder: { onStart: (i: number) => void; onDrop: (to: number) => void; draggingIndex: number | null };
}) {
  const drag = useDragging();
  const track = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const { config: c, folder } = view;
  const thumbMap = useThumbs(view.items.flatMap((it) => (it.kind === 'bookmark' ? [it.bookmark.url] : [])), c.thumbs);
  const folderIds = useMemo(() => view.items.flatMap((it) => (it.kind === 'folder' ? [it.folder.id] : [])), [view.items]);
  const { rev } = useApp();
  const previews = useAsync(() => (c.thumbs && folderIds.length ? api.thumbs.folderPreviews(folderIds) : Promise.resolve({} as Record<string, PreviewItem[]>)), [c.thumbs, folderIds.join(','), rev.thumb, rev.bookmark]);
  const title = folder?.name ?? c.folderPath;
  const scroll = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * (track.current.clientWidth * 0.85), behavior: 'smooth' });
  const groups: MenuGroup[] = [
    { items: [{ label: 'Aparência', open: true, children: LAYOUTS.map(([v, l]) => ({ label: l, checked: c.layout === v, onSelect: () => onConfig({ layout: v }) })) }] },
    { items: [
      { label: 'Quantidade visível', children: Array.from({ length: 13 }, (_, n) => ({ label: n === 0 ? 'Automática' : String(n), checked: c.itemsVisible === n, onSelect: () => onConfig({ itemsVisible: n }) })) },
      { label: 'Miniaturas nos cartões', checked: c.thumbs, onSelect: () => onConfig({ thumbs: !c.thumbs }) },
      { label: 'Ordenar', children: SORTS.map(([v, l]) => ({ label: l, checked: c.sort === v, onSelect: () => onConfig({ sort: v }) })) },
      { label: 'Opções da pasta', children: [
        { label: 'Alterar pasta…', onSelect: onChangeFolder },
        ...(folder ? [{ label: 'Abrir no Gerenciar', onSelect: () => navigate(`/manager?folder=${encodeURIComponent(folder.id)}`) }] : []),
      ] },
    ] },
    { items: [
      { label: c.hidden ? 'Mostrar carrossel' : 'Ocultar carrossel', onSelect: () => onConfig({ hidden: !c.hidden }) },
      { label: 'Remover carrossel', danger: true, onSelect: onRemove },
    ] },
  ];
  const accepts = !!folder && !!drag && drag.source !== `carousel:${view.index}`;
  const style = c.itemsVisible > 0 ? ({ ['--visible' as string]: c.itemsVisible } as React.CSSProperties) : undefined;

  return (
    <section className="car" data-layout={c.layout} data-hidden={c.hidden || undefined} data-over={over || undefined} data-reordering={reorder.draggingIndex === view.index || undefined} aria-label={`Carrossel ${title}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-fenix-carousel')) { e.preventDefault(); return; } if (!accepts) return; e.preventDefault(); e.dataTransfer.dropEffect = wantsCopy(e) ? 'copy' : 'move'; setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => {
        setOver(false);
        if (e.dataTransfer.types.includes('application/x-fenix-carousel')) { e.preventDefault(); reorder.onDrop(view.index); return; }
        const p = dragging(); if (!p || !folder || !accepts) return;
        e.preventDefault(); const copy = wantsCopy(e); endDrag(); actions.drop(p.items, folder.id, folder.name, copy);
      }}>
      <header className="car-head">
        <button type="button" className="icon-btn car-grip" draggable aria-label={`Reordenar carrossel ${title}`} title="Arraste para reordenar"
          onDragStart={(e) => { e.dataTransfer.setData('application/x-fenix-carousel', String(view.index)); e.dataTransfer.effectAllowed = 'move'; reorder.onStart(view.index); }} onDragEnd={() => reorder.onStart(-1)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7" /><circle cx="15" cy="6" r="1.7" /><circle cx="9" cy="12" r="1.7" /><circle cx="15" cy="12" r="1.7" /><circle cx="9" cy="18" r="1.7" /><circle cx="15" cy="18" r="1.7" /></svg>
        </button>
        <h2 className="car-title truncate">{title}</h2>
        {folder && <span className="badge">{plural(view.total, 'item', 'itens')}</span>}
        <span className="grow" />
        {folder && !c.hidden && <Button size="sm" variant="ghost" onClick={() => navigate(`/manager?folder=${encodeURIComponent(folder.id)}`)}>Ver todos</Button>}
        {folder && !c.hidden && <Button size="sm" variant="ghost" icon="plus" onClick={onAdd}>Favorito</Button>}
        {c.hidden && <Button size="sm" variant="ghost" onClick={() => onConfig({ hidden: false })}>Mostrar</Button>}
        <MenuButton label={`Opções do carrossel ${title}`} groups={groups} />
      </header>
      {!c.hidden && (!folder
        ? <div className="car-empty"><p className="muted">A pasta “{c.folderPath}” não existe mais (foi renomeada, movida ou excluída).</p><Button size="sm" onClick={onChangeFolder}>Escolher outra pasta</Button></div>
        : !view.items.length ? <div className="car-empty"><p className="muted">Pasta vazia. Arraste favoritos para cá ou use “+ Favorito”.</p></div>
        : (
          <div className="car-wrap">
            <button type="button" className="car-arrow car-arrow--l" aria-label="Rolar para a esquerda" onClick={() => scroll(-1)}><Icon name="chevronRight" size={16} /></button>
            <div ref={track} className="car-track" style={style}>
              {view.items.map((it) => it.kind === 'folder'
                ? <FolderCard key={it.folder.id} folder={it.folder} total={it.total} layout={c.layout} thumbs={c.thumbs} collage={previews.data?.[it.folder.id]} actions={actions} />
                : <BookmarkCard key={it.bookmark.id} thumb={c.thumbs ? thumbMap[it.bookmark.url] : undefined} b={it.bookmark} layout={c.layout} source={`carousel:${view.index}`} sourceFolderId={folder.id} tags={tags} selected={selected.has(it.bookmark.id)} anySelected={selected.size > 0} actions={actions} openInBackground={openInBackground} domainRank={priorities[it.bookmark.domain]} />)}
            </div>
            <button type="button" className="car-arrow car-arrow--r" aria-label="Rolar para a direita" onClick={() => scroll(1)}><Icon name="chevronRight" size={16} /></button>
          </div>
        ))}
    </section>
  );
}
