import { ThemeToggle } from '@/components/ThemeToggle';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { faviconUrl } from '@/ui-core/favicon';
import { Button, Field, Icon, Input, MenuPopup, Segmented } from '@/components/ui';
import { openIncognito } from '@/ui-core/browser';
import { reloadExtension, useReloadState } from '@/ui-core/extension';
import type { Bookmark, FolderNode, Tag } from '@/core/types';
import { FolderPicker, findNode, pathTo } from './FolderPicker';

const flat = (nodes: FolderNode[]): Array<{ id: string; label: string }> => nodes.flatMap((n) => [{ id: n.id, label: n.name }, ...flat(n.children)]);

interface PageData { url: string; title: string; description: string; selection: string; tabId?: number; windowId?: number }
type ThumbChoice = 'auto' | 'link' | 'none';

const hostOf = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/** A aba atual (ou a indicada em `?tab=` quando o popup abre numa janelinha, pelo menu do botão direito). Em testes, `chrome.storage.session['fenix:test-tab']` simula a aba. */
/** Aba onde o favorito abre ao clicar: a indicada em `?tab=` ou a ativa da janela atual. */
async function targetTabId(): Promise<number | undefined> {
  const wanted = Number(new URLSearchParams(location.search).get('tab'));
  if (Number.isFinite(wanted) && wanted > 0) return wanted;
  try { return (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id; } catch { return undefined; }
}

async function currentPage(): Promise<PageData | null> {
  try {
    const t = (await chrome.storage.session.get('fenix:test-tab'))['fenix:test-tab'] as Partial<PageData> | undefined;
    if (t?.url) return { url: t.url, title: t.title ?? t.url, description: t.description ?? '', selection: t.selection ?? '', windowId: t.windowId };
  } catch { /* sem hook de teste */ }
  try {
    const wanted = Number(new URLSearchParams(location.search).get('tab'));
    const tab = Number.isFinite(wanted) && wanted > 0 ? await chrome.tabs.get(wanted) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (!tab?.url || !/^https?:/i.test(tab.url)) return null;
    let description = '', selection = '';
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id as number }, func: () => ({ d: document.querySelector<HTMLMetaElement>('meta[name="description"],meta[property="og:description"]')?.content ?? '', s: String(window.getSelection() ?? '') }) });
      description = (r?.result as { d: string } | undefined)?.d ?? ''; selection = (r?.result as { s: string } | undefined)?.s ?? '';
    } catch { /* páginas protegidas não aceitam script */ }
    return { url: tab.url, title: tab.title ?? tab.url, description, selection, tabId: tab.id, windowId: tab.windowId };
  } catch { return null; }
}

/**
 * Campo com o botão “Atualizar campo” (só para favorito já salvo): traz de volta o valor atual da página.
 * Flutua no centro-direito de um input ou no canto inferior direito de um textarea; só aparece se a página tem um valor diferente do campo.
 */
function Float({ alt, value, onUse, area, children }: { alt: string; value: string; onUse: (v: string) => void; area?: boolean; children: React.ReactNode }) {
  const show = !!alt.trim() && alt.trim() !== value.trim();
  return (
    <div className={`pop-fld ${show ? 'has-reset' : ''} ${area ? 'is-area' : ''}`}>
      {children}
      {show && <button type="button" className="pop-reset" title="Atualizar campo" aria-label="Atualizar campo" data-testid="field-reset" onClick={() => onUse(alt)}><Icon name="refresh" size={14} /></button>}
    </div>
  );
}

