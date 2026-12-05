import { useEffect, useMemo, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { faviconUrl } from '@/ui-core/favicon';
import { Button, Field, Icon, Input, Segmented } from '@/components/ui';
import type { Bookmark, FolderNode } from '@/core/types';

interface PageData { url: string; title: string; description: string; selection: string; tabId?: number; windowId?: number }
type ThumbChoice = 'auto' | 'capture' | 'none';

const flat = (nodes: FolderNode[], depth = 0): Array<{ id: string; label: string }> =>
  nodes.flatMap((n) => [{ id: n.id, label: `${'  '.repeat(depth)}${n.name}` }, ...flat(n.children, depth + 1)]);

/** A aba atual. Em testes, `chrome.storage.session['fenix:test-tab']` simula a aba (o popup abre numa aba comum). */
async function currentPage(): Promise<PageData | null> {
  try {
    const t = (await chrome.storage.session.get('fenix:test-tab'))['fenix:test-tab'] as Partial<PageData> | undefined;
    if (t?.url) return { url: t.url, title: t.title ?? t.url, description: t.description ?? '', selection: t.selection ?? '' };
  } catch { /* sem hook de teste */ }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !/^https?:/i.test(tab.url)) return null;
    let description = '', selection = '';
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id as number }, func: () => ({ d: document.querySelector<HTMLMetaElement>('meta[name="description"],meta[property="og:description"]')?.content ?? '', s: String(window.getSelection() ?? '') }) });
      description = (r?.result as { d: string } | undefined)?.d ?? ''; selection = (r?.result as { s: string } | undefined)?.s ?? '';
    } catch { /* páginas protegidas não aceitam script */ }
    return { url: tab.url, title: tab.title ?? tab.url, description, selection, tabId: tab.id, windowId: tab.windowId };
  } catch { return null; }
}

