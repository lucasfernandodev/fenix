import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { Button, EmptyState, Field, Input, Modal, Spinner } from '@/components/ui';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { TAG_COLORS } from '@/core/constants';
import { plural } from '@/core/i18n';
import type { Bookmark, Tag } from '@/core/types';
import { openUrl } from '@/ui-core/browser';

type TagRow = Tag & { count: number };

function TagDialog({ initial, onSave, onClose }: { initial?: TagRow; onSave: (name: string, color: string) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(initial?.color ?? TAG_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); const ok = await onSave(name, color); setBusy(false); if (ok) onClose(); };
  return (
    <Modal title={initial ? 'Editar tag' : 'Nova tag'} onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={busy || !name.trim()} onClick={() => void submit()}>Salvar</Button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Nome">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <div className="field"><span className="field-label">Cor</span>
          <div className="palette" role="radiogroup" aria-label="Cor da tag">
            {TAG_COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} style={{ ['--tag' as string]: c }} onClick={() => setColor(c)} />)}
          </div>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Tags do sistema: somente leitura (sem renomear/excluir). Dá para ver quem usa cada uma e tirar a tag de um favorito por vez. */
function SystemTags() {
  const { rev, attempt, toast } = useApp();
  const tags = useAsync(() => api.tags.list(), [rev.tag, rev.bookmark]);
  const [open, setOpen] = useState<string | null>(null);
  const users = useAsync(() => (open ? api.tags.bookmarksOf(open) : Promise.resolve([] as Bookmark[])), [open, rev.bookmark, rev.tag]);
  const sys = (tags.data ?? []).filter((t) => t.system);
  if (tags.loading && !tags.data) return <div className="center" style={{ padding: 24 }}><Spinner /></div>;
  return (
    <div className="stack">
      <div className="card"><p>Tags do sistema sempre existem, mesmo sem nenhum favorito usando. Não podem ser excluídas nem renomeadas; aplicar a um favorito é opcional e pode ser desfeito favorito a favorito (aqui, na edição do favorito ou em Tags no Gerenciar).</p></div>
      <div className="card" style={{ padding: 0 }} data-testid="system-tags">
        {sys.map((t) => (
          <div key={t.id}>
            <div className="list-row" data-testid={`system-tag-${t.name}`}>
              <span className="swatch" style={{ ['--tag' as string]: t.color }} />
              <div className="grow"><div>{t.name}<span className="badge" style={{ marginLeft: 8 }}>somente leitura</span></div>{t.description && <div className="muted small">{t.description}</div>}</div>
              <span className="badge">{plural(t.count, 'favorito', 'favoritos')}</span>
              <Button size="sm" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? 'Ocultar arquivos' : 'Ver arquivos'}</Button>
            </div>
            {open === t.id && (
              <div role="region" aria-label={`Favoritos com a tag ${t.name}`}>
                {users.loading && !users.data ? <div className="center" style={{ padding: 16 }}><Spinner /></div>
                  : !users.data?.length ? <p className="muted small" style={{ padding: '8px 16px' }}>Nenhum favorito usa esta tag no momento. Ela continua disponível.</p>
                  : users.data.map((b) => (
                    <div key={b.id} className="list-row" style={{ paddingLeft: 40 }}>
                      <div className="grow" style={{ minWidth: 0 }}><div className="truncate" title={b.title}>{b.title}</div><div className="muted small truncate" title={b.url}>{b.url}</div></div>
                      <Button size="sm" variant="ghost" icon="external" aria-label={`Abrir ${b.title}`} onClick={() => openUrl(b.url)} />
                      <Button size="sm" onClick={() => void attempt(async () => { await api.tags.apply([b.id], [], [t.id]); toast('Tag removida do favorito.', 'success'); })}>Remover tag</Button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TagsPage() {
  const { rev, attempt, toast } = useApp();
  const tags = useAsync(() => api.tags.list(), [rev.tag, rev.bookmark]);
  const [dialog, setDialog] = useState<{ t: 'edit'; tag?: TagRow } | { t: 'del'; tag: TagRow } | null>(null);
  const [tab, setTab] = useState<'mine' | 'system'>('mine');
  const mine = (tags.data ?? []).filter((t) => !t.system);
  return (
    <section>
      <div className="page-head"><h1>Tags</h1></div>
      <div className="tabs" role="tablist" aria-label="Tipos de tag">
        <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>Minhas tags</button>
        <button type="button" role="tab" aria-selected={tab === 'system'} onClick={() => setTab('system')}>Tags do sistema</button>
      </div>
      {tab === 'system' ? <SystemTags /> : (<>
      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar"><span className="grow muted small">{tags.data ? plural(mine.length, 'tag', 'tags') : ''}</span><Button size="sm" variant="primary" icon="plus" onClick={() => setDialog({ t: 'edit' })}>Nova tag</Button></div>
        {tags.loading && !tags.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !mine.length ? <EmptyState icon="tag" title="Nenhuma tag">Crie tags para organizar favoritos além das pastas.</EmptyState>
          : mine.map((t) => (
            <div key={t.id} className="list-row">
              <span className="swatch" style={{ ['--tag' as string]: t.color }} />
              <div className="grow"><div>{t.name}</div></div>
              <span className="badge">{plural(t.count, 'favorito', 'favoritos')}</span>
              <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${t.name}`} onClick={() => setDialog({ t: 'edit', tag: t })} />
              <Button size="sm" variant="ghost" icon="trash" aria-label={`Excluir ${t.name}`} onClick={() => setDialog({ t: 'del', tag: t })} />
            </div>
          ))}
      </div>
      </>)}
      {dialog?.t === 'edit' && <TagDialog initial={dialog.tag} onClose={() => setDialog(null)} onSave={async (name, color) => !!(await attempt(() => dialog.tag ? api.tags.update(dialog.tag.id, { name, color }) : api.tags.create(name, color)))} />}
      {dialog?.t === 'del' && <ConfirmModal danger title="Excluir tag" confirmLabel="Excluir tag" onClose={() => setDialog(null)}
        text={`A tag “${dialog.tag.name}” será removida de ${plural(dialog.tag.count, 'favorito', 'favoritos')}. Os favoritos continuam existindo.`}
        onConfirm={() => void attempt(async () => { await api.tags.delete(dialog.tag.id); toast('Tag excluída.', 'success'); })} />}
    </section>
  );
}
