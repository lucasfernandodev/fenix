import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { navigate, useRoute } from '@/ui-core/router';
import { Favicon } from '@/components/Favicon';
import { hasTabsPermission, listOpenTabs, requestTabsPermission } from '@/ui-core/browser';
import { useThumbs } from '@/ui-core/thumbs';
import { ThumbsJobButton } from '@/components/ThumbsModal';
import { Button, EmptyState, Field, Input, Icon, Modal, Spinner } from '@/components/ui';
import { Sessions } from './Sessions';
import { plural } from '@/core/i18n';
import { DEFAULT_NORMALIZE, normalizeUrl } from '@/core/utils/url';
import type { Group } from '@/core/types';

const clip = (s: string, n = 40): string => (s.length > n ? s.slice(0, n) + '...' : s);
const key = (u: string): string => normalizeUrl(u, DEFAULT_NORMALIZE);

function Collage({ group }: { group: Group }) {
  const first = group.items.slice(0, 4); const th = useThumbs(first.map((i) => i.url));
  return (
    <div className="grp-collage" aria-hidden="true">
      {first.length === 0 && <span className="muted small">Vazio</span>}
      {first.map((i) => th[i.url] ? <img key={i.id} src={th[i.url]} alt="" /> : <span key={i.id} className="grp-fav"><Favicon url={i.url} size={64} width={28} height={28} /></span>)}
    </div>
  );
}

