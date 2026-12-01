import { useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { Button, EmptyState, Field, Input, Modal, Spinner } from '@/components/ui';
import { ConfirmModal } from '@/components/dialogs/ConfirmModal';
import { TAG_COLORS } from '@/core/constants';
import { plural } from '@/core/i18n';
import type { Tag } from '@/core/types';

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

export function TagsPage() {
  const { rev, attempt, toast } = useApp();
  const tags = useAsync(() => api.tags.list(), [rev.tag, rev.bookmark]);
  const [dialog, setDialog] = useState<{ t: 'edit'; tag?: TagRow } | { t: 'del'; tag: TagRow } | null>(null);
  return (
    <section>
      <div className="page-head"><h1>Tags</h1></div>
      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar"><span className="grow muted small">{tags.data ? plural(tags.data.length, 'tag', 'tags') : ''}</span><Button size="sm" variant="primary" icon="plus" onClick={() => setDialog({ t: 'edit' })}>Nova tag</Button></div>
        {tags.loading && !tags.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
          : !tags.data?.length ? <EmptyState icon="tag" title="Nenhuma tag">Crie tags para organizar favoritos além das pastas.</EmptyState>
          : tags.data.map((t) => (
            <div key={t.id} className="list-row">
              <span className="swatch" style={{ ['--tag' as string]: t.color }} />
              <div className="grow"><div>{t.name}{t.system && <span className="badge" style={{ marginLeft: 8 }}>do sistema</span>}</div></div>
              <span className="badge">{plural(t.count, 'favorito', 'favoritos')}</span>
              {!t.system && <>
                <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${t.name}`} onClick={() => setDialog({ t: 'edit', tag: t })} />
                <Button size="sm" variant="ghost" icon="trash" aria-label={`Excluir ${t.name}`} onClick={() => setDialog({ t: 'del', tag: t })} />
              </>}
            </div>
          ))}
      </div>
      {dialog?.t === 'edit' && <TagDialog initial={dialog.tag} onClose={() => setDialog(null)} onSave={async (name, color) => !!(await attempt(() => dialog.tag ? api.tags.update(dialog.tag.id, { name, color }) : api.tags.create(name, color)))} />}
      {dialog?.t === 'del' && <ConfirmModal danger title="Excluir tag" confirmLabel="Excluir tag" onClose={() => setDialog(null)}
        text={`A tag “${dialog.tag.name}” será removida de ${plural(dialog.tag.count, 'favorito', 'favoritos')}. Os favoritos continuam existindo.`}
        onConfirm={() => void attempt(async () => { await api.tags.delete(dialog.tag.id); toast('Tag excluída.', 'success'); })} />}
    </section>
  );
}
