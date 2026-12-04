import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { Button, EmptyState, Spinner } from '@/components/ui';
import { plural } from '@/core/i18n';
import { BmLine } from './shared';

const KIND: Record<string, string> = { image: 'Imagem', video: 'Vídeo', audio: 'Áudio', script: 'Script', style: 'CSS', font: 'Fonte', pdf: 'PDF', archive: 'Compactado', document: 'Documento', data: 'Dados' };

export function Classifier() {
  const { rev, toast, attempt } = useApp();
  const data = useAsync(() => api.checks.assetCandidates(), [rev.bookmark, rev.tag, rev.meta]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const cands = data.data?.candidates ?? []; const marked = data.data?.marked ?? [];
  const picked = cands.filter((c) => sel.has(c.bookmark.id)).map((c) => c.bookmark.id);
  const run = async (what: 'mark' | 'not' | 'excl' | 'unmark', ids: string[]) => {
    const r = await attempt(() => (what === 'mark' ? api.checks.markAssets(ids) : what === 'not' ? api.checks.notAssets(ids) : api.checks.setExcludedMany(ids, what === 'excl')));
    if (r) { setSel(new Set()); toast(`${plural(r.changed, 'favorito atualizado', 'favoritos atualizados')}.`, 'success'); }
  };
  return (
    <div className="stack">
      <div className="card stack">
        <p>Procura arquivos que não são páginas (imagens, PDFs, vídeos, scripts…) pela extensão do endereço e pelo Content-Type visto na verificação de links. O marcador <span className="badge">assets</span> é uma tag de sistema, só alterada aqui. Com a opção “Não verificar assets” ligada (Configurações), favoritos marcados não geram requisições.</p>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className={`toolbar toolbar--wrap ${picked.length ? 'toolbar--sel' : ''}`}>
          <span className="grow small">{picked.length ? plural(picked.length, 'selecionado', 'selecionados') : `${plural(cands.length, 'sugestão', 'sugestões')} · ${plural(marked.length, 'já marcado', 'já marcados')}`}</span>
          <Button size="sm" onClick={() => setSel(sel.size === cands.length ? new Set() : new Set(cands.map((c) => c.bookmark.id)))} disabled={!cands.length}>{sel.size === cands.length && cands.length ? 'Limpar' : 'Selecionar todos'}</Button>
          <Button size="sm" variant="primary" disabled={!picked.length} onClick={() => void run('mark', picked)}>Adicionar marcador assets</Button>
          <Button size="sm" disabled={!picked.length} onClick={() => void run('not', picked)}>Não é asset</Button>
          <Button size="sm" disabled={!picked.length} onClick={() => void run('excl', picked)}>Não verificar automaticamente</Button>
        </div>
        {data.loading && !data.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !cands.length ? <EmptyState icon="check" title="Nenhuma sugestão">Nenhum favorito parece ser um arquivo ainda sem marcador.</EmptyState>
          : cands.map((c) => (
            <div key={c.bookmark.id} className="list-row">
              <input type="checkbox" aria-label={`Selecionar ${c.bookmark.title}`} checked={sel.has(c.bookmark.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(c.bookmark.id)) n.delete(c.bookmark.id); else n.add(c.bookmark.id); return n; })} />
              <div className="grow" style={{ minWidth: 0 }}><BmLine b={c.bookmark} /></div>
              <span className="badge" title={c.source === 'url' ? 'Detectado pela extensão do endereço' : 'Detectado pelo Content-Type'}>{KIND[c.kind] ?? c.kind}</span>
            </div>
          ))}
      </div>
      {marked.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          <div className="toolbar"><span className="grow small">Já marcados como asset ({marked.length})</span></div>
          {marked.slice(0, 200).map((b) => (
            <div key={b.id} className="list-row"><div className="grow" style={{ minWidth: 0 }}><BmLine b={b} /></div><Button size="sm" onClick={() => void run('not', [b.id])}>Não é asset</Button></div>
          ))}
        </div>
      )}
    </div>
  );
}
