import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { Button, EmptyState, Icon, Spinner } from '@/components/ui';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { plural } from '@/core/i18n';

const fmt = (ts: number) => new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function TrashPage() {
  const { rev, settings, attempt, toast } = useApp();
  const list = useAsync(() => api.trash.list(), [rev.trash]);
  const [confirm, setConfirm] = useState<'empty' | null>(null);
  const days = settings?.trash.autoPurge ? settings.trash.retentionDays : null;
  return (
    <section>
      <div className="page-head"><h1>Lixeira</h1><p className="muted small">{!settings?.trash.enabled ? 'A lixeira está desligada: exclusões são definitivas (Configurações › Lixeira).' : days ? `Itens são apagados de vez após ${plural(days, 'dia', 'dias')}.` : 'Itens ficam aqui até você apagá-los.'}</p></div>
      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar"><span className="grow muted small">{list.data ? plural(list.data.length, 'item', 'itens') : ''}</span><Button size="sm" variant="danger" icon="trash" disabled={!list.data?.length} onClick={() => setConfirm('empty')}>Esvaziar</Button></div>
        {list.loading && !list.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !list.data?.length ? <EmptyState icon="trash" title="Lixeira vazia" />
          : list.data.map((e) => (
            <div key={e.id} className="list-row">
              <Icon name={e.kind === 'folder' ? 'folder' : 'bookmark'} size={16} />
              <div className="grow">
                <div className="truncate">{e.label}</div>
                <div className="bm-url truncate">{fmt(e.deletedAt)} · {e.source === 'chrome' ? 'excluído no Chrome' : 'excluído no Fenix'}{e.origin.path.length ? ` · de ${e.origin.path.join(' › ')}` : ''}</div>
              </div>
              <Button size="sm" icon="undo" onClick={() => void attempt(async () => { const r = await api.trash.restore(e.id); toast(`Restaurado (${plural(r.bookmarks, 'favorito', 'favoritos')}).`, 'success'); })}>Restaurar</Button>
              <Button size="sm" variant="ghost" icon="trash" aria-label={`Apagar ${e.label} de vez`} title="Apagar de vez" onClick={() => void attempt(async () => { await api.trash.purge([e.id]); })} />
            </div>
          ))}
      </div>
      {confirm === 'empty' && <ConfirmModal danger title="Esvaziar lixeira" confirmLabel="Esvaziar" onClose={() => setConfirm(null)} text="Todos os itens da lixeira serão apagados de vez. Isso não pode ser desfeito." onConfirm={() => void attempt(async () => { const n = await api.trash.empty(); toast(`${plural(n, 'item apagado', 'itens apagados')}.`, 'success'); })} />}
    </section>
  );
}
