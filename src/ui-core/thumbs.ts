import { useEffect, useMemo, useState } from 'react';
import { api } from './client';
import { useApp } from './context';

/** Miniaturas (data URLs) das URLs pedidas, em lotes; refaz quando o conjunto de miniaturas muda. */
export function useThumbs(urls: string[], enabled = true): Record<string, string> {
  const { rev } = useApp();
  const [map, setMap] = useState<Record<string, string>>({});
  const key = useMemo(() => urls.join('\n'), [urls]);
  useEffect(() => {
    if (!enabled || !urls.length) { setMap({}); return; }
    let live = true;
    void (async () => {
      const out: Record<string, string> = {};
      for (let i = 0; i < urls.length; i += 60) {
        try { Object.assign(out, await api.thumbs.images(urls.slice(i, i + 60))); } catch { /* sem miniaturas: segue com ícones */ }
        if (!live) return;
      }
      if (live) setMap(out);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, rev.thumb]);
  return map;
}
