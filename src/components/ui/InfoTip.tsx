import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/** Botão “?” que mostra uma explicação curta: ao passar o mouse, ao focar (teclado) ou ao clicar; Esc/clique fora fecham. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId(); const ref = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false); const [pinned, setPinned] = useState(false); const [focus, setFocus] = useState(false);
  const open = hover || pinned || focus;
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setPinned(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setPinned(false); setFocus(false); setHover(false); } };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <span className="infotip" ref={ref} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" className="infotip-btn" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open} onClick={() => setPinned((v) => !v)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}><Icon name="help" size={15} /></button>
      {open && <span role="tooltip" id={id} className="infotip-pop">{children}</span>}
    </span>
  );
}
