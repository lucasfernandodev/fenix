import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { useRoute } from '@/ui-core/router';
import { openUrl, requestPermission, searchEngineUrl } from '@/ui-core/browser';
import { faviconUrl } from '@/ui-core/favicon';
import { Button, EmptyState, Icon, Modal, Spinner } from '@/components/ui';
import { FILTERS, parseQuery, type ParsedQuery } from '@/modules/search/query';
import { plural } from '@/core/i18n';
import { Pane } from '@/pages/manager/Pane';
import type { PaneState } from '@/pages/manager/location';

const MIN_CHARS = 3;
interface HistoryRes { enabled: boolean; granted: boolean; items: Array<{ url: string; title: string; lastVisitTime: number; visitCount: number }> }

function SyntaxHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal wide title="Sintaxe da busca" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Entendi</Button>}>
      <div className="stack">
        <p>Vários termos exigem todos (E). Maiúsculas e acentos não importam. Use aspas para frases: <code>"react hooks"</code>.</p>
        <table className="help-table"><tbody>
          {FILTERS.map((f) => <tr key={f.name}><td><code>{f.aliases.join(' · ')}:</code></td><td>{f.help}<br /><code>{f.example}</code></td></tr>)}
          <tr><td><code>:h termos</code></td><td>Busca no histórico do Chrome (pede permissão uma vez). Setas ↑ ↓ e Enter; Ctrl/Shift+Enter abre em segundo plano.</td></tr>
          <tr><td><code>:g termos</code></td><td>Pesquisa no Google em nova aba.</td></tr>
          <tr><td><code>:d termos</code></td><td>Pesquisa no DuckDuckGo em nova aba.</td></tr>
        </tbody></table>
        <p className="muted small">Exemplo: <code>tag:programacao pasta:documentacao dominio:github.com</code>. Atalhos: <kbd>/</kbd> ou <kbd>Ctrl</kbd>+<kbd>K</kbd> abrem a busca de qualquer página.</p>
      </div>
    </Modal>
  );
}

/** Busca automática só com 3+ caracteres (Enter busca sempre); filtros sozinhos já bastam. */
function readyToSearch(q: ParsedQuery): boolean {
  if (q.prefix) return q.rest.length >= MIN_CHARS;
  const filters = q.filters.tag.length + q.filters.folder.length + q.filters.domain.length + (q.filters.recentDays === null ? 0 : 1);
  return filters > 0 || q.terms.join('').length >= MIN_CHARS;
}

