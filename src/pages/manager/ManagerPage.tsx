import { useEffect, useState } from 'react';
import { api } from '@/ui-core/client';
import { useApp } from '@/ui-core/context';
import { useAsync } from '@/ui-core/hooks';
import { EmptyState, Icon, Spinner } from '@/components/ui';
import { plural } from '@/core/i18n';
import type { FolderNode } from '@/core/types';

function Row({ node, depth, selected, onSelect }: { node: FolderNode; depth: number; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <>
      <button type="button" className="tree-row" role="treeitem" aria-selected={selected === node.id} style={{ paddingLeft: 8 + depth * 16 }} onClick={() => onSelect(node.id)}>
        <Icon name="folder" size={16} /><span className="grow truncate">{node.name}</span><span className="badge">{node.bookmarkCount}</span>
      </button>
      {node.children.map((c) => <Row key={c.id} node={c} depth={depth + 1} selected={selected} onSelect={onSelect} />)}
    </>
  );
}

/** F0: leitura (árvore + lista). Edição, drag and drop e Reorganizar chegam nas fases 1 e 2. */
export function ManagerPage() {
  const { rev } = useApp();
  const tree = useAsync(() => api.folders.tree(), [rev.folder, rev.bookmark]);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { if (!sel && tree.data?.[0]) setSel(tree.data[0].id); }, [tree.data, sel]);
  const items = useAsync(() => (sel ? api.bookmarks.inFolder(sel) : Promise.resolve([])), [sel, rev.bookmark]);

  if (tree.loading && !tree.data) return <div className="center" style={{ padding: 48 }}><Spinner /></div>;
  if (!tree.data?.length) return <section><div className="page-head"><h1>Gerenciar</h1></div><EmptyState icon="folder" title="Nenhuma pasta encontrada">O Chrome não devolveu favoritos.</EmptyState></section>;
  return (
    <section>
      <div className="page-head"><h1>Gerenciar</h1></div>
      <div className="split">
        <div className="card" role="tree" aria-label="Pastas" style={{ padding: 'var(--sp-2)' }}>{tree.data.map((n) => <Row key={n.id} node={n} depth={0} selected={sel} onSelect={setSel} />)}</div>
        <div className="card" style={{ padding: 0 }}>
          {items.loading && !items.data ? <div className="center" style={{ padding: 24 }}><Spinner /></div>
            : !items.data?.length ? <EmptyState icon="bookmark" title="Pasta sem favoritos" />
            : <>
              <div className="small muted" style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)' }}>{plural(items.data.length, 'favorito', 'favoritos')}</div>
              {items.data.map((b) => (
                <div key={b.id} className="bm-row">
                  <div className="grow" style={{ minWidth: 0 }}><div className="bm-title truncate">{b.title}</div><div className="bm-url truncate">{b.url}</div></div>
                </div>
              ))}
            </>}
        </div>
      </div>
    </section>
  );
}
