import { useEffect, useState } from 'react';
import { Button, Icon } from '@/components/ui';
import type { FolderNode } from '@/core/types';

export const findNode = (nodes: FolderNode[], id: string | null): FolderNode | null => { for (const n of nodes) { if (n.id === id) return n; const f = findNode(n.children, id); if (f) return f; } return null; };
/** Da raiz até a pasta (inclusive). */
export const pathTo = (nodes: FolderNode[], id: string | null): FolderNode[] => { const out: FolderNode[] = []; for (let n = findNode(nodes, id), i = 0; n && i < 40; n = n.parentId ? findNode(nodes, n.parentId) : null, i++) out.unshift(n); return out; };

/**
 * Seletor de pasta: um campo que mostra o caminho escolhido e abre um painel de navegação (como o Navegar do popup):
 * trilha, “Voltar”, subpastas para entrar e “Selecionar esta pasta”. Entrar numa pasta não a seleciona.
 */
export function FolderPicker({ tree, value, onChange, id }: { tree: FolderNode[]; value: string; onChange: (id: string) => void; id?: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<string | null>(null); // pasta que está sendo listada; null = raízes
  // pasta sem filhas: abre na mãe, onde a caixa marcada aparece
  useEffect(() => { if (!open) return; const sel = findNode(tree, value); setAt(sel ? (sel.children.length ? sel.id : sel.parentId && findNode(tree, sel.parentId) ? sel.parentId : null) : null); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = pathTo(tree, value);
  const cur = at ? findNode(tree, at) : null;
  const subs = cur ? cur.children : tree;
  const trail = pathTo(tree, at);
  const up = () => setAt(cur?.parentId && findNode(tree, cur.parentId) ? cur.parentId : null);
  return (
    <div className="fpick" data-testid="folder-picker">
      <button type="button" id={id} className="input fpick-field" aria-haspopup="dialog" aria-expanded={open} data-testid="folder-picker-field" onClick={() => setOpen((o) => !o)}>
        <Icon name="folder" size={16} />
        <span className="fpick-path">{chosen.length ? chosen.map((n, i) => <span key={n.id} className={i === chosen.length - 1 ? 'fpick-last' : ''}>{i > 0 && <span className="fpick-sep"> / </span>}{n.name}</span>) : 'Escolha uma pasta'}</span>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
      </button>
      {open && (
        <div className="fpick-panel" role="dialog" aria-label="Escolher pasta" data-testid="folder-picker-panel">
          <nav className="pop-crumbs" aria-label="Caminho">
            <button type="button" className="pop-crumb" aria-label="Início" onClick={() => setAt(null)}><Icon name="home" size={15} /></button>
            {trail.map((n, i) => <span key={n.id} className="pop-crumb-wrap"><Icon name="chevronRight" size={13} />{i === trail.length - 1 ? <strong className="pop-crumb-cur">{n.name}</strong> : <button type="button" className="pop-crumb" onClick={() => setAt(n.id)}>{n.name}</button>}</span>)}
          </nav>
          <div className="pop-list fpick-list">
            {cur && <button type="button" className="pop-row" data-testid="fpick-up" onClick={up}><Icon name="chevronLeft" size={15} /><span className="t">Voltar</span></button>}
            {subs.map((f) => (
              f.children.length === 0 ? (
                // sem subpastas não há o que abrir: a linha seleciona direto e o ícone de pasta vira uma caixa de seleção
                <button key={f.id} type="button" role="checkbox" aria-checked={f.id === value} className="pop-row" data-testid={`fpick-${f.id}`} data-leaf="true" onClick={() => { onChange(f.id); setOpen(false); }}>
                  <span className={`fpick-box ${f.id === value ? 'is-on' : ''}`} aria-hidden="true">{f.id === value && <Icon name="check" size={12} />}</span><span className="t">{f.name}</span>
                </button>
              ) : (
                <button key={f.id} type="button" className="pop-row" data-testid={`fpick-${f.id}`} aria-current={f.id === value ? 'true' : undefined} onClick={() => setAt(f.id)}>
                  <Icon name="folder" size={16} /><span className="t">{f.name}</span>{f.id === value && <Icon name="check" size={14} />}<Icon name="chevronRight" size={14} />
                </button>
              )
            ))}
            {!subs.length && <p className="pop-msg">Sem subpastas.</p>}
          </div>
          <div className="fpick-foot">
            <Button size="sm" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button size="sm" variant="primary" icon="check" disabled={!cur} data-testid="fpick-select" onClick={() => { if (cur) { onChange(cur.id); setOpen(false); } }}>{cur ? `Selecionar “${cur.name}”` : 'Entre numa pasta'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
