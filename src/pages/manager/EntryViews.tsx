import type { ReactNode } from 'react';
import { plural } from '@/core/i18n';
import { FolderCollage, FolderThumb, ThumbBox, type PreviewItem } from '@/components/ThumbBox';
import { titleOf, type Entry } from './location';

interface Common {
  entry: Entry;
  /** Atributos e eventos comuns (seleção, arrastar, menu de contexto). */
  common: Record<string, unknown>;
  check: ReactNode;
  actions: ReactNode;
}

/** Cartão do modo Miniaturas: imagem 16:10 (favorito), colagem ou ícone (pasta), título e domínio/contagem. */
export function ThumbCard({ entry: e, common, check, actions, src, collage, showDomain }: Common & { src?: string; collage?: PreviewItem[]; showDomain: boolean }) {
  return (
    <div role="option" className="card-item" {...common}>
      <div className="card-item-top">{check}{actions}</div>
      {e.kind === 'bookmark'
        ? <ThumbBox src={src} url={e.bm.url} seed={e.bm.domain || e.bm.url} broken={e.bm.status === 'broken'} />
        : collage?.length ? <FolderCollage items={collage} seed={e.node.name} /> : <FolderThumb seed={e.node.name} />}
      <div className="card-item-title truncate">{titleOf(e)}{(e.kind === 'folder' ? e.node.excluded : e.bm.excluded) && <span className="badge" style={{ marginLeft: 6 }}>ignorado</span>}</div>
      {(e.kind === 'folder' || showDomain) && <div className="bm-url truncate">{e.kind === 'folder' ? plural(e.node.totalCount, 'favorito', 'favoritos') : e.bm.domain}</div>}
    </div>
  );
}

/** Linha do modo Lista. */
export function RowItem({ entry: e, common, check, actions, fav, tagsLine }: Common & { fav: ReactNode; tagsLine: ReactNode }) {
  return (
    <div role="option" className="bm-row" {...common}>
      {check}{fav}
      <div className="grow">
        <div className="bm-title truncate">{titleOf(e)}{(e.kind === 'folder' ? e.node.excluded : e.bm.excluded) && <span className="badge" style={{ marginLeft: 8 }}>ignorado</span>}</div>
        <div className="bm-url truncate">{e.kind === 'folder' ? `${plural(e.node.totalCount, 'favorito', 'favoritos')}${e.node.children.length ? ` · ${plural(e.node.children.length, 'subpasta', 'subpastas')}` : ''}` : e.bm.url}</div>
        {tagsLine}
      </div>
      {actions}
    </div>
  );
}
