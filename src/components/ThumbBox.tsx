import { useEffect, useState, type CSSProperties } from 'react';
import { useApp } from '@/ui-core/context';
import { faviconUrl } from '@/ui-core/favicon';
import { dominantTone, fallbackTone, gradientFor, type Tone } from '@/ui-core/palette';
import { Icon } from '@/components/ui';

const cache = new Map<string, Tone | null>();

/** Lê as cores do ícone (mesma origem da extensão, então o canvas não fica “sujo”); `undefined` enquanto carrega. */
function useTone(src: string | null, seed: string): Tone {
  const [tone, setTone] = useState<Tone | null | undefined>(src ? cache.get(src) : null);
  useEffect(() => {
    if (!src) { setTone(null); return; }
    if (cache.has(src)) { setTone(cache.get(src)); return; }
    let live = true; const img = new Image();
    img.onload = () => {
      let t: Tone | null = null;
      try {
        const c = document.createElement('canvas'); c.width = c.height = 16;
        const g = c.getContext('2d', { willReadFrequently: true }); g?.drawImage(img, 0, 0, 16, 16);
        if (g) t = dominantTone(g.getImageData(0, 0, 16, 16).data);
      } catch { t = null; }
      cache.set(src, t); if (live) setTone(t);
    };
    img.onerror = () => { cache.set(src, null); if (live) setTone(null); };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  return tone ?? fallbackTone(seed);
}

export function useDarkTheme(): boolean {
  const { settings } = useApp();
  const t = settings?.appearance.theme ?? 'dark';
  return t === 'dark' || (t === 'system' && (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : true));
}

/** Espaço reservado (sem miniatura): ícone centralizado sobre um fundo gerado a partir das cores do ícone. */
export function Placeholder({ url, folder, seed, showIcon = true }: { url?: string; folder?: boolean; seed: string; showIcon?: boolean }) {
  const dark = useDarkTheme();
  const icon = !folder && url ? faviconUrl(url, 64) : null;
  const tone = useTone(icon, seed);
  const style = { background: gradientFor(tone, dark), ['--tb-hue' as string]: Math.round(tone.h) } as CSSProperties;
  return (
    <div className="tb-ph" style={style} data-testid="tb-placeholder" data-hue={Math.round(tone.h)}>
      {showIcon && (folder ? <Icon name="folder" size={36} /> : icon ? <img className="tb-glyph" src={icon} alt="" /> : <Icon name="bookmark" size={32} />)}
    </div>
  );
}

/** Miniatura de tamanho fixo (16:10): a imagem se adapta ao quadro (cover); sem imagem, usa o espaço reservado. */
export function ThumbBox({ src, url, seed, className }: { src?: string; url: string; seed: string; className?: string }) {
  return (
    <div className={`tb ${className ?? ''}`} data-testid="tb">
      {src ? <img className="tb-img" src={src} alt="" loading="lazy" /> : <Placeholder url={url} seed={seed} />}
    </div>
  );
}

export interface PreviewItem { url: string; thumb?: string }

/** Colagem da pasta: até 4 favoritos (mosaico conforme a quantidade); o ícone da pasta fica no canto inferior esquerdo. */
export function FolderCollage({ items, seed }: { items: PreviewItem[]; seed: string }) {
  const tiles = items.slice(0, 4);
  return (
    <div className="tb tb-collage" data-n={tiles.length} data-testid="tb-collage">
      {tiles.map((it) => (
        <div key={it.url} className="tb-tile">{it.thumb ? <img className="tb-img" src={it.thumb} alt="" loading="lazy" /> : <Placeholder url={it.url} seed={it.url} />}</div>
      ))}
      <div className="tb-folder-badge" aria-hidden="true"><Icon name="folder" size={22} /></div>
      <span hidden>{seed}</span>
    </div>
  );
}

export function FolderThumb({ seed }: { seed: string }) {
  return <div className="tb" data-testid="tb"><Placeholder folder seed={seed} /></div>;
}
