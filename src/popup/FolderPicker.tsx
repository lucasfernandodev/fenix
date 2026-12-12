import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Icon } from '@/components/ui';
import type { FolderNode } from '@/core/types';

export const findNode = (nodes: FolderNode[], id: string | null): FolderNode | null => { for (const n of nodes) { if (n.id === id) return n; const f = findNode(n.children, id); if (f) return f; } return null; };
/** Da raiz até a pasta (inclusive). */
export const pathTo = (nodes: FolderNode[], id: string | null): FolderNode[] => { const out: FolderNode[] = []; for (let n = findNode(nodes, id), i = 0; n && i < 40; n = n.parentId ? findNode(nodes, n.parentId) : null, i++) out.unshift(n); return out; };

/** Tempo que um clique em pasta com subpastas espera para saber se virá um segundo (ou seja: marcar × abrir). */
export const CLICK_INTENT_MS = 300;

/**
 * Seletor de pasta: um campo que mostra o caminho escolhido e abre um painel de navegação (como o Navegar do popup).
 *  - 1 clique numa pasta marca/desmarca: marcada, o ícone de pasta vira uma caixa marcada; desmarcada, o ícone volta;
 *  - 2 cliques (ou seta →) numa pasta com subpastas abrem a pasta; sem subpastas, só vale a marcação;
 *  - intenção do clique: só há ambiguidade em pasta COM subpastas. Ali o 1º clique espera CLICK_INTENT_MS; se o 2º chegar (contador
 *    `detail` do navegador, que respeita a velocidade de duplo clique do sistema) cancela a marcação e abre; senão marca. Em pasta sem
 *    subpastas e pelo teclado (detail 0) a marcação é imediata;
 *  - ao abrir o painel nenhuma pasta vem marcada;
 *  - o painel NÃO fecha ao marcar: o destino só vale ao clicar em “Selecionar …”.
 */
