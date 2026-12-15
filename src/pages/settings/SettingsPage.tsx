import { ThumbnailSettings } from './Thumbnails';
import { ProcessSettings } from './Processes';
import { useEffect, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { navigate, useRoute } from '@/ui-core/router';
import { ensurePersistence, persistenceMessage, storageInfo } from '@/ui-core/persistence';
import { Button, Field, Input, Segmented, Spinner, SwitchRow } from '@/components/ui';
import { SideNav, type NavGroup } from '@/components/layout/SideNav';
import { ImportExport } from './ImportExport';
import { Backups } from './Backups';
import { Permissions } from './Permissions';
import { Updates } from './Updates';
import { getDomain } from '@/core/utils/url';
import { plural } from '@/core/i18n';
import { CHANGELOG } from '@/core/changelog';
import { APP_VERSION } from '@/core/constants';

export const SETTINGS_NAV: NavGroup[] = [
  { id: 'general', label: 'Geral', items: [{ id: 'general', label: 'Geral' }, { id: 'permissions', label: 'Permissões' }, { id: 'processes', label: 'Processos em segundo plano' }] },
  { id: 'look', label: 'Aparência e layout', items: [{ id: 'appearance', label: 'Aparência' }, { id: 'homepage', label: 'Homepage' }, { id: 'manager', label: 'Gerenciar' }, { id: 'thumbnails', label: 'Miniaturas' }] },
  { id: 'find', label: 'Busca e organização', items: [{ id: 'search', label: 'Busca' }, { id: 'checks', label: 'Verificações' }] },
  { id: 'data', label: 'Dados e proteção', items: [{ id: 'safety', label: 'Dados e segurança' }, { id: 'io', label: 'Importar e exportar' }, { id: 'backups', label: 'Backups' }, { id: 'sync', label: 'Sincronização' }, { id: 'trash', label: 'Lixeira' }] },
  { id: 'about', label: 'Sobre', items: [{ id: 'updates', label: 'Atualizações' }, { id: 'news', label: 'Novidades' }] },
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
        <SwitchRow title="Novas abas sem tirar o foco" help="Ligado: o favorito aberto em uma nova aba não recebe foco e você continua na aba atual. Desligado: a nova aba recebe o foco. “Abrir em segundo plano” e Shift+clique nunca dão foco, com a opção ligada ou não." checked={g.openInBackground} onChange={(v) => void updateSettings({ general: { openInBackground: v } })} />
        <SwitchRow title="Uma só nova aba" help="Se já existe uma aba vazia na janela, o Fenix foca nela em vez de abrir outra. Sem a permissão de abas, só vale para a nova aba aberta na Homepage do Fenix." checked={g.reuseNewTab} onChange={(v) => void updateSettings({ general: { reuseNewTab: v } })} />
        <SwitchRow title="Menu do Fenix no botão direito das páginas" help="Adicionar aos favoritos, favoritos do site, Gerenciar favoritos, “Adicionar a um grupo do Fenix” e “Atualizar link no grupo”. Desligado, o Fenix não coloca nada no menu de contexto das páginas." checked={settings.menus.page} onChange={(v) => void updateSettings({ menus: { page: v } })} />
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
      <h2>Listas e cartões</h2>
      <div className="card">
        <SwitchRow title="Mostrar ícones dos sites" checked={settings.ui.showFavicons} onChange={(v) => void updateSettings({ ui: { showFavicons: v } })} />
        <SwitchRow title="Mostrar tags nos favoritos" help="No Gerenciar (lista) e nos carrosséis confortáveis." checked={settings.ui.showTagsOnCards} onChange={(v) => void updateSettings({ ui: { showTagsOnCards: v } })} />
        <SwitchRow title="Mostrar o domínio nos cartões" checked={settings.ui.showDomainOnCards} onChange={(v) => void updateSettings({ ui: { showDomainOnCards: v } })} />
        <SwitchRow title="Botão “Detalhes e relacionados”" help="Desligado: some da linha do favorito no Gerenciar." checked={settings.ui.detailsPanel} onChange={(v) => void updateSettings({ ui: { detailsPanel: v } })} />
      </div>
    </div>
  );
}

/** Reduz a imagem (≤1920px, JPEG) antes de guardar: o fundo é local ao dispositivo e tem limite de tamanho. */
function downscale(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1920 / Math.max(img.width, img.height)); const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível ler a imagem.')); };
    img.src = url;
  });
}

function Slider({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void }) {
  return <Field label={`${label}: ${value}${unit}`}>{(id) => <input id={id} type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />}</Field>;
}