function TagPicker({ all, chosen, pending, suggested, onChange }: { all: Tag[]; chosen: string[]; pending: string[]; suggested: Tag[]; onChange: (ids: string[], pending: string[]) => void }) {
  const [text, setText] = useState('');
  const byId = new Map(all.map((t) => [t.id, t]));
  const q = text.trim().toLowerCase();
  const options = all.filter((t) => !t.system && !chosen.includes(t.id) && (!q || t.name.toLowerCase().includes(q))).slice(0, 6);
  const add = (name: string) => {
    const n = name.trim(); if (!n) return;
    const hit = all.find((t) => !t.system && t.name.toLowerCase() === n.toLowerCase());
    if (hit) { if (!chosen.includes(hit.id)) onChange([...chosen, hit.id], pending); }
    else if (!pending.some((p) => p.toLowerCase() === n.toLowerCase())) onChange(chosen, [...pending, n]);
    setText('');
  };
  const sug = suggested.filter((t) => !chosen.includes(t.id)).slice(0, 5);
  return (
    <div className="stack" style={{ gap: 6 }}>
      {(chosen.length > 0 || pending.length > 0) && (
        <div className="pop-tags">
          {chosen.map((id) => byId.get(id)).filter((t): t is Tag => !!t).map((t) => <button key={t.id} type="button" className="pop-chip" aria-pressed title="Remover" onClick={() => onChange(chosen.filter((x) => x !== t.id), pending)}>{t.name} ×</button>)}
          {pending.map((n) => <button key={n} type="button" className="pop-chip" aria-pressed title="Remover (tag nova)" onClick={() => onChange(chosen, pending.filter((x) => x !== n))}>{n} ×</button>)}
        </div>
      )}
      <Input aria-label="Adicionar tag" placeholder="Adicionar tag" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }} />
      {(q ? options : sug).length > 0 && <div className="pop-tags">{(q ? options : sug).map((t) => <button key={t.id} type="button" className="pop-chip" onClick={() => add(t.name)}>{q ? t.name : `+ ${t.name}`}</button>)}</div>}
      {q && !all.some((t) => t.name.toLowerCase() === q) && <button type="button" className="pop-link" onClick={() => add(text)}>Criar tag “{text.trim()}”</button>}
    </div>
  );
}

