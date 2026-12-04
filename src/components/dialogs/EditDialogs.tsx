import { useState } from 'react';
import { Button, Field, Input, Modal, Segmented, SwitchRow } from '@/components/ui';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { requestHostAccess } from '@/ui-core/browser';
import { useThumbs } from '@/ui-core/thumbs';
import { TagChips } from './TagChips';
import type { Bookmark, Folder, Tag } from '@/core/types';

export interface BookmarkForm { title: string; url: string; description: string; notes: string; tags: string[]; excluded: boolean }

export function BookmarkDialog({ initial, tags, onSave, onClose }: { initial?: Bookmark; tags: Tag[]; onSave: (f: BookmarkForm) => Promise<boolean>; onClose: () => void }) {
  const [f, setF] = useState<BookmarkForm>({ title: initial?.title ?? '', url: initial?.url ?? '', description: initial?.description ?? '', notes: initial?.notes ?? '', tags: initial?.tags ?? [], excluded: initial?.excluded ?? false });
  const [busy, setBusy] = useState(false);
  const { toast } = useApp();
  type TChoice = 'keep' | 'auto' | 'capture' | 'link' | 'none';
  const [tc, setTc] = useState<TChoice>('keep'); const [tLink, setTLink] = useState('');
  const current = useThumbs(initial ? [initial.url] : [])[initial?.url ?? ''];
  const submit = async () => {
    // permissão de acesso aos sites: pedida direto no clique, antes de qualquer await
    const needsNet = tc === 'auto' || tc === 'capture' || tc === 'link';
    const granted = needsNet ? await requestHostAccess() : true;
    setBusy(true); const ok = await onSave(f);
    if (ok && tc !== 'keep') {
      try {
        if (tc === 'none') await api.thumbs.setManual(f.url, { kind: 'none' });
        else if (!granted) toast('Sem a permissão de acesso aos sites, a miniatura não foi baixada.', 'error');
        else if (tc === 'link') await api.thumbs.setManual(f.url, { kind: 'link', url: tLink.trim() });
        else await api.thumbs.start({ urls: [f.url], mode: tc === 'capture' ? 'capture' : 'auto', redo: 'all' });
      } catch (e) { toast(e instanceof Error ? e.message : 'Não foi possível definir a miniatura.', 'error'); }
    }
    setBusy(false); if (ok) onClose();
  };
  return (
    <Modal title={initial ? 'Editar favorito' : 'Novo favorito'} onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={busy || !f.url.trim()} onClick={() => void submit()}>Salvar</Button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Endereço">{(id) => <Input id={id} value={f.url} placeholder="https://…" onChange={(e) => setF({ ...f, url: e.target.value })} />}</Field>
        <Field label="Título" hint="Vazio: usa o endereço.">{(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Descrição">{(id) => <Input id={id} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <Field label="Anotações">{(id) => <textarea id={id} className="input textarea" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>
        <div className="field"><span className="field-label">Tags</span><TagChips label="Tags do favorito" tags={tags} value={f.tags} onChange={(tags) => setF({ ...f, tags })} /></div>
        <div className="field">
          <span className="field-label">Miniatura</span>
          {current && <img className="card-item-thumb" src={current} alt="Miniatura atual" style={{ width: 160, height: 100, borderRadius: 6 }} />}
          <Segmented<TChoice> label="Miniatura" value={tc} onChange={setTc} options={[{ value: 'keep', label: initial ? 'Manter' : 'Nenhuma' }, { value: 'auto', label: 'Automática' }, { value: 'capture', label: 'Captura' }, { value: 'link', label: 'Link da imagem' }, ...(initial ? [{ value: 'none' as const, label: 'Remover' }] : [])]} />
          {tc === 'link' && <Input aria-label="Endereço da imagem" placeholder="https://…/imagem.png" value={tLink} onChange={(e) => setTLink(e.target.value)} />}
          {tc === 'capture' && <p className="muted small">Abre a página numa janela temporária e fotografa. Pede a permissão de acesso aos sites.</p>}
        </div>
        <SwitchRow title="Não verificar automaticamente" help="Ignorado por verificações em lote (links quebrados, miniaturas…)." checked={f.excluded} onChange={(excluded) => setF({ ...f, excluded })} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function FolderDialog({ initial, onSave, onClose }: { initial?: Folder; onSave: (name: string, excluded: boolean) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [excluded, setExcluded] = useState(initial?.excluded ?? false);
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); const ok = await onSave(name, excluded); setBusy(false); if (ok) onClose(); };
  return (
    <Modal title={initial ? 'Editar pasta' : 'Nova pasta'} onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={busy || !name.trim()} onClick={() => void submit()}>Salvar</Button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Nome">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <SwitchRow title="Não verificar automaticamente" help="Vale para tudo dentro desta pasta." checked={excluded} onChange={setExcluded} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function BatchTagsModal({ tags, onApply, onClose }: { tags: Tag[]; onApply: (add: string[], remove: string[]) => void; onClose: () => void }) {
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  return (
    <Modal title="Tags dos selecionados" onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!add.length && !remove.length} onClick={() => { onApply(add, remove); onClose(); }}>Aplicar</Button></>}>
      <div className="stack">
        <div className="field"><span className="field-label">Adicionar</span><TagChips label="Adicionar tags" tags={tags} value={add} onChange={(v) => { setAdd(v); setRemove(remove.filter((x) => !v.includes(x))); }} /></div>
        <div className="field"><span className="field-label">Remover</span><TagChips label="Remover tags" tags={tags} value={remove} onChange={(v) => { setRemove(v); setAdd(add.filter((x) => !v.includes(x))); }} /></div>
      </div>
    </Modal>
  );
}
