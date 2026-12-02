import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/ui-core/client';
import { AppProvider, useApp } from '@/ui-core/context';
import { navigate, useRoute } from '@/ui-core/router';
import { ensurePersistence } from '@/ui-core/persistence';
import { Icon, Spinner, Toasts, type IconName } from '@/components/ui';
import { DataGuardScreen } from '@/pages/safety/DataGuardScreen';
import { HomePage } from '@/pages/home/HomePage';
import { ManagerPage } from '@/pages/manager/ManagerPage';
import { SearchPage } from '@/pages/search/SearchPage';
import { TagsPage } from '@/pages/tags/TagsPage';
import { TrashPage } from '@/pages/trash/TrashPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { PlaceholderPage } from '@/pages/placeholder/PlaceholderPage';
import { t, type MsgKey } from '@/core/i18n';
import type { StorageStatus } from '@/modules/data-safety/types';

const NAV: Array<{ to: string; key: MsgKey; icon: IconName }> = [
  { to: '/', key: 'nav.home', icon: 'columns' }, { to: '/search', key: 'nav.search', icon: 'search' }, { to: '/manager', key: 'nav.manager', icon: 'folder' }, { to: '/tags', key: 'nav.tags', icon: 'tag' },
  { to: '/checks', key: 'nav.checks', icon: 'shield' }, { to: '/groups', key: 'nav.groups', icon: 'grid' }, { to: '/trash', key: 'nav.trash', icon: 'trash' },
  { to: '/settings', key: 'nav.settings', icon: 'settings' },
];

function Shell() {
  const route = useRoute();
  const { settings } = useApp();
  const top = '/' + (route.path.split('/')[1] ?? '');
  // `/` ou Ctrl+K abrem a busca de qualquer página (a menos que se esteja digitando)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.matches('input,textarea,select') || el.isContentEditable);
      const hit = (e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey);
      if (!hit || e.defaultPrevented) return;
      e.preventDefault();
      if (window.location.hash.startsWith('#/search')) window.dispatchEvent(new Event('fenix:focus-search')); else navigate('/search');
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/"><span className="brand-mark"><Icon name="bookmark" size={14} /></span>Fenix</a>
        <nav className="nav" aria-label="Navegação principal">
          {NAV.map((n) => <button key={n.to} type="button" className="nav-btn" aria-current={top === n.to ? 'page' : undefined} onClick={() => navigate(n.to)}><Icon name={n.icon} size={16} />{t(n.key)}</button>)}
        </nav>
      </header>
      <main className="main">
        {!settings ? <div className="center" style={{ padding: 48 }}><Spinner /></div>
          : top === '/manager' ? <ManagerPage />
          : top === '/settings' ? <SettingsPage />
          : top === '/search' ? <SearchPage />
          : top === '/tags' ? <TagsPage />
          : top === '/checks' ? <PlaceholderPage title={t('nav.checks')} phase="6" icon="layers" />
          : top === '/groups' ? <PlaceholderPage title={t('nav.groups')} phase="7" icon="grid" />
          : top === '/trash' ? <TrashPage />
          : <HomePage />}
      </main>
      <Toasts />
    </div>
  );
}

export function App() {
  const [guard, setGuard] = useState<StorageStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const start = useCallback(() => {
    setGuard(null); setError(null); setReady(false);
    // A guarda responde mesmo bloqueada: se houver algo a decidir, a tela de decisão vem primeiro.
    api.safety.status().then((st) => { if (st.blocking) setGuard(st); else { setReady(true); void ensurePersistence(); } })
      .catch((e: Error) => setError(e instanceof ApiError ? e.message : e.message));
  }, []);
  useEffect(() => { start(); }, [start]);

  // Uma tentativa de novo precisa reabrir o banco no worker.
  const retry = useCallback(() => { void api.safety.retry().then(start).catch((e: Error) => setError(e.message)); }, [start]);

  if (guard) return <DataGuardScreen status={guard} onRetry={retry} />;
  if (error) return <main className="guard"><div className="card stack"><h1>Não foi possível iniciar</h1><p className="muted">{error}</p><div><button className="btn btn--primary" onClick={start}>Tentar de novo</button></div></div></main>;
  if (!ready) return <div className="center" style={{ minHeight: '60vh' }}><Spinner /></div>;
  return <AppProvider><Shell /></AppProvider>;
}