function AddForm({ page, sug }: { page: PageData; sug: ReturnType<typeof useAsync<Awaited<ReturnType<typeof api.popup.suggest>> | null>> }) {
  const { toast } = useApp();
  const tree = useAsync(() => api.folders.tree(), []);
  const tags = useAsync(() => api.tags.list(), []);
  const have = useAsync(() => api.thumbs.status([page.url]), [page.url]);
  const folders = useMemo(() => flat(tree.data ?? []), [tree.data]);
  const exact: Bookmark | null = sug.data?.exact ?? null;
  const [title, setTitle] = useState(page.title);
  const [url, setUrl] = useState(page.url);
  const [advanced, setAdvanced] = useState(false);
  const [folderId, setFolderId] = useState('');
  const [desc, setDesc] = useState(page.description);
  const [notes, setNotes] = useState(page.selection);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [thumb, setThumb] = useState<ThumbChoice>('auto');
  const [thumbLink, setThumbLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const seeded = useRef(false);
  // favorito já salvo: o formulário abre com os dados dele (a página só entra como texto alternativo)
  useEffect(() => {
    if (seeded.current || !sug.data || !have.data) return; seeded.current = true;
    if (exact) {
      setTitle(exact.title); setUrl(exact.url); setDesc(exact.description ?? ''); setNotes(exact.notes ?? ''); setFolderId(exact.folderId); setPicked(exact.tags.filter((id) => !(tags.data ?? []).find((t) => t.id === id)?.system));
      if (have.data[page.url]?.status === 'ok') setThumb('none'); // não troca uma miniatura boa sem o usuário pedir
    }
  }, [sug.data, have.data, exact, tags.data, page.url]);
  useEffect(() => { if (!folderId && folders.length && (sug.data || sug.error) && !exact) { let last = ''; try { last = localStorage.getItem('fenix-popup-folder') ?? ''; } catch { /* ok */ } setFolderId(folders.some((f) => f.id === last) ? last : folders[0].id); } }, [folders, folderId, sug.data, sug.error, exact]);
  const chosen = picked ?? (sug.data?.tags.map((t) => t.id) ?? []);

  const finalUrl = url.trim();
  const urlOk = /^https?:\/\/\S+$/i.test(finalUrl);
  const thumbnail = async () => {
    try {
      // “Automática”: primeiro og:image; se não der, a captura da página (feita pelo próprio módulo de miniaturas)
      if (thumb === 'auto') await api.thumbs.start({ urls: [finalUrl], mode: 'auto', redo: 'all' });
      else if (thumb === 'link' && /^https?:\/\//i.test(thumbLink.trim())) await api.thumbs.setManual(finalUrl, { kind: 'link', url: thumbLink.trim() });
    } catch { toast('Favorito salvo, mas a miniatura não pôde ser gerada agora.', 'info'); }
  };
  const resolveTags = async (): Promise<string[]> => {
    const ids = [...chosen];
    for (const name of pending) { try { ids.push((await api.tags.create(name)).id); } catch { const hit = (await api.tags.list()).find((t) => t.name.toLowerCase() === name.toLowerCase()); if (hit) ids.push(hit.id); } }
    return [...new Set(ids)];
  };
  const save = async () => {
    setBusy(true);
    try {
      const tagIds = await resolveTags();
      if (exact) {
        // o favorito existente é ATUALIZADO (nada novo é criado); as tags de sistema dele são preservadas
        const sys = exact.tags.filter((id) => (tags.data ?? []).find((t) => t.id === id)?.system);
        await api.bookmarks.update(exact.id, { title: title.trim() || exact.title, url: finalUrl, description: desc, notes, tags: [...tagIds, ...sys] });
        if (folderId && folderId !== exact.folderId) await api.bookmarks.move([exact.id], folderId);
        await thumbnail(); setDone(`Favorito atualizado em “${folders.find((f) => f.id === folderId)?.label.trim() ?? 'pasta'}”.`); return;
      }
      try { localStorage.setItem('fenix-popup-folder', folderId); } catch { /* ok */ }
      const b = await api.bookmarks.create({ title: title.trim() || finalUrl, url: finalUrl, folderId, tags: tagIds, description: desc.trim() || undefined, notes: notes.trim() || undefined });
      await thumbnail(); setDone(`Salvo em “${folders.find((f) => f.id === b.folderId)?.label.trim() ?? 'pasta'}”.`);
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  if (done) return <div className="pop-sug" role="status"><strong>{done}</strong></div>;
  const hint = thumb === 'auto' ? 'Depois de salvar, tenta a imagem de divulgação da página (og:image) e, se não houver, faz a captura da página.'
    : thumb === 'link' ? 'Baixa a imagem deste endereço.' : exact && have.data?.[page.url]?.status === 'ok' ? 'A miniatura atual será mantida.' : 'Sem miniatura.';
  return (
    <div className="stack" style={{ gap: 10 }}>
      {exact && <div className="pop-sug" role="status"><strong className="small">Esta página já está salva.</strong><span className="pop-msg">Os campos abaixo mostram o favorito salvo; ao salvar, ele é atualizado.</span></div>}
      <Field label="Título">{(id) => <Float alt={exact ? page.title : ''} value={title} onUse={setTitle}><Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} /></Float>}</Field>
      <Field label="Endereço (URL)">{(id) => <Float alt={exact ? page.url : ''} value={url} onUse={setUrl}><Input id={id} type="url" inputMode="url" spellCheck={false} aria-invalid={!urlOk || undefined} value={url} onChange={(e) => setUrl(e.target.value)} /></Float>}</Field>
      <Field label="Pasta">{(id) => <FolderPicker id={id} tree={tree.data ?? []} value={folderId} onChange={setFolderId} />}</Field>
      <Field label="Tags">{() => <TagPicker all={tags.data ?? []} chosen={chosen} pending={pending} suggested={sug.data?.tags ?? []} onChange={(ids, p) => { setPicked(ids); setPending(p); }} />}</Field>
      <Field label="Miniatura">{() => <Segmented label="Miniatura" value={thumb} onChange={setThumb} options={[{ value: 'auto', label: 'Automática' }, { value: 'link', label: 'Link da imagem' }, { value: 'none', label: 'Nenhuma' }]} />}</Field>
      {thumb === 'link' && <Input aria-label="Endereço da imagem" placeholder="https://…/imagem.jpg" value={thumbLink} onChange={(e) => setThumbLink(e.target.value)} />}
      <p className="pop-msg" style={{ marginTop: -4 }}>{hint}</p>
      <button type="button" className="pop-adv" aria-expanded={advanced} aria-controls="pop-advanced" data-testid="advanced-toggle" onClick={() => setAdvanced((v) => !v)}><Icon name={advanced ? 'chevronDown' : 'chevronRight'} size={14} />Avançado</button>
      {advanced && (
        <div id="pop-advanced" className="stack" style={{ gap: 10 }} data-testid="advanced-fields">
          <Field label="Descrição">{(id) => <Float area alt={exact ? page.description : ''} value={desc} onUse={setDesc}><textarea id={id} className="input textarea" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} /></Float>}</Field>
          <Field label="Anotações">{(id) => <Float area alt={exact ? page.selection : ''} value={notes} onUse={setNotes}><textarea id={id} className="input textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Float>}</Field>
        </div>
      )}
      <Button variant="primary" icon={exact ? 'check' : 'plus'} disabled={busy || !folderId || !urlOk || (thumb === 'link' && !/^https?:\/\//i.test(thumbLink.trim()))} onClick={() => void save()}>{exact ? 'Atualizar favorito' : 'Salvar favorito'}</Button>
    </div>
  );
}

function Browse() {
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | null | undefined>(undefined); // undefined = abre na Barra de favoritos; null = início (as raízes)
  const tree = useAsync(() => api.folders.tree(), []);
  const root = tree.data ?? [];
  const curId = folder === undefined ? (root[0]?.id ?? null) : folder;
  const found = useAsync(() => (q.trim() ? api.bookmarks.find({ query: q.trim(), limit: 40 }) : Promise.resolve(null)), [q]);
  const inFolder = useAsync(() => (curId ? api.bookmarks.inFolder(curId) : Promise.resolve([])), [curId]);
  const cur = curId ? findNode(root, curId) : null;
  const subs = cur ? cur.children : root;
  const trail = pathTo(root, curId);
  const [menu, setMenu] = useState<{ x: number; y: number; b: Bookmark } | null>(null);
  const [err, setErr] = useState('');
  /** No popup, clicar abre na aba atual (o contrário do resto do Fenix); o menu oferece outra aba e janela anônima. */
  const open = (url: string) => { void (async () => {
    const id = await targetTabId();
    try { if (id !== undefined) await chrome.tabs.update(id, { url, active: true }); else await chrome.tabs.create({ url, active: true }); } catch { await chrome.tabs.create({ url, active: true }); }
    window.close();
  })(); };
  const up = () => setFolder(cur?.parentId && findNode(root, cur.parentId) ? cur.parentId : null);
  const row = (b: Bookmark) => (
    <button key={b.id} type="button" className="pop-row pop-row--bm" title={`${b.title}\n${b.url}`} onClick={() => open(b.url)} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, b }); }}>
      <img src={faviconUrl(b.url, 32)} alt="" className="pop-fav" />
      <span className="pop-two"><span className="t">{b.title}</span><span className="pop-msg">{hostOf(b.url)}</span></span>
    </button>
  );
  return (
    <div className="stack" style={{ gap: 8 }}>
      {menu && <MenuPopup label="Abrir favorito" point={{ x: menu.x, y: menu.y }} onClose={() => setMenu(null)} groups={[{ items: [
        { label: 'Abrir em outra aba', onSelect: () => { void chrome.tabs.create({ url: menu.b.url, active: true }); window.close(); } },
        { label: 'Abrir em janela anônima', onSelect: () => { void openIncognito(menu.b.url).then(() => window.close()).catch((e: Error) => setErr(e.message)); } },
      ] }]} />}
      {err && <p className="pop-msg" role="alert">{err}</p>}
      <Input autoFocus aria-label="Buscar favoritos" className="pop-search" placeholder="Buscar favoritos…" value={q} onChange={(e) => setQ(e.target.value)} />
      {found.data ? (
        <div className="pop-list">{found.data.length ? found.data.map(row) : <p className="pop-msg">Nada encontrado.</p>}</div>
      ) : (<>
        <nav className="pop-crumbs" aria-label="Caminho">
          <button type="button" className="pop-crumb" aria-label="Início" onClick={() => setFolder(null)}><Icon name="home" size={15} /></button>
          {trail.map((n, i) => <span key={n.id} className="pop-crumb-wrap"><Icon name="chevronRight" size={13} />{i === trail.length - 1 ? <strong className="pop-crumb-cur">{n.name}</strong> : <button type="button" className="pop-crumb" onClick={() => setFolder(n.id)}>{n.name}</button>}</span>)}
        </nav>
        <div className="pop-list">
          {cur && <button type="button" className="pop-row" onClick={up}><Icon name="chevronLeft" size={15} /><span className="t">Voltar</span></button>}
          {subs.map((f) => <button key={f.id} type="button" className="pop-row" onClick={() => setFolder(f.id)}><Icon name="folder" size={16} /><span className="t">{f.name}</span><span className="pop-msg">{f.totalCount}</span><Icon name="chevronRight" size={14} /></button>)}
          {(inFolder.data ?? []).map(row)}
          {!subs.length && !(inFolder.data ?? []).length && !inFolder.loading && <p className="pop-msg">Pasta vazia.</p>}
        </div>
      </>)}
    </div>
  );
}

export function PopupApp() {
  const [page, setPage] = useState<PageData | null | undefined>(undefined);
  const sug = useAsync(async () => (page ? api.popup.suggest(page.url) : null), [page?.url]);
  const [view, setView] = useState<'browse' | 'add'>('add');
  useEffect(() => { document.documentElement.classList.add('popup-root'); void currentPage().then((p) => { setPage(p); if (!p) setView('browse'); }); }, []);
  const manage = () => { void chrome.tabs.create({ url: chrome.runtime.getURL('app.html#/manager') }); window.close(); };
  const reload = useReloadState();
  return (
    <div className="pop">
      {reload.needed && (
        <div className="pop-reload" role="alert" data-testid="popup-reload" data-reason={reload.reason}>
          <div className="pop-reload-text"><strong>{reload.title}</strong><span>{reload.text}</span></div>
          <Button size="sm" variant="primary" icon="alert" data-testid="popup-reload-btn" onClick={reloadExtension}>Recarregar extensão</Button>
        </div>
      )}
      <div className="pop-head">
        <Segmented label="Modo" value={view} onChange={setView} options={[{ value: 'browse', label: 'Navegar' }, { value: 'add', label: !page ? 'Adicionar' : sug.data === undefined && !sug.error ? '…' : sug.data?.exact ? 'Editar' : 'Adicionar' }]} />
        <Button size="sm" onClick={manage}>Gerenciar <Icon name="external" size={14} /></Button>
        <ThemeToggle />
      </div>
      {view === 'browse' ? <Browse /> : page === undefined ? <p className="pop-msg">Lendo a aba…</p> : page === null ? <p className="pop-msg">Esta aba não pode ser salva (só páginas http/https).</p> : <AddForm page={page} sug={sug} />}
    </div>
  );
}