function HomepageSettings() {
  const { settings, updateSettings, attempt, toast, rev } = useApp();
  const [domain, setDomain] = useState('');
  const bg = useAsync(() => api.home.background(), [settings?.homepage.backgroundVersion, rev.settings]);
  if (!settings) return null;
  const h = settings.homepage; const pri = settings.priorities.domains;
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try { const data = await downscale(f); await attempt(() => api.home.setBackground(data)); toast('Imagem de fundo definida (fica só neste dispositivo).', 'success'); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  const addDomain = (rank: 'medium' | 'high') => {
    const d = getDomain(/^https?:\/\//i.test(domain.trim()) ? domain.trim() : `https://${domain.trim()}`);
    if (!d) { toast('Informe um domínio válido, como github.com.', 'error'); return; }
    void updateSettings({ priorities: { domains: { ...pri, [d]: rank } } }); setDomain('');
  };
  return (
    <div className="stack">
      <h2>Homepage</h2>
      <div className="card stack">
        <h3>Mais visitados</h3>
        <SwitchRow title="Mostrar “Mais visitados”" help="Até 16 sites do Chrome. Pede a permissão “topSites” na Homepage, ao clicar." checked={h.topSites} onChange={(v) => void updateSettings({ homepage: { topSites: v } })} />
        <div className="row"><span className="muted small grow">{plural(h.hiddenTopSites.length, 'site oculto', 'sites ocultos')}</span><Button size="sm" disabled={!h.hiddenTopSites.length} onClick={() => void updateSettings({ homepage: { hiddenTopSites: [] } })}>Mostrar todos de novo</Button></div>
      </div>
      <div className="card stack">
        <h3>Campo de pesquisa</h3>
        <Slider label="Opacidade" value={h.searchOpacity} min={10} max={100} unit="%" onChange={(v) => void updateSettings({ homepage: { searchOpacity: v } })} />
        <Slider label="Desfoque" value={h.searchBlur} min={0} max={24} unit="px" onChange={(v) => void updateSettings({ homepage: { searchBlur: v } })} />
        <div><Button size="sm" onClick={() => void updateSettings({ homepage: { searchOpacity: 100, searchBlur: 0 } })}>Restaurar padrão</Button></div>
      </div>
      <div className="card stack">
        <h3>Imagem de fundo</h3>
        <p className="muted small">Fica só neste dispositivo: não entra em backups nem na exportação.</p>
        {h.background && bg.data && <img src={bg.data} alt="Pré-visualização do fundo" style={{ maxWidth: 240, borderRadius: 8 }} />}
        <div className="row">
          <label className="btn btn--sm">Escolher imagem…<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <Button size="sm" disabled={!h.background} onClick={() => void attempt(() => api.home.clearBackground())}>Remover</Button>
        </div>
        <Slider label="Opacidade da imagem" value={h.backgroundOpacity} min={5} max={100} unit="%" onChange={(v) => void updateSettings({ homepage: { backgroundOpacity: v } })} />
      </div>
      <div className="card stack">
        <h3>Carrosséis (padrões para novos)</h3>
        <Field label="Layout">{() => <Segmented label="Layout padrão" value={settings.carousels.defaultLayout} onChange={(v) => void updateSettings({ carousels: { defaultLayout: v } })} options={[{ value: 'comfortable', label: 'Confortável' }, { value: 'compact', label: 'Compacto' }, { value: 'tile', label: 'Lado a lado' }]} />}</Field>
        <NumberField label="Itens visíveis (0 = automático)" value={settings.carousels.defaultVisible} min={0} max={12} onCommit={(v) => void updateSettings({ carousels: { defaultVisible: v } })} />
      </div>
      <div className="card stack">
        <h3>Fundo dos carrosséis</h3>
        <p className="muted small">Opacidade 0% remove o fundo (só os cartões aparecem sobre a imagem da Homepage).</p>
        <Slider label="Opacidade" value={h.carouselOpacity} min={0} max={100} unit="%" onChange={(v) => void updateSettings({ homepage: { carouselOpacity: v } })} />
        <Slider label="Desfoque" value={h.carouselBlur} min={0} max={24} unit="px" onChange={(v) => void updateSettings({ homepage: { carouselBlur: v } })} />
        <div><Button size="sm" onClick={() => void updateSettings({ homepage: { carouselOpacity: 0, carouselBlur: 0 } })}>Restaurar padrão</Button></div>
      </div>
      <div className="card stack">
        <h3>Prioridade de domínios</h3>
        <p className="muted small">Usada ao ordenar carrosséis por “Prioridade do domínio”.</p>
        <div className="row"><Input aria-label="Domínio" placeholder="github.com" value={domain} onChange={(e) => setDomain(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addDomain('high'); }} /><Button size="sm" onClick={() => addDomain('medium')}>Média</Button><Button size="sm" variant="primary" onClick={() => addDomain('high')}>Alta</Button></div>
        {Object.entries(pri).map(([d, r]) => (
          <div key={d} className="row"><span className="grow">{d}</span><span className="badge">{r === 'high' ? 'Alta' : 'Média'}</span>
            <Button size="sm" variant="ghost" onClick={() => { const { [d]: _x, ...rest } = pri; void updateSettings({ priorities: { domains: rest } }); }}>Remover</Button></div>
        ))}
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
        <Field label="Cards por linha (modo Miniaturas)" hint="Também pode ser trocado no topo da página Gerenciar. Automático ajusta ao tamanho da janela; com um número fixo, os cards diminuem junto com a janela e a quantidade só é reduzida quando já não cabem.">{(id) => (
          <select id={id} className="input" value={settings.manager.cardsPerRow} onChange={(e) => void updateSettings({ manager: { cardsPerRow: Number(e.target.value) } })}>
            <option value={0}>Automático</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>)}</Field>
        <SwitchRow title="Prévia do conteúdo nas pastas (modo Miniaturas)" help="Mostra uma colagem com os favoritos da pasta. Pastas que só têm outras pastas mantêm o ícone." checked={settings.manager.folderPreviews} onChange={(v) => void updateSettings({ manager: { folderPreviews: v } })} />
        <Field label="Ordem das pastas na árvore" hint="Só muda como a árvore lateral é exibida; a ordem das pastas no Chrome não é alterada.">{() => <Segmented label="Ordem das pastas" value={settings.ui.folderSort} onChange={(v) => void updateSettings({ ui: { folderSort: v } })} options={[{ value: 'default', label: 'Do Chrome' }, { value: 'recent', label: 'Recentes' }, { value: 'oldest', label: 'Antigas' }, { value: 'alpha', label: 'A–Z' }, { value: 'count', label: 'Mais itens' }]} />}</Field>
      </div>
    </div>
  );
}

/** Pesquisas recentes (a Homepage não mostra mais a lista). Ocultar a lista aqui NÃO apaga o histórico guardado. */
function RecentSearches() {
  const { settings, updateSettings, attempt, toast, rev } = useApp();
  const list = useAsync(() => api.search.recent(), [rev.meta, rev.settings]);
  if (!settings) return null;
  const s = settings.search; const items = list.data ?? [];
  const reload = () => list.reload();
  return (
    <div className="card stack" data-testid="recent-searches">
      <SwitchRow title="Guardar pesquisas recentes" help="Só os textos da busca local; pesquisas :g e :d nunca são guardadas." checked={s.saveRecent} onChange={(v) => void updateSettings({ search: { saveRecent: v } })} />
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <strong className="grow">Pesquisas recentes ({items.length})</strong>
        <Button size="sm" aria-pressed={!s.recentListVisible} onClick={() => void updateSettings({ search: { recentListVisible: !s.recentListVisible } })}>{s.recentListVisible ? 'Ocultar lista' : 'Mostrar lista'}</Button>
        <Button size="sm" disabled={!items.length} onClick={() => void attempt(async () => { await api.search.clearRecent(); reload(); toast('Pesquisas recentes apagadas.', 'success'); })}>Apagar histórico</Button>
      </div>
      {!s.recentListVisible ? <p className="muted small">Lista oculta. {plural(items.length, 'pesquisa continua guardada', 'pesquisas continuam guardadas')}; nada foi apagado.</p>
        : !items.length ? <p className="muted small">Nenhuma pesquisa guardada.</p>
        : <ul className="plain-list" style={{ maxHeight: 240 }}>{items.map((r) => (
          <li key={r} className="row" style={{ gap: 8, alignItems: 'center' }}><span className="grow truncate" title={r}>{r}</span><Button size="sm" variant="ghost" icon="x" aria-label={`Remover “${r}” do histórico`} onClick={() => void attempt(async () => { await api.search.removeRecent(r); reload(); })} /></li>
        ))}</ul>}
    </div>
  );
}

function SearchSettings() {
  const { settings, updateSettings } = useApp();
  if (!settings) return null;
  const s = settings.search; const crit = settings.related.criteria as string[];
  const toggleCrit = (k: string, on: boolean) => void updateSettings({ related: { criteria: on ? [...new Set([...crit, k])] : crit.filter((x) => x !== k) } });
  return (
    <div className="stack">
      <h2>Busca</h2>
      <div className="card stack">
        <NumberField label="Máximo de resultados" value={s.maxResults} min={20} max={1000} onCommit={(v) => void updateSettings({ search: { maxResults: v } })} />
      </div>
      <h2>Histórico</h2>
      <RecentSearches />
      <h2>Histórico do Chrome (:h)</h2>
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
  const store = useAsync(() => storageInfo(), []);
  const integrity = useAsync(() => api.safety.verifyIntegrity(), [rev.bookmark, rev.folder, rev.tag]);
  const download = async () => {
    const d = await attempt(() => api.safety.diagnostics()); if (!d) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'fenix-diagnostico.json'; a.click(); URL.revokeObjectURL(url);
  };
  const persist = async () => {
    const g = await ensurePersistence(true);
    const info = await storageInfo(); const m = persistenceMessage(g, info.unlimited);
    toast(m.text, m.kind); store.reload();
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
        {store.data && (
          <dl className="kv" data-testid="storage-info">
            <dt>Persistência</dt><dd>{store.data.persisted === null ? 'indisponível' : store.data.persisted ? 'concedida' : 'não concedida (o Chrome decide sozinho; não há pergunta)'}</dd>
            <dt>Armazenamento ilimitado</dt><dd>{store.data.unlimited ? 'ativo: o Chrome não apaga os dados por falta de espaço' : 'inativo'}</dd>
            {store.data.usage !== null && <><dt>Em uso</dt><dd>{(store.data.usage / 1048576).toFixed(1)} MB</dd></>}
          </dl>
        )}
        <p className="hint">O diagnóstico traz só contagens e metadados, nunca endereços ou anotações.</p>
      </div>
    </div>
  );
}

export function NumberField({ label, value, min, max, hint, onCommit }: { label: string; value: number; min: number; max: number; hint?: string; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const n = Math.round(Number(text)); if (Number.isFinite(n)) onCommit(Math.min(max, Math.max(min, n))); else setText(String(value)); };
  return <Field label={label} hint={hint ?? `Entre ${min} e ${max}.`}>{(id) => <Input id={id} type="number" min={min} max={max} value={text} style={{ width: 120 }} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />}</Field>;
}

function ChecksSettings() {
  const { settings, updateSettings } = useApp();
  if (!settings) return null;
  const d = settings.duplicates;
  return (
    <div className="stack">
      <h2>Duplicatas: o que conta como a mesma URL</h2>
      <div className="card">
        <SwitchRow title="Ignorar http × https" checked={d.ignoreProtocol} onChange={(v) => void updateSettings({ duplicates: { ignoreProtocol: v } })} />
        <SwitchRow title="Ignorar “www.”" checked={d.ignoreWww} onChange={(v) => void updateSettings({ duplicates: { ignoreWww: v } })} />
        <SwitchRow title="Ignorar o trecho #âncora" checked={d.ignoreHash} onChange={(v) => void updateSettings({ duplicates: { ignoreHash: v } })} />
        <SwitchRow title="Ignorar parâmetros de rastreamento (utm_*, fbclid…)" checked={d.ignoreTrackingParams} onChange={(v) => void updateSettings({ duplicates: { ignoreTrackingParams: v } })} />
      </div>
      <h2>Classificador de recursos</h2>
      <div className="card">
        <SwitchRow title="Pular links quebrados" help="Status “broken” da última verificação de links." checked={settings.classifier.skipBroken} onChange={(v) => void updateSettings({ classifier: { skipBroken: v } })} />
        <SwitchRow title="Pular links bloqueados" help="Sites que barraram a verificação de links (proteção anti-robô)." checked={settings.classifier.skipBlocked} onChange={(v) => void updateSettings({ classifier: { skipBlocked: v } })} />
        <SwitchRow title="Pular links redirecionados" help="Status “redirect” da última verificação de links." checked={settings.classifier.skipRedirected} onChange={(v) => void updateSettings({ classifier: { skipRedirected: v } })} />
      </div>
      <h2>Verificação automática</h2>
      <div className="card">
        <SwitchRow title="Pular recursos (tag “resources”) nas verificações e miniaturas" help="Valor padrão. Favoritos e pastas marcados como “ignorar” são sempre pulados." checked={settings.automation.skipAssets} onChange={(v) => void updateSettings({ automation: { skipAssets: v } })} />
        <SwitchRow title="Verificar links da rede local" help="Desligado: localhost e IPs privados nunca são consultados (a URL final também é conferida)." checked={settings.links.allowPrivateHosts} onChange={(v) => void updateSettings({ links: { allowPrivateHosts: v } })} />
      </div>
    </div>
  );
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

const SECTIONS: Record<string, () => JSX.Element | null> = { updates: Updates, general: General, permissions: Permissions, checks: ChecksSettings, appearance: Appearance, homepage: HomepageSettings, manager: ManagerSettings, search: SearchSettings, safety: Safety, io: ImportExport, backups: Backups, sync: Sync, trash: TrashSettings, news: News, thumbnails: ThumbnailSettings, processes: ProcessSettings };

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
