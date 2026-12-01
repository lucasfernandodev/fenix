import { useMemo, useState } from 'react';
import { Icon, Modal, Button } from '@/components/ui';
import type { FolderNode } from '@/core/types';

function flatten(nodes: FolderNode[], depth = 0, out: Array<{ node: FolderNode; depth: number }> = []) {
  for (const n of nodes) { out.push({ node: n, depth }); flatten(n.children, depth + 1, out); }
  return out;
}
export function descendantIds(node: FolderNode, out = new Set<string>()): Set<string> { out.add(node.id); node.children.forEach((c) => descendantIds(c, out)); return out; }

/** "Mover para…": alternativa acessível ao arrastar. `disabled` bloqueia destinos inválidos (a própria pasta e filhas). */
export function FolderPickerModal({ title, tree, disabled, confirmLabel = 'Mover aqui', onPick, onClose }: { title: string; tree: FolderNode[]; disabled?: Set<string>; confirmLabel?: string; onPick: (folderId: string) => void; onClose: () => void }) {
  const rows = useMemo(() => flatten(tree), [tree]);
  const [sel, setSel] = useState<string | null>(null);
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!sel} onClick={() => sel && onPick(sel)}>{confirmLabel}</Button></>}>
      <div role="listbox" aria-label="Pastas" className="picker">
        {rows.map(({ node, depth }) => {
          const off = disabled?.has(node.id) ?? false;
          return (
            <button key={node.id} type="button" role="option" aria-selected={sel === node.id} disabled={off} className="tree-row" style={{ paddingLeft: 8 + depth * 16 }} onClick={() => setSel(node.id)} onDoubleClick={() => !off && onPick(node.id)}>
              <Icon name="folder" size={16} /><span className="grow truncate">{node.name}</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
