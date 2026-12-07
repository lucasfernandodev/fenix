import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { useThumbs } from '@/ui-core/thumbs';
import type { PreviewItem } from '@/components/ThumbBox';
import type { Entry } from './location';

/**
 * Tudo do modo Miniaturas de um painel: imagens dos favoritos, colagens das pastas (se a opção estiver ligada) e as colunas.
 * Colunas: 0 = automático (CSS); número fixo = no máximo N, reduzido quando o painel não comporta (cards nunca menores que 96 px).
 */
export function useThumbGrid({ entries, view }: { entries: Entry[]; view: 'list' | 'thumbs' }) {
  const { rev, settings } = useApp();
  const thumbMap = useThumbs(view === 'thumbs' ? entries.flatMap((e) => (e.kind === 'bookmark' ? [e.bm.url] : [])) : [], view === 'thumbs');
  const wantPreviews = view === 'thumbs' && settings?.manager.folderPreviews !== false;
  const folderIds = useMemo(() => (wantPreviews ? entries.flatMap((e) => (e.kind === 'folder' ? [e.node.id] : [])) : []), [entries, wantPreviews]);
  const previews = useAsync(async (): Promise<Record<string, PreviewItem[]>> => (folderIds.length ? api.thumbs.folderPreviews(folderIds) : {}), [folderIds.join('|'), rev.thumb, rev.bookmark]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const perRow = settings?.manager.cardsPerRow ?? 0;
  const [cols, setCols] = useState(0);
  useEffect(() => {
    const el = bodyRef.current; if (!el || view !== 'thumbs' || !perRow) { setCols(0); return; }
    const calc = () => { const w = el.clientWidth - 24; setCols(Math.max(1, Math.min(perRow, Math.floor((w + 12) / (96 + 12))))); };
    calc(); const ro = new ResizeObserver(calc); ro.observe(el); return () => ro.disconnect();
  }, [perRow, view]);

  const gridStyle: CSSProperties | undefined = view === 'thumbs' && cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined;
  return { bodyRef, gridStyle, gridCols: view === 'thumbs' ? cols || 'auto' : undefined, thumbMap, previews, wantPreviews };
}
