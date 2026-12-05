import { Button, Icon, Modal, Spinner } from '@/components/ui';
import { useOpenThumbs } from '@/components/ThumbsModal';
import { api } from '@/ui-core/client';
import { useAsync } from '@/ui-core/hooks';
import { openUrl } from '@/ui-core/browser';
import { faviconUrl } from '@/ui-core/favicon';
import type { Bookmark, Tag } from '@/core/types';

const fmt = (ts: number) => (ts ? new Date(ts).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** Painel de detalhes: todos os campos do favorito + relacionados (critérios em Configurações › Busca). */
export function DetailsModal({ bookmark: b, folderPath, tags, onEdit, onClose }: { bookmark: Bookmark; folderPath: string[]; tags: Tag[]; onEdit: () => void; onClose: () => void }) {
  const openThumbs = useOpenThumbs();
  const related = useAsync(() => api.bookmarks.related(b.id), [b.id]);
  const mine = b.tags.map((id) => tags.find((t) => t.id === id)).filter((t): t is Tag => !!t);
  const rows: Array<[string, React.ReactNode]> = [
    ['Endereço', <a key="u" href={b.url} target="_blank" rel="noopener noreferrer" className="link break">{b.url}</a>],
    ['Domínio', b.domain],
    ['Pasta', folderPath.length ? folderPath.join(' › ') : '—'],
    ['Tags', mine.length ? <span className="tagline" key="t" style={{ marginTop: 0 }}>{mine.map((t) => <span key={t.id} className="tagchip tagchip--static" style={{ ['--tag' as string]: t.color }}>{t.name}</span>)}</span> : '—'],
    ['Descrição', b.description || '—'],
    ['Anotações', b.notes ? <span key="n" className="pre">{b.notes}</span> : '—'],
    ['Adicionado', fmt(b.createdAt)], ['Atualizado', fmt(b.updatedAt)],
    ['Verificação automática', b.excluded ? 'Ignorado (“não verificar automaticamente”)' : 'Normal'],
  ];
  return (
    <Modal wide title={b.title || b.url} onClose={onClose} footer={<><Button onClick={onClose}>Fechar</Button><Button icon="edit" onClick={() => { onClose(); onEdit(); }}>Editar</Button><Button onClick={() => { onClose(); openThumbs({ urls: [b.url] }); }}>Atualizar miniatura</Button><Button variant="primary" icon="external" onClick={() => openUrl(b.url)}>Abrir</Button></>}>
      <div className="stack">
        <dl className="details">{rows.map(([k, v]) => <div key={k} className="details-row"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div>
          <h3 className="h3">Relacionados</h3>
          {related.loading && !related.data ? <Spinner /> : !related.data?.length ? <p className="muted small">Nenhum favorito relacionado (mesmo domínio ou tags em comum, conforme Configurações › Busca).</p>
            : <ul className="related">{related.data.map((r) => (
              <li key={r.id}><button type="button" className="related-item" onClick={() => openUrl(r.url)}><img className="fav" src={faviconUrl(r.url)} alt="" width={16} height={16} /><span className="grow truncate">{r.title || r.url}</span><span className="muted small truncate">{r.domain}</span><Icon name="external" size={12} /></button></li>
            ))}</ul>}
        </div>
      </div>
    </Modal>
  );
}