/** Campo de busca + resultados. `hero`: versão da Homepage (campo central, sem título); `onActive` avisa quando há texto (a Homepage esconde o resto). */
export function SearchView({ hero = false, onActive, renderResults }: { hero?: boolean; onActive?: (active: boolean) => void; renderResults?: (items: import('@/core/types').Bookmark[]) => React.ReactNode }) {
  const route = useRoute();
  const { settings, rev, attempt, toast } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(route.query.get('q') ?? '');
  const [committed, setCommitted] = useState(text);
  const [help, setHelp] = useState(false);
  const [hist, setHist] = useState<HistoryRes | null>(null);
  const [histBusy, setHistBusy] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const tree = useAsync(() => api.folders.tree(), [rev.folder]);
  const tags = useAsync(() => api.tags.list(), [rev.tag]);
  const recent = useAsync(() => api.search.recent(), [committed]);

  useEffect(() => { onActive?.(text.trim().length > 0); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const parsed = useMemo(() => parseQuery(text), [text]);
  const cparsed = useMemo(() => parseQuery(committed), [committed]);

  useEffect(() => {
    inputRef.current?.focus();
    const on = () => { inputRef.current?.focus(); inputRef.current?.select(); };
    window.addEventListener('fenix:focus-search', on);
    return () => window.removeEventListener('fenix:focus-search', on);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setCommitted(readyToSearch(parsed) ? text : ''), 250);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  const runHistory = useCallback(async (q: string) => {
    setHistBusy(true);
    try { setHist(await api.history.search(q)); setCursor(-1); } catch { setHist(null); } finally { setHistBusy(false); }
  }, []);
  useEffect(() => { if (cparsed.prefix === 'h' && cparsed.rest) void runHistory(cparsed.rest); else setHist(null); }, [committed]); // eslint-disable-line react-hooks/exhaustive-deps

  const local = useAsync(() => (committed && !cparsed.prefix ? api.search.run(committed) : Promise.resolve(null)), [committed, rev.bookmark, rev.tag, rev.folder]);
  useEffect(() => { if (committed && !cparsed.prefix && local.data && local.data.total > 0 && local.data.query.rest === committed.trim()) void api.search.addRecent(committed).then(() => recent.reload()).catch(() => undefined); }, [local.data?.total, committed]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitNow = (background: boolean) => {
    const q = parseQuery(text);
    if (q.prefix === 'g' || q.prefix === 'd') { if (q.rest) openUrl(searchEngineUrl(q.prefix, q.rest), background); return; }
    if (q.prefix === 'h' && hist?.items.length && cursor >= 0) { openUrl(hist.items[cursor].url, background); return; }
    setCommitted(text);
  };
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === 'Enter') { ev.preventDefault(); commitNow(ev.ctrlKey || ev.shiftKey || ev.metaKey); }
    else if (ev.key === 'Escape') { setText(''); setCommitted(''); }
    else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && hist?.items.length) { ev.preventDefault(); setCursor((c) => Math.max(-1, Math.min(hist.items.length - 1, c + (ev.key === 'ArrowDown' ? 1 : -1)))); }
  };
  const grant = async () => { const ok = await requestPermission('history'); if (ok) { toast('Acesso ao histórico liberado.', 'success'); void runHistory(cparsed.rest); } else toast('Permissão negada. O histórico não será consultado.', 'info'); };

  const paneState: PaneState = { tabs: [{ kind: 'search', ref: committed }], active: 0 };
  const showRecent = !text.trim() && settings?.search.saveRecent && (recent.data?.length ?? 0) > 0;
  const external = parsed.prefix === 'g' ? 'Google' : parsed.prefix === 'd' ? 'DuckDuckGo' : null;

  return (
    <div className={`search-view ${hero ? 'search-view--hero' : ''}`}>
      <div className="searchbar">
        <Icon name="search" size={18} />
        <input ref={inputRef} className="searchbar-input" type="text" role="searchbox" aria-label="Buscar favoritos" autoComplete="off" spellCheck={false} placeholder="Buscar favoritos…  ( :h histórico · :g Google · :d DuckDuckGo )" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        {text && <button type="button" className="icon-btn" aria-label="Limpar campo" onClick={() => { setText(''); setCommitted(''); inputRef.current?.focus(); }}><Icon name="x" size={16} /></button>}
        <button type="button" className="icon-btn" aria-label="Ajuda da sintaxe de busca" title="Sintaxe da busca" onClick={() => setHelp(true)}><Icon name="help" size={18} /></button>
      </div>
      <div className="search-hint small muted" role="status">
        {external ? `Enter pesquisa no ${external} em uma nova aba.`
          : parsed.prefix === 'h' ? (settings?.search.history ? 'Histórico do Chrome: ↑ ↓ para escolher, Enter abre, Ctrl/Shift+Enter abre em segundo plano.' : 'O histórico está desligado em Configurações › Busca.')
          : text.trim() && !readyToSearch(parsed) ? `Digite ao menos ${MIN_CHARS} caracteres ou pressione Enter.`
          : local.data?.query.warnings.length ? local.data.query.warnings.join(' ')
          : 'Filtros: tag: pasta: dominio: recente:  ·  clique em ? para ver a sintaxe.'}
      </div>

      {showRecent && (
        <div className="card" style={{ padding: 0 }}>
          <div className="toolbar"><strong className="grow">Pesquisas recentes</strong><Button size="sm" variant="ghost" onClick={() => void attempt(async () => { await api.search.clearRecent(); recent.reload(); })}>Limpar</Button></div>
          {recent.data!.map((r) => (
            <div key={r} className="list-row">
              <Icon name="clock" size={14} />
              <button type="button" className="recent-link grow truncate" onClick={() => { setText(r); setCommitted(r); }}>{r}</button>
              <Button size="sm" variant="ghost" icon="x" aria-label={`Remover “${r}” das recentes`} onClick={() => void attempt(async () => { await api.search.removeRecent(r); recent.reload(); })} />
            </div>
          ))}
        </div>
      )}

      {cparsed.prefix === 'h' && (
        <div className="card" style={{ padding: 0 }}>
          {histBusy && !hist ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
            : hist && !hist.enabled ? <EmptyState icon="clock" title="Busca no histórico desligada">Ative em Configurações › Busca.</EmptyState>
            : hist && !hist.granted ? <EmptyState icon="shield" title="Permissão do histórico" action={<Button variant="primary" onClick={() => void grant()}>Permitir acesso ao histórico</Button>}>O Fenix lê o histórico do Chrome só na hora da busca e não guarda nada. A permissão pode ser revogada em chrome://extensions.</EmptyState>
            : hist && !hist.items.length ? <EmptyState icon="clock" title="Nada encontrado no histórico" />
            : hist ? <ul className="hist" role="listbox" aria-label="Resultados do histórico">{hist.items.map((h, i) => (
              <li key={h.url} role="option" aria-selected={cursor === i} data-cursor={cursor === i || undefined}>
                <button type="button" className="hist-item" onClick={(e) => openUrl(h.url, e.ctrlKey || e.shiftKey || e.metaKey)}>
                  <img className="fav" src={faviconUrl(h.url)} alt="" width={16} height={16} />
                  <span className="grow"><span className="bm-title truncate">{h.title || h.url}</span><span className="bm-url truncate">{h.url}</span></span>
                  <span className="muted small nowrap">{h.visitCount > 1 ? `${plural(h.visitCount, 'visita', 'visitas')} · ` : ''}{new Date(h.lastVisitTime).toLocaleDateString('pt-BR')}</span>
                </button>
              </li>))}</ul>
            : null}
        </div>
      )}

      {committed && !cparsed.prefix && (renderResults ? (
        <div className="results">
          <div className="results-head"><h2 className="results-title">Resultados</h2><span className="grow" />
            <span className="small muted" role="status">{local.data ? `${plural(local.data.total, 'favorito', 'favoritos')}${local.data.truncated ? ` (mostrando ${local.data.items.length}; refine a busca ou aumente o limite em Configurações › Busca)` : ''}` : ' '}</span>
            <Button size="sm" variant="ghost" onClick={() => { setText(''); setCommitted(''); inputRef.current?.focus(); }}>Limpar busca</Button></div>
          {local.data && !local.data.items.length ? <EmptyState icon="search" title="Nada encontrado">Tente outros termos ou veja a sintaxe em “?”.</EmptyState> : local.data ? renderResults(local.data.items) : null}
        </div>
      ) : (
        <>
          <p className="small muted" role="status">{local.data ? `${plural(local.data.total, 'resultado', 'resultados')}${local.data.truncated ? ` (mostrando ${local.data.items.length}; refine a busca ou aumente o limite em Configurações › Busca)` : ''}` : ' '}</p>
          <div className="card pane-card pane-card--search">
            <Pane id="search" bare state={paneState} onState={() => undefined} tree={tree.data ?? []} tags={tags.data ?? []} view="list" dual={false} active onActivate={() => undefined} />
          </div>
        </>
      ))}
      {help && <SyntaxHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