function AddForm({ page }: { page: PageData }) {
  const { toast } = useApp();
  const tree = useAsync(() => api.folders.tree(), []);
  const tags = useAsync(() => api.tags.list(), []);
  const sug = useAsync(() => api.popup.suggest(page.url), [page.url]);
  const folders = useMemo(() => flat(tree.data ?? []), [tree.data]);
  const [title, setTitle] = useState(page.title);
  const [folderId, setFolderId] = useState('');
  const [desc, setDesc] = useState(page.description);
  const [notes, setNotes] = useState(page.selection);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [thumb, setThumb] = useState<ThumbChoice>('auto');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => { if (!folderId && folders.length) { let last = ''; try { last = localStorage.getItem('fenix-popup-folder') ?? ''; } catch { /* ok */ } setFolderId(folders.some((f) => f.id === last) ? last : folders[0].id); } }, [folders, folderId]);
  const chosen = picked ?? (sug.data?.tags.map((t) => t.id) ?? []);
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  const thumbnail = async () => {
    try {
      if (thumb === 'auto') await api.thumbs.start({ urls: [page.url], mode: 'auto', redo: 'missing' });
      else if (thumb === 'capture' && page.windowId !== undefined) await api.thumbs.setManual(page.url, { kind: 'data', dataUrl: await chrome.tabs.captureVisibleTab(page.windowId, { format: 'jpeg', quality: 80 }) });
    } catch { toast('Favorito salvo, mas a miniatura não pôde ser gerada agora.', 'info'); }
  };
  const create = async () => {
    setBusy(true);
    try {
      try { localStorage.setItem('fenix-popup-folder', folderId); } catch { /* ok */ }
      const b = await api.bookmarks.create({ title: title.trim() || page.url, url: page.url, folderId, tags: chosen, description: desc.trim() || undefined, notes: notes.trim() || undefined });
      await thumbnail(); setDone(`Salvo em “${folders.find((f) => f.id === b.folderId)?.label.trim() ?? 'pasta'}”.`);
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  const merge = async (target: Bookmark) => {
    setBusy(true);
    try { await api.popup.merge(target.id, { url: page.url, title: title.trim() || page.url, description: desc, notes, tags: chosen }); await thumbnail(); setDone(`Favorito “${target.title}” mesclado com esta página.`); }
    catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  if (done) return <div className="pop-sug" role="status"><strong>{done}</strong></div>;
  const similar = sug.data?.similar ?? [];
  return (
    <div className="stack" style={{ gap: 8 }}>
      <Field label="Título">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <div className="pop-url" title={page.url}>{page.url}</div>
      <Field label="Pasta">{(id) => <select id={id} className="input" value={folderId} onChange={(e) => setFolderId(e.target.value)}>{folders.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>}</Field>
      {(sug.data?.tags.length || tags.data?.length) ? (
        <Field label="Tags">{() => <div className="pop-tags">{[...(sug.data?.tags ?? []), ...(tags.data ?? []).filter((t) => !t.system && !(sug.data?.tags ?? []).some((s) => s.id === t.id))].slice(0, 14).map((t) => <button key={t.id} type="button" className="pop-chip" aria-pressed={chosen.includes(t.id)} onClick={() => toggle(t.id)}>{t.name}</button>)}</div>}</Field>
      ) : null}
      <Field label="Descrição">{(id) => <textarea id={id} className="input textarea" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />}</Field>
      <Field label="Anotações">{(id) => <textarea id={id} className="input textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      <Field label="Miniatura">{() => <Segmented label="Miniatura" value={thumb} onChange={setThumb} options={[{ value: 'auto', label: 'Baixar' }, { value: 'capture', label: 'Capturar aba' }, { value: 'none', label: 'Nenhuma' }]} />}</Field>
      <Button variant="primary" icon="plus" disabled={busy || !folderId} onClick={() => void create()}>Salvar como novo</Button>
      {similar.length > 0 && (
        <div className="pop-sug" aria-label="Favoritos do mesmo site">
          <strong className="small">{sug.data?.exact ? 'Esta página já está salva.' : 'Já há favoritos deste site.'} Nada é substituído sozinho.</strong>
          {similar.map(({ bookmark: b, percent, path }) => (
            <div key={b.id} className="pop-sug-item">
              <div><div>{b.title}</div><div className="pop-url">{b.url}</div><div className="pop-msg">{percent}% parecido · {path}</div></div>
              <Button size="sm" disabled={busy} onClick={() => void merge(b)}>Mesclar neste</Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Browse() {
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const tree = useAsync(() => api.folders.tree(), []);
  const found = useAsync(() => (q.trim() ? api.bookmarks.find({ query: q.trim(), limit: 30 }) : Promise.resolve(null)), [q]);
  const inFolder = useAsync(() => (folder ? api.bookmarks.inFolder(folder) : Promise.resolve([])), [folder]);
  const node = (nodes: FolderNode[], id: string | null): FolderNode | null => { for (const n of nodes) { if (n.id === id) return n; const f = node(n.children, id); if (f) return f; } return null; };
  const cur = folder ? node(tree.data ?? [], folder) : null;
  const subs = folder ? (cur?.children ?? []) : (tree.data ?? []);
  const open = (url: string) => { void chrome.tabs.create({ url, active: true }); };
  const row = (b: Bookmark) => <button key={b.id} type="button" className="pop-row" title={`${b.title}\n${b.url}`} onClick={() => open(b.url)}><img src={faviconUrl(b.url, 16)} alt="" /><span className="t">{b.title}</span></button>;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <Input aria-label="Busca rápida" placeholder="Buscar favoritos…" value={q} onChange={(e) => setQ(e.target.value)} />
      {found.data ? (
        <div className="pop-list">{found.data.length ? found.data.map(row) : <p className="pop-msg">Nada encontrado.</p>}</div>
      ) : (
        <div className="pop-list">
          {folder && <button type="button" className="pop-row" onClick={() => setFolder(cur?.parentId && node(tree.data ?? [], cur.parentId) ? cur.parentId : null)}><Icon name="chevronRight" size={14} /><span className="t">‹ Voltar{cur ? ` (${cur.name})` : ''}</span></button>}
          {subs.map((f) => <button key={f.id} type="button" className="pop-row" onClick={() => setFolder(f.id)}><Icon name="folder" size={16} /><span className="t">{f.name}</span><span className="pop-msg">{f.totalCount}</span></button>)}
          {(inFolder.data ?? []).map(row)}
        </div>
      )}
    </div>
  );
}

export function PopupApp() {
  const [page, setPage] = useState<PageData | null | undefined>(undefined);
  const [view, setView] = useState<'add' | 'browse'>('add');
  useEffect(() => { document.documentElement.classList.add('popup-root'); void currentPage().then((p) => { setPage(p); if (!p) setView('browse'); }); }, []);
  const manage = () => { void chrome.tabs.create({ url: chrome.runtime.getURL('app.html#/manager') }); window.close(); };
  return (
    <div className="pop">
      <div className="pop-head">
        <span className="brand"><Icon name="bookmark" size={16} />Fenix</span>
        <Button size="sm" icon="folder" onClick={manage}>Gerenciar</Button>
      </div>
      <Segmented label="Modo" value={view} onChange={setView} options={[{ value: 'add', label: 'Salvar aba' }, { value: 'browse', label: 'Favoritos' }]} />
      {view === 'browse' ? <Browse /> : page === undefined ? <p className="pop-msg">Lendo a aba…</p> : page === null ? <p className="pop-msg">Esta aba não pode ser salva (só páginas http/https).</p> : <AddForm page={page} />}
    </div>
  );
}
