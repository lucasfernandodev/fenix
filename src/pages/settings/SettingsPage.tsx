import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { navigate, useRoute } from '@/ui-core/router';
import { ensurePersistence } from '@/ui-core/persistence';
import { Button, Field, Input, Segmented, Spinner, SwitchRow } from '@/components/ui';
import { SideNav, type NavGroup } from '@/components/layout/SideNav';
import { CHANGELOG } from '@/core/changelog';
import { APP_VERSION } from '@/core/constants';

export const SETTINGS_NAV: NavGroup[] = [
  { id: 'general', label: 'Geral', items: [{ id: 'general', label: 'Geral' }] },
  { id: 'look', label: 'Aparência e layout', items: [{ id: 'appearance', label: 'Aparência' }] },
  { id: 'data', label: 'Dados e proteção', items: [{ id: 'safety', label: 'Dados e segurança' }] },
  { id: 'about', label: 'Sobre', items: [{ id: 'news', label: 'Novidades' }] },
];

function General() {
  const { settings, updateSettings } = useApp();
  if (!settings) return null;
  const g = settings.general;
  return (
    <div className="stack">
      <h2>Geral</h2>
      <div className="card">
        <SwitchRow title="Confirmar exclusão de um favorito" checked={g.confirmSingleDelete} onChange={(v) => void updateSettings({ general: { confirmSingleDelete: v } })} />
        <SwitchRow title="Abrir em segundo plano" help="Vários favoritos e o atalho “segundo plano” já abrem em novas abas." checked={g.openInBackground} onChange={(v) => void updateSettings({ general: { openInBackground: v } })} />
        <SwitchRow title="Uma só nova aba" help="Se já existe uma aba vazia na janela, o Fenix foca nela em vez de abrir outra. (Funciona a partir da fase 8.)" checked={g.reuseNewTab} onChange={(v) => void updateSettings({ general: { reuseNewTab: v } })} />
      </div>
    </div>
  );
}

function Appearance() {
  const { settings, updateSettings } = useApp();
  if (!settings) return null;
  const a = settings.appearance;
  return (
    <div className="stack">
      <h2>Aparência</h2>
      <div className="card stack">
        <Field label="Tema">{() => <Segmented label="Tema" value={a.theme} onChange={(v) => void updateSettings({ appearance: { theme: v } })} options={[{ value: 'dark', label: 'Escuro' }, { value: 'light', label: 'Claro' }, { value: 'system', label: 'Sistema' }]} />}</Field>
        <Field label="Densidade">{() => <Segmented label="Densidade" value={a.density} onChange={(v) => void updateSettings({ appearance: { density: v } })} options={[{ value: 'comfortable', label: 'Confortável' }, { value: 'compact', label: 'Compacta' }]} />}</Field>
        <Field label="Cor de destaque">{(id) => <Input id={id} type="color" value={a.accent} style={{ width: 64, padding: 2 }} onChange={(e) => void updateSettings({ appearance: { accent: e.target.value } })} />}</Field>
      </div>
    </div>
  );
}

function Safety() {
  const { rev, toast, attempt } = useApp();
  const st = useAsync(() => api.safety.status(), [rev.meta]);
  const integrity = useAsync(() => api.safety.verifyIntegrity(), [rev.bookmark, rev.folder, rev.tag]);
  const download = async () => {
    const d = await attempt(() => api.safety.diagnostics()); if (!d) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'fenix-diagnostico.json'; a.click(); URL.revokeObjectURL(url);
  };
  const persist = async () => {
    const g = await ensurePersistence(true);
    toast(g === null ? 'O navegador não oferece persistência aqui.' : g ? 'Armazenamento persistente concedido. Não é garantia contra desinstalação ou limpeza do perfil.' : 'O navegador negou a persistência.', g ? 'success' : 'info');
  };
  if (!st.data) return <div className="center" style={{ padding: 24 }}><Spinner /></div>;
  const c = st.data.counts;
  return (
    <div className="stack">
      <h2>Dados e segurança</h2>
      <div className="card stack">
        <h3>{st.data.title}</h3>
        <p className="muted small">{st.data.message}</p>
        {c && <dl className="kv"><dt>Favoritos</dt><dd>{c.bookmarks}</dd><dt>Pastas</dt><dd>{c.folders}</dd><dt>Tags</dt><dd>{c.tags}</dd></dl>}
      </div>
      <div className="card stack">
        <h3>Verificação de integridade</h3>
        {integrity.loading && !integrity.data ? <Spinner /> : integrity.data?.ok ? <p className="small" style={{ color: 'var(--success)' }}>Tudo certo: tabelas, índices e referências conferem.</p>
          : <ul className="small">{integrity.data?.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <div className="row"><Button size="sm" onClick={integrity.reload}>Verificar de novo</Button><Button size="sm" onClick={() => void download()}>Baixar diagnóstico</Button><Button size="sm" onClick={() => void persist()}>Pedir armazenamento persistente</Button></div>
        <p className="hint">O diagnóstico traz só contagens e metadados, nunca endereços ou anotações.</p>
      </div>
    </div>
  );
}

function News() {
  return (
    <div className="stack">
      <h2>Novidades</h2>
      <p className="muted small">Versão atual: {APP_VERSION}</p>
      {CHANGELOG.map((e) => (
        <div key={e.version} className="card stack">
          <h3>{e.version} <span className="faint small">{e.date}</span></h3>
          {([['added', 'Novo'], ['improved', 'Melhorias'], ['fixed', 'Correções']] as const).map(([k, label]) => e[k]?.length ? <div key={k}><div className="small muted">{label}</div><ul>{e[k]!.map((x) => <li key={x}>{x}</li>)}</ul></div> : null)}
        </div>
      ))}
    </div>
  );
}

const SECTIONS: Record<string, () => JSX.Element | null> = { general: General, appearance: Appearance, safety: Safety, news: News };

export function SettingsPage() {
  const route = useRoute();
  const seg = route.path.split('/')[2] ?? 'general';
  const current = SECTIONS[seg] ? seg : 'general';
  const Section = SECTIONS[current];
  return (
    <section>
      <div className="page-head"><h1>Configurações</h1></div>
      <div className="with-side">
        <SideNav label="Categorias de configurações" groups={SETTINGS_NAV} current={current} onSelect={(id) => navigate(`/settings/${id}`)} />
        <div><Section /></div>
      </div>
    </section>
  );
}
