import { useEffect, useState } from 'react';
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
  { id: 'look', label: 'Aparência e layout', items: [{ id: 'appearance', label: 'Aparência' }, { id: 'manager', label: 'Gerenciar' }] },
  { id: 'find', label: 'Busca e organização', items: [{ id: 'search', label: 'Busca' }] },
  { id: 'data', label: 'Dados e proteção', items: [{ id: 'safety', label: 'Dados e segurança' }, { id: 'sync', label: 'Sincronização' }, { id: 'trash', label: 'Lixeira' }] },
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

function ManagerSettings() {
  const { settings, updateSettings } = useApp();
  if (!settings) return null;
  return (
    <div className="stack">
      <h2>Gerenciar</h2>
      <div className="card stack">
        <Field label="Modo de exibição" hint="Também pode ser trocado no topo da página Gerenciar. “Reorganizar” mostra dois painéis lado a lado.">{() => <Segmented label="Modo de exibição" value={settings.manager.viewMode} onChange={(v) => void updateSettings({ manager: { viewMode: v } })} options={[{ value: 'list', label: 'Lista' }, { value: 'thumbs', label: 'Miniaturas' }, { value: 'reorganize', label: 'Reorganizar' }]} />}</Field>
      </div>
    </div>
  );
}

function SearchSettings() {
  const { settings, updateSettings, attempt, toast } = useApp();
  if (!settings) return null;
  const s = settings.search; const crit = settings.related.criteria as string[];
  const toggleCrit = (k: string, on: boolean) => void updateSettings({ related: { criteria: on ? [...new Set([...crit, k])] : crit.filter((x) => x !== k) } });
  return (
    <div className="stack">
      <h2>Busca</h2>
      <div className="card stack">
        <SwitchRow title="Guardar pesquisas recentes" help="Só os textos da busca local; pesquisas :g e :d nunca são guardadas." checked={s.saveRecent} onChange={(v) => void updateSettings({ search: { saveRecent: v } })} />
        <div><Button onClick={() => void attempt(async () => { await api.search.clearRecent(); toast('Pesquisas recentes apagadas.', 'success'); })}>Apagar pesquisas recentes</Button></div>
        <NumberField label="Máximo de resultados" value={s.maxResults} min={20} max={1000} onCommit={(v) => void updateSettings({ search: { maxResults: v } })} />
      </div>
      <h2>Histórico (:h)</h2>
      <div className="card stack">
        <SwitchRow title="Permitir buscar no histórico do Chrome com :h" help="A permissão “history” é pedida na primeira vez. Nada do histórico é guardado." checked={s.history} onChange={(v) => void updateSettings({ search: { history: v } })} />
        <Field label="Ordenar o histórico por">{() => <Segmented label="Ordem do histórico" value={s.historySort} onChange={(v) => void updateSettings({ search: { historySort: v } })} options={[{ value: 'recent', label: 'Recentes' }, { value: 'relevance', label: 'Relevância' }, { value: 'visits', label: 'Mais visitadas' }, { value: 'alpha', label: 'A–Z' }]} />}</Field>
      </div>
      <h2>Relacionados</h2>
      <div className="card stack">
        <SwitchRow title="Mesmo domínio" checked={crit.includes('domain')} onChange={(v) => toggleCrit('domain', v)} />
        <SwitchRow title="Tags em comum" checked={crit.includes('sharedTags')} onChange={(v) => toggleCrit('sharedTags', v)} />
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

function NumberField({ label, value, min, max, hint, onCommit }: { label: string; value: number; min: number; max: number; hint?: string; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const n = Math.round(Number(text)); if (Number.isFinite(n)) onCommit(Math.min(max, Math.max(min, n))); else setText(String(value)); };
  return <Field label={label} hint={hint ?? `Entre ${min} e ${max}.`}>{(id) => <Input id={id} type="number" min={min} max={max} value={text} style={{ width: 120 }} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />}</Field>;
}

function Sync() {
  const { settings, updateSettings, attempt, toast } = useApp();
  if (!settings) return null;
  const s = settings.sync;
  return (
    <div className="stack">
      <h2>Sincronização com o Chrome</h2>
      <div className="card stack">
        <Field label="Quando um favorito é excluído no Chrome">{() => <Segmented label="Exclusão no Chrome" value={s.onNativeDelete} onChange={(v) => void updateSettings({ sync: { onNativeDelete: v } })} options={[{ value: 'remove', label: 'Enviar à lixeira' }, { value: 'keep', label: 'Manter na lixeira (nunca apagar sozinho)' }]} />}</Field>
        <NumberField label="Conferência periódica (minutos)" value={s.reconcileMinutes} min={5} max={1440} hint="Rede de segurança caso o Chrome perca algum evento. Entre 5 e 1440." onCommit={(v) => void updateSettings({ sync: { reconcileMinutes: v } })} />
        <div><Button icon="refresh" onClick={() => void attempt(async () => { await api.sync.now(); toast('Sincronizado com o Chrome.', 'success'); })}>Sincronizar agora</Button></div>
      </div>
    </div>
  );
}

function TrashSettings() {
  const { settings, updateSettings } = useApp();
  if (!settings) return null;
  const t = settings.trash;
  return (
    <div className="stack">
      <h2>Lixeira</h2>
      <div className="card stack">
        <SwitchRow title="Usar lixeira" help="Desligada: excluir apaga de vez." checked={t.enabled} onChange={(v) => void updateSettings({ trash: { enabled: v } })} />
        <SwitchRow title="Apagar itens antigos automaticamente" checked={t.autoPurge} onChange={(v) => void updateSettings({ trash: { autoPurge: v } })} />
        <NumberField label="Guardar por (dias)" value={t.retentionDays} min={1} max={365} onCommit={(v) => void updateSettings({ trash: { retentionDays: v } })} />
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

const SECTIONS: Record<string, () => JSX.Element | null> = { general: General, appearance: Appearance, manager: ManagerSettings, search: SearchSettings, safety: Safety, sync: Sync, trash: TrashSettings, news: News };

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
