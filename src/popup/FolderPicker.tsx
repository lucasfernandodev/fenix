import { useEffect, useRef, useState } from 'react';
import { Button, Icon } from '@/components/ui';
import type { FolderNode } from '@/core/types';

export const findNode = (nodes: FolderNode[], id: string | null): FolderNode | null => { for (const n of nodes) { if (n.id === id) return n; const f = findNode(n.children, id); if (f) return f; } return null; };
/** Da raiz até a pasta (inclusive). */
export const pathTo = (nodes: FolderNode[], id: string | null): FolderNode[] => { const out: FolderNode[] = []; for (let n = findNode(nodes, id), i = 0; n && i < 40; n = n.parentId ? findNode(nodes, n.parentId) : null, i++) out.unshift(n); return out; };

/**
 * Seletor de pasta: um campo que mostra o caminho escolhido e abre um painel de navegação (como o Navegar do popup).
 *  - 1 clique numa pasta marca/desmarca: marcada, o ícone de pasta vira uma caixa marcada; desmarcada, o ícone volta;
 *  - 2 cliques (ou seta →) numa pasta com subpastas abrem a pasta; sem subpastas, só vale a marcação;
 *  - o painel NÃO fecha ao marcar: o destino só vale ao clicar em “Selecionar …”.
 */
export function FolderPicker({ tree, value, onChange, id }: { tree: FolderNode[]; value: string; onChange: (id: string) => void; id?: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<string | null>(null); // pasta que está sendo listada; null = raízes
  const [mark, setMark] = useState<string | null>(null); // pasta marcada, ainda não confirmada
  const last = useRef({ id: '', t: 0 });
  const before = useRef<string | null>(null); // marcação de antes do 1º clique (o duplo clique a restaura ao abrir a pasta)
  useEffect(() => {
    if (!open) return;
    const sel = findNode(tree, value);
    setMark(sel ? sel.id : null);
    setAt(sel?.parentId && findNode(tree, sel.parentId) ? sel.parentId : null); // abre onde a pasta marcada aparece
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = pathTo(tree, value);
  const cur = at ? findNode(tree, at) : null;
  const subs = cur ? cur.children : tree;
  const trail = pathTo(tree, at);
  const markedNode = mark ? findNode(tree, mark) : null;
  const up = () => setAt(cur?.parentId && findNode(tree, cur.parentId) ? cur.parentId : null);
  const toggle = (f: FolderNode) => { const now = Date.now(); if (last.current.id !== f.id || now - last.current.t > 600) before.current = mark; last.current = { id: f.id, t: now }; setMark((m) => (m === f.id ? null : f.id)); };
  const enter = (f: FolderNode) => { if (!f.children.length) return; setMark(before.current); setAt(f.id); };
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
          <div className="pop-list fpick-list" role="group" aria-label="Pastas">
            {cur && <button type="button" className="pop-row" data-testid="fpick-up" onClick={up}><Icon name="chevronLeft" size={15} /><span className="t">Voltar</span></button>}
            {subs.map((f) => {
              const on = f.id === mark; const kids = f.children.length > 0;
              return (
                <button key={f.id} type="button" role="checkbox" aria-checked={on} className="pop-row" data-testid={`fpick-${f.id}`} data-kids={kids ? 'true' : undefined}
                  onClick={() => toggle(f)} onDoubleClick={() => enter(f)} onKeyDown={(e) => { if (e.key === 'ArrowRight' && kids) { e.preventDefault(); enter(f); } }}>
                  {on ? <span className="fpick-box is-on" aria-hidden="true"><Icon name="check" size={12} /></span> : <Icon name="folder" size={16} />}
                  <span className="t">{f.name}</span>{kids && <Icon name="chevronRight" size={14} />}
                </button>
              );
            })}
            {!subs.length && <p className="pop-msg">Sem subpastas.</p>}
          </div>
          <p className="pop-msg fpick-tip">Clique para marcar; duplo clique abre as subpastas.</p>
          <div className="fpick-foot">
            <Button size="sm" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button size="sm" variant="primary" icon="check" disabled={!markedNode} data-testid="fpick-select" onClick={() => { if (markedNode) { onChange(markedNode.id); setOpen(false); } }}>{markedNode ? `Selecionar “${markedNode.name}”` : 'Marque uma pasta'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
