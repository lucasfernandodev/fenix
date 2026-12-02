import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface MenuItem { label: string; onSelect?: () => void; checked?: boolean; danger?: boolean; disabled?: boolean; children?: MenuItem[]; open?: boolean }
export interface MenuGroup { title?: string; items: MenuItem[] }

/**
 * Menu em portal (nunca cortado por rolagem/overflow do pai): abre sob o gatilho ou no ponto do clique,
 * vira para cima/esquerda se faltar espaço e ROLA quando for maior que a janela. Submenus são grupos que expandem no lugar.
 */
export function MenuPopup({ groups, anchor, point, onClose, label }: { groups: MenuGroup[]; anchor?: HTMLElement | null; point?: { x: number; y: number }; onClose: () => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set(groups.flatMap((g) => g.items.filter((i) => i.children && i.open).map((i) => i.label))));

  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const r = anchor?.getBoundingClientRect();
    const x = point?.x ?? r?.left ?? 0, yBelow = point?.y ?? r?.bottom ?? 0, yAbove = point?.y ?? r?.top ?? 0;
    const w = el.offsetWidth, h = el.scrollHeight, vw = window.innerWidth, vh = window.innerHeight, pad = 8;
    const left = Math.max(pad, Math.min(point ? x : (r?.right ?? x) - w, vw - w - pad));
    const spaceBelow = vh - yBelow - pad, spaceAbove = yAbove - pad;
    const below = h <= spaceBelow || spaceBelow >= spaceAbove;
    const maxH = Math.max(120, below ? spaceBelow : spaceAbove);
    const top = below ? yBelow + 4 : Math.max(pad, yAbove - Math.min(h, maxH) - 4);
    setPos({ left, top, maxH });
  }, [anchor, point, open]);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); anchor?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^=menuitem]:not([disabled])') ?? [])]; if (!items.length) return;
        e.preventDefault(); const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      }
    };
    document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key, true);
    window.addEventListener('resize', onClose); window.addEventListener('blur', onClose);
    ref.current?.querySelector<HTMLElement>('[role^=menuitem]:not([disabled])')?.focus();
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', onClose); window.removeEventListener('blur', onClose); };
  }, [anchor, onClose]);

  const item = (it: MenuItem, depth = 0): ReactNode => {
    if (it.children) {
      const isOpen = open.has(it.label);
      return (
        <div key={it.label}>
          <button type="button" role="menuitem" aria-haspopup="true" aria-expanded={isOpen} className="menu-item menu-item--group" onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(it.label)) n.delete(it.label); else n.add(it.label); return n; })}>
            <span className="grow">{it.label}</span><Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={14} />
          </button>
          {isOpen && <div role="group" aria-label={it.label} className="menu-sub">{it.children.map((c) => item(c, depth + 1))}</div>}
        </div>
      );
    }
    return (
      <button key={it.label} type="button" role={it.checked !== undefined ? 'menuitemradio' : 'menuitem'} aria-checked={it.checked} disabled={it.disabled} className={`menu-item ${it.danger ? 'menu-item--danger' : ''}`}
        onClick={() => { onClose(); it.onSelect?.(); }}>
        <span className="menu-check">{it.checked ? <Icon name="check" size={14} /> : null}</span><span className="grow">{it.label}</span>
      </button>
    );
  };
  return createPortal(
    <div ref={ref} role="menu" aria-label={label} className="menu" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, maxHeight: pos?.maxH, visibility: pos ? 'visible' : 'hidden' }} onContextMenu={(e) => e.preventDefault()}>
      {groups.map((g, i) => <div key={i} className="menu-group">{g.title && <div className="menu-title">{g.title}</div>}{g.items.map((it) => item(it))}</div>)}
    </div>, document.body);
}

/** Botão ⋮ que abre um MenuPopup. */
export function MenuButton({ label, groups, className = '' }: { label: string; groups: MenuGroup[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} type="button" className={`icon-btn ${className}`} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
      </button>
      {open && <MenuPopup label={label} groups={groups} anchor={btn.current} onClose={() => setOpen(false)} />}
    </>
  );
}
