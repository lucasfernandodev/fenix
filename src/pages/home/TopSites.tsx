import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { faviconUrl } from '@/ui-core/favicon';
import { requestPermission } from '@/ui-core/browser';
import { Button, Icon } from '@/components/ui';

/** Faixa "Mais visitados": até 16 cartões centralizados (8 por linha); a segunda linha incompleta também fica centralizada. */
export function TopSites() {
  const { rev, settings, updateSettings, toast } = useApp();
  const top = useAsync(() => api.home.topSites(), [rev.settings]);
  const d = top.data;
  if (!d || !d.enabled) return null;
  const hidden = settings?.homepage.hiddenTopSites ?? [];
  const hide = (url: string, title: string) => {
    void updateSettings({ homepage: { hiddenTopSites: [...hidden.filter((u) => u !== url), url].slice(-200) } });
    toast(`“${title || url}” oculto de Mais visitados.`, 'success', { label: 'Desfazer', run: () => { void updateSettings({ homepage: { hiddenTopSites: hidden.filter((u) => u !== url) } }); } });
  };
  if (!d.granted) {
    return (
      <section className="topsites-ask" aria-label="Mais visitados">
        <p className="muted small">Para mostrar seus sites mais visitados, o Fenix precisa da permissão “topSites” do Chrome. Ela só lê a lista na hora; nada é guardado.</p>
        <Button size="sm" onClick={() => { void requestPermission('topSites').then((ok) => { if (ok) top.reload(); else toast('Permissão negada. Você pode desligar “Mais visitados” em Configurações › Homepage.', 'info'); }); }}>Permitir Mais visitados</Button>
      </section>
    );
  }
  if (!d.items.length && !d.hiddenCount) return null;
  return (
    <section className="topsites-wrap" aria-label="Mais visitados">
      <div className="topsites-head"><h2 className="home-h2">Mais visitados</h2>{d.hiddenCount > 0 && <Button size="sm" variant="ghost" onClick={() => void updateSettings({ homepage: { hiddenTopSites: [] } })}>Mostrar {d.hiddenCount} oculto{d.hiddenCount > 1 ? 's' : ''}</Button>}</div>
      <div className="topsites">
        {d.items.map((s) => (
          <div key={s.url} className="topsite">
            <a className="topsite-link" href={s.url} title={`${s.title}\n${s.url}`}><img className="fav" src={faviconUrl(s.url, 64)} alt="" width={28} height={28} /><span className="topsite-title">{s.title || new URL(s.url).hostname}</span></a>
            <button type="button" className="icon-btn topsite-x" aria-label={`Ocultar ${s.title || s.url} de Mais visitados`} title="Ocultar" onClick={() => hide(s.url, s.title)}><Icon name="x" size={12} /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