export function FolderPicker({ tree, value, onChange, id }: { tree: FolderNode[]; value: string; onChange: (id: string) => void; id?: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<string | null>(null); // pasta que está sendo listada; null = raízes
  const [mark, setMark] = useState<string | null>(null); // pasta marcada, ainda não confirmada
  const box = useRef<HTMLDivElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null); // clique aguardando para saber se é marcar ou abrir
  const cancelPending = () => { if (pending.current) { clearTimeout(pending.current); pending.current = null; } };
  useEffect(() => cancelPending, []);
  // abre já na pasta-mãe da escolhida (assim ela aparece na lista, destacada) e sem nada marcado
  const openPanel = () => {
    cancelPending(); setMark(null);
    const sel = findNode(tree, value);
    setAt(sel?.parentId && findNode(tree, sel.parentId) ? sel.parentId : null);
    setOpen(true);
  };
  // perdeu o foco (clique fora ou Tab para fora): fecha, descartando a marcação não confirmada
  useEffect(() => {
    if (!open) return;
    const away = (t: EventTarget | null) => !(t instanceof Node) || !box.current?.contains(t);
    const down = (e: PointerEvent) => { if (away(e.target)) { cancelPending(); setOpen(false); } };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [open]);
  // O painel flutua sobre o formulário (não empurra os campos). Para caber no popup, a janela cresce o necessário (até o limite do CSS)
  // enquanto o painel está aberto, e a rolagem leva o painel inteiro à vista.
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = box.current?.closest<HTMLElement>('.popup-body'); const panel = panelRef.current;
    if (!open || !body || !panel) return;
    const fit = () => {
      const extra = panel.getBoundingClientRect().bottom + 8 - body.getBoundingClientRect().bottom;
      if (extra > 0) body.style.minHeight = `${body.clientHeight + Math.ceil(extra)}px`;
      const over = panel.getBoundingClientRect().bottom + 8 - body.getBoundingClientRect().bottom;
      if (over > 0) body.scrollTop += over;
    };
    fit();
    return () => { body.style.minHeight = ''; };
  }, [open, at, tree]);
  const chosen = pathTo(tree, value);
  const cur = at ? findNode(tree, at) : null;
  const subs = cur ? cur.children : tree;
  const trail = pathTo(tree, at);
  const markedNode = mark ? findNode(tree, mark) : null;
  const up = () => go(cur?.parentId && findNode(tree, cur.parentId) ? cur.parentId : null);
  const go = (id: string | null) => { cancelPending(); setAt(id); };
  const flip = (id: string) => setMark((m) => (m === id ? null : id));
  const onRowClick = (f: FolderNode, detail: number) => {
    if (!f.children.length || detail === 0) { cancelPending(); flip(f.id); return; } // sem ambiguidade: marca já
    if (detail >= 2) { cancelPending(); setAt(f.id); return; } // 2º clique: abrir (a marcação do 1º nunca chegou a acontecer)
    cancelPending();
    pending.current = setTimeout(() => { pending.current = null; flip(f.id); }, CLICK_INTENT_MS);
  };
  const enter = (f: FolderNode) => { if (!f.children.length) return; cancelPending(); setAt(f.id); };
  return (
    <div className="fpick" data-testid="folder-picker" ref={box} onBlur={(e) => { if (open && e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) { cancelPending(); setOpen(false); } }} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); cancelPending(); setOpen(false); } }}>
      <button type="button" id={id} className="input fpick-field" aria-haspopup="dialog" aria-expanded={open} data-testid="folder-picker-field" onClick={() => (open ? setOpen(false) : openPanel())}>
        <Icon name="folder" size={16} />
        <span className="fpick-path">{chosen.length ? chosen.map((n, i) => <span key={n.id} className={i === chosen.length - 1 ? 'fpick-last' : ''}>{i > 0 && <span className="fpick-sep"> / </span>}{n.name}</span>) : 'Escolha uma pasta'}</span>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
      </button>
      {open && (
        <div className="fpick-panel" ref={panelRef} role="dialog" aria-label="Escolher pasta" data-testid="folder-picker-panel">
          <nav className="pop-crumbs" aria-label="Caminho">
            <button type="button" className="pop-crumb" aria-label="Início" onClick={() => go(null)}><Icon name="home" size={15} /></button>
            {trail.map((n, i) => <span key={n.id} className="pop-crumb-wrap"><Icon name="chevronRight" size={13} />{i === trail.length - 1 ? <strong className="pop-crumb-cur">{n.name}</strong> : <button type="button" className="pop-crumb" onClick={() => go(n.id)}>{n.name}</button>}</span>)}
          </nav>
          <div className="pop-list fpick-list" role="group" aria-label="Pastas">
            {cur && <button type="button" className="pop-row" data-testid="fpick-up" onClick={up}><Icon name="chevronLeft" size={15} /><span className="t">Voltar</span></button>}
            {subs.map((f) => {
              const on = f.id === mark; const kids = f.children.length > 0;
              return (
                <button key={f.id} type="button" role="checkbox" aria-checked={on} aria-current={f.id === value ? 'true' : undefined} className={`pop-row ${f.id === value ? 'is-current' : ''}`} data-testid={`fpick-${f.id}`} data-kids={kids ? 'true' : undefined}
                  onClick={(e) => onRowClick(f, e.detail)} onKeyDown={(e) => { if (e.key === 'ArrowRight' && kids) { e.preventDefault(); enter(f); } }}>
                  {on ? <span className="fpick-box is-on" aria-hidden="true"><Icon name="check" size={12} /></span> : <Icon name="folder" size={16} />}
                  <span className="t">{f.name}</span>{kids && <Icon name="chevronRight" size={14} />}
                </button>
              );
            })}
            {!subs.length && <p className="pop-msg">Sem subpastas.</p>}
          </div>
          <p className="pop-msg fpick-tip">Clique para marcar; duplo clique abre as subpastas.</p>
          <div className="fpick-foot">
            <Button size="sm" onClick={() => { cancelPending(); setOpen(false); }}>Cancelar</Button>
            <Button size="sm" variant="primary" icon="check" disabled={!markedNode} data-testid="fpick-select" onClick={() => { if (markedNode) { cancelPending(); onChange(markedNode.id); setOpen(false); } }}>{markedNode ? `Selecionar “${markedNode.name}”` : 'Marque uma pasta'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