function GroupDialog({ initial, onSave, onClose }: { initial?: Group; onSave: (name: string, color: string) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? ''); const [color, setColor] = useState(initial?.color ?? '#4f8cff'); const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); const ok = await onSave(name, color); setBusy(false); if (ok) onClose(); };
  return (
    <Modal title={initial ? 'Editar grupo' : 'Novo grupo'} onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={busy || !name.trim()} onClick={() => void submit()}>Salvar</Button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Nome">{(id) => <Input id={id} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Cor">{(id) => <Input id={id} type="color" value={color} style={{ width: 64, padding: 2 }} onChange={(e) => setColor(e.target.value)} />}</Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function AddSites({ group, onClose }: { group: Group; onClose: () => void }) {
  const { toast, attempt } = useApp();
  const [tab, setTab] = useState<'tabs' | 'bookmarks'>('tabs');
  const [perm, setPerm] = useState<boolean | null>(null);
  const [open, setOpen] = useState<Array<{ url: string; title: string }>>([]);
  const [q, setQ] = useState(''); const [found, setFound] = useState<Array<{ url: string; title: string }>>([]);
  const [sel, setSel] = useState<Map<string, { url: string; title: string }>>(new Map());
  const have = useMemo(() => new Set(group.items.map((i) => key(i.url))), [group]);
  useEffect(() => { void hasTabsPermission().then((p) => { setPerm(p); if (p) void listOpenTabs().then(setOpen); }); }, []);
  useEffect(() => { if (tab !== 'bookmarks') return; const t = setTimeout(() => { void api.bookmarks.find({ query: q, limit: 100 }).then((r) => setFound(r.map((b) => ({ url: b.url, title: b.title })))).catch(() => setFound([])); }, 200); return () => clearTimeout(t); }, [q, tab]);
  const allow = () => { void requestTabsPermission().then(async (ok) => { setPerm(ok); if (ok) setOpen(await listOpenTabs()); else toast('Sem a permissão, o Fenix não vê as abas abertas.', 'error'); }); }; // direto no clique
  const list = tab === 'tabs' ? open : found;
  const toggle = (it: { url: string; title: string }) => setSel((m) => { const n = new Map(m); const k = key(it.url); if (n.has(k)) n.delete(k); else n.set(k, it); return n; });
  const add = async () => { const r = await attempt(() => api.groups.addItems(group.id, [...sel.values()])); if (r) { toast(`${plural(r.added, 'site adicionado', 'sites adicionados')}${r.skipped ? ` (${r.skipped} já estavam ou eram inválidos)` : ''}.`, 'success'); onClose(); } };
  return (
    <Modal title="Adicionar sites" onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!sel.size} onClick={() => void add()}>Adicionar {sel.size || ''}</Button></>}>
      <div className="stack">
        <div className="seg" role="radiogroup" aria-label="Origem">
          <button type="button" role="radio" aria-checked={tab === 'tabs'} className="seg-btn" onClick={() => setTab('tabs')}>Abas abertas</button>
          <button type="button" role="radio" aria-checked={tab === 'bookmarks'} className="seg-btn" onClick={() => setTab('bookmarks')}>Favoritos</button>
        </div>
        {tab === 'tabs' && perm === false && (
          <div className="stack"><p>Para listar as abas abertas, o Fenix precisa da permissão <strong>tabs</strong>. Ela só permite ler endereço e título das abas; nada é enviado para fora.</p><div><Button variant="primary" onClick={allow}>Permitir acesso às abas</Button></div></div>
        )}
        {tab === 'bookmarks' && <Input aria-label="Buscar favoritos" placeholder="Buscar favoritos…" value={q} onChange={(e) => setQ(e.target.value)} />}
        {(tab === 'bookmarks' || perm) && (
          <div className="grp-pick" role="group" aria-label="Sites">
            {!list.length ? <p className="muted small">Nada para mostrar.</p> : list.map((it) => {
              const k = key(it.url); const present = have.has(k);
              return (
                <label key={k + it.title} className="grp-pick-row" data-present={present || undefined}>
                  <input type="checkbox" disabled={present} checked={present || sel.has(k)} onChange={() => toggle(it)} />
                  <Favicon url={it.url} size={32} width={16} height={16} />
                  <span className="grow" style={{ minWidth: 0 }}><span className="truncate" style={{ display: 'block' }} title={it.title}>{clip(it.title || it.url)}</span><span className="muted small truncate" style={{ display: 'block' }} title={it.url}>{clip(it.url)}</span></span>
                  {present && <span className="badge">já no grupo</span>}
                </label>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Detail({ id }: { id: string }) {
  const { rev, toast, attempt } = useApp();
  const groups = useAsync(() => api.groups.list(), [rev.group]);
  const g = groups.data?.find((x) => x.id === id);
  const th = useThumbs(g?.items.map((i) => i.url) ?? []);
  const [sel, setSel] = useState<Set<string>>(new Set()); const [add, setAdd] = useState(false); const [edit, setEdit] = useState(false);
  if (groups.loading && !groups.data) return <div className="center" style={{ padding: 24 }}><Spinner /></div>;
  if (!g) return <EmptyState icon="grid" title="Grupo não encontrado"><Button onClick={() => navigate('/groups')}>Voltar aos grupos</Button></EmptyState>;
  const chosen = g.items.filter((i) => sel.has(i.id));
  const restore = async (items: typeof g.items) => { const r = await api.groups.open(g.id, items.length === g.items.length ? undefined : items.map((i) => i.id)); toast(`${plural(r.opened, 'aba aberta', 'abas abertas')}.`, 'success'); };
  return (
    <section className="stack">
      <div className="page-head page-head--row">
        <div className="row" style={{ gap: 8, alignItems: 'center' }}><Button variant="ghost" icon="back" aria-label="Voltar aos grupos" onClick={() => navigate('/groups')} /><span className="grp-dot" style={{ background: g.color }} /><h1 style={{ margin: 0 }}>{g.name}</h1></div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Button onClick={() => setEdit(true)} icon="edit">Editar</Button>
          <Button onClick={() => setAdd(true)} icon="plus">Adicionar sites</Button>
          <ThumbsJobButton target={{ urls: g.items.map((i) => i.url) }} />
          <Button variant="primary" disabled={!g.items.length} onClick={() => void restore(chosen.length ? chosen : g.items)}>{chosen.length ? `Abrir ${chosen.length} selecionados` : 'Abrir todos'}</Button>
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className={`toolbar toolbar--wrap ${chosen.length ? 'toolbar--sel' : ''}`}>
          <span className="grow small">{chosen.length ? plural(chosen.length, 'selecionado', 'selecionados') : plural(g.items.length, 'site', 'sites')}</span>
          <Button size="sm" disabled={!g.items.length} onClick={() => setSel(sel.size === g.items.length ? new Set() : new Set(g.items.map((i) => i.id)))}>{sel.size === g.items.length && g.items.length ? 'Limpar seleção' : 'Selecionar todos'}</Button>
          <Button size="sm" variant="danger" icon="trash" disabled={!chosen.length} onClick={() => void attempt(() => api.groups.removeItems(g.id, chosen.map((i) => i.id))).then(() => setSel(new Set()))}>Tirar do grupo</Button>
        </div>
        {!g.items.length ? <EmptyState icon="grid" title="Grupo vazio">Use “Adicionar sites” para trazer abas abertas ou favoritos.</EmptyState>
          : g.items.map((i) => (
            <div key={i.id} className="list-row">
              <input type="checkbox" aria-label={`Selecionar ${i.title}`} checked={sel.has(i.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} />
              {th[i.url] ? <img className="grp-row-thumb" src={th[i.url]} alt="" /> : <Favicon url={i.url} size={32} width={20} height={20} />}
              <div className="grow" style={{ minWidth: 0 }}><div className="chk-title" title={i.title}>{clip(i.title)}</div><div className="muted small chk-url" title={i.url}>{clip(i.url)}</div></div>
            </div>
          ))}
      </div>
      {add && <AddSites group={g} onClose={() => setAdd(false)} />}
      {edit && <GroupDialog initial={g} onClose={() => setEdit(false)} onSave={async (n, c) => !!(await attempt(() => api.groups.update(g.id, { name: n, color: c })))} />}
    </section>
  );
}

const GRID_MAX = 440; // altura máxima (px) da grade de grupos antes de recolher

/** Grade que recolhe numa altura máxima, cortando só entre fileiras (nenhum card aparece pela metade), com botão para expandir. */
function ClampedGrid({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false); const [clamp, setClamp] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => {
      const kids = Array.from(el.children) as HTMLElement[]; if (!kids.length) { setClamp(null); return; }
      const bottoms = kids.map((k) => k.offsetTop + k.offsetHeight);
      if (Math.max(...bottoms) <= GRID_MAX) { setClamp(null); return; }
      const fits = bottoms.filter((b) => b <= GRID_MAX);
      setClamp(fits.length ? Math.max(...fits) : Math.min(...bottoms)); // ao menos a primeira fileira
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, [count]);
  const clipped = clamp !== null && !open;
  return (
    <div className="grp-clamp">
      <div ref={ref} className="grp-grid" data-clipped={clipped || undefined} style={clipped ? { maxHeight: clamp as number } : undefined}>{children}</div>
      {clamp !== null && <div className="grp-more"><Button size="sm" icon={open ? 'chevronUp' : 'chevronDown'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Mostrar menos' : `Mostrar todos (${count})`}</Button></div>}
    </div>
  );
}

const when = (at: number): string => new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function SectionHead({ icon, title, hint, action }: { icon: 'grid' | 'layers'; title: string; hint: string; action?: ReactNode }) {
  return (
    <div className="gsec-head">
      <Icon name={icon} size={22} />
      <div className="gsec-titles"><h2 className="gsec-title">{title}</h2><p className="muted small gsec-hint">{hint}</p></div>
      {action}
    </div>
  );
}

/** Resumo das sessões salvas na página Grupos: as mais recentes; o resto fica em “Ver todas”. */
function SessionsPreview() {
  const { settings, rev } = useApp();
  const list = useAsync(() => api.sessions.list(), [rev.meta, rev.settings]);
  const on = !!settings?.sessions.enabled; const shown = (list.data ?? []).slice(0, 5);
  return (
    <div className="card gsec" data-testid="sessions-section">
      <SectionHead icon="layers" title="Sessões salvas" hint="Retome conjuntos de abas guardados antes." action={on ? <Button icon="list" onClick={() => navigate('/groups/sessions')}>Ver todas</Button> : undefined} />
      {!on ? <p className="muted small">As sessões estão desligadas. <Button size="sm" onClick={() => navigate('/settings/sessions')}>Abrir configurações</Button></p>
        : list.loading && !list.data ? <div className="center" style={{ padding: 12 }}><Spinner /></div>
        : !shown.length ? <p className="muted small">Nenhuma sessão guardada ainda. A sessão anterior aparece aqui na próxima vez que o navegador abrir.</p>
        : (
          <div className="ses-grid">
            {shown.map((s) => (
              <button key={s.id} type="button" className="ses-card" onClick={() => navigate(`/groups/sessions/${s.id}`)} aria-label={`Abrir sessão de ${when(s.at)}`}>
                <span className="ses-when">{when(s.at)}</span>
                <span className="muted small">{plural(s.count, 'aba', 'abas')}{s.manual ? ' · manual' : ''}</span>
              </button>
            ))}
          </div>
        )}
    </div>
  );
}

export function GroupsPage() {
  const route = useRoute(); const { rev, toast, attempt } = useApp();
  const id = route.path.split('/')[2];
  const groups = useAsync(() => api.groups.list(), [rev.group]);
  const [dlg, setDlg] = useState<{ t: 'new' } | { t: 'edit'; g: Group } | { t: 'del'; g: Group } | null>(null);
  if (id === 'sessions') return (
    <section className="stack">
      <div className="page-head page-head--row"><div className="row" style={{ gap: 8, alignItems: 'center' }}><Button variant="ghost" icon="back" aria-label="Voltar aos grupos" onClick={() => navigate('/groups')} /><h1 style={{ margin: 0 }}>Sessões salvas</h1></div></div>
      <Sessions initialId={route.path.split('/')[3]} />
    </section>
  );
  if (id) return <Detail id={id} />;
  const list = groups.data ?? [];
  return (
    <section className="stack">
      <h1 className="sr-only">Grupos</h1>
      <div className="card gsec" data-testid="groups-section">
        <SectionHead icon="grid" title="Grupos" hint="Guarde conjuntos de sites para abrir juntos." action={<Button variant="primary" icon="plus" onClick={() => setDlg({ t: 'new' })}>Novo grupo</Button>} />
      {groups.loading && !groups.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
        : !list.length ? <EmptyState icon="grid" title="Nenhum grupo ainda">Grupos guardam conjuntos de sites para abrir juntos.</EmptyState>
        : (
          <ClampedGrid count={list.length}>
            {list.map((g) => (
              <div key={g.id} className="grp-card" style={{ ['--grp' as string]: g.color }}>
                <button type="button" className="grp-main" onClick={() => navigate(`/groups/${g.id}`)} aria-label={`Abrir grupo ${g.name}`}>
                  <Collage group={g} /><span className="grp-name" title={g.name}>{clip(g.name, 32)}</span><span className="muted small">{plural(g.items.length, 'site', 'sites')}</span>
                </button>
                <div className="grp-actions">
                  <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${g.name}`} title="Editar" onClick={() => setDlg({ t: 'edit', g })} />
                  <Button size="sm" variant="ghost" aria-label={`Duplicar ${g.name}`} title="Duplicar" onClick={() => void attempt(() => api.groups.duplicate(g.id))}>⧉</Button>
                  <Button size="sm" variant="ghost" icon="trash" aria-label={`Excluir ${g.name}`} title="Excluir" onClick={() => setDlg({ t: 'del', g })} />
                </div>
              </div>
            ))}
          </ClampedGrid>
        )}
      </div>
      <SessionsPreview />
      {dlg?.t === 'new' && <GroupDialog onClose={() => setDlg(null)} onSave={async (n, c) => { const r = await attempt(() => api.groups.create(n, c)); if (r) navigate(`/groups/${r.id}`); return !!r; }} />}
      {dlg?.t === 'edit' && <GroupDialog initial={dlg.g} onClose={() => setDlg(null)} onSave={async (n, c) => !!(await attempt(() => api.groups.update(dlg.g.id, { name: n, color: c })))} />}
      {dlg?.t === 'del' && (
        <Modal title="Excluir grupo" onClose={() => setDlg(null)} footer={<><Button onClick={() => setDlg(null)}>Cancelar</Button><Button variant="danger" onClick={() => { const g = dlg.g; setDlg(null); void attempt(() => api.groups.remove(g.id)).then(() => toast(`Grupo “${clip(g.name, 32)}” excluído.`, 'success')); }}>Excluir</Button></>}>
          <p>O grupo “{dlg.g.name}” e a lista de {plural(dlg.g.items.length, 'site', 'sites')} serão apagados. Seus favoritos não são afetados. Não há lixeira para grupos.</p>
        </Modal>
      )}
    </section>
  );
}
