import type { ImgHTMLAttributes } from 'react';
import { faviconUrl } from '@/ui-core/favicon';
import { useFaviconTone } from '@/ui-core/favicon-tone';

/**
 * Favicon do Chrome. Se o ícone é claro (ou escuro) demais para o tema atual, o CSS pinta um quadro ao redor (`data-tone`).
 * O tom de cada site é analisado uma vez e guardado (`ui-core/favicon-tone.ts`).
 */
export function Favicon({ url, size = 32, className = 'fav', ...rest }: { url: string; size?: number } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const { tone, onLoad } = useFaviconTone(url);
  return <img {...rest} className={`${className} fav-img`} src={faviconUrl(url, size)} alt="" data-tone={tone} onLoad={onLoad} ref={(el) => { if (el && el.complete && el.naturalWidth > 0) onLoad({ currentTarget: el }); }} />;
}
