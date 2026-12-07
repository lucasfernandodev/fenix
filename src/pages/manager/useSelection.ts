import { useEffect, useRef, useState, type RefObject } from 'react';
import { keyOf, type Entry } from './location';

/**
 * Seleção e cursor de um painel: clique simples, Ctrl/⌘ alterna, Shift seleciona o intervalo. Itens que somem da lista saem da seleção.
 * Clicar em área vazia do painel (ou, em painel único, fora dele e fora de janelas/menus) tira o foco do item.
 */
export function useSelection({ entries, byKey, rootRef, dual }: { entries: Entry[]; byKey: Map<string, Entry>; rootRef: RefObject<HTMLElement>; dual: boolean }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);

  useEffect(() => { setSel((s) => { const n = new Set([...s].filter((k) => byKey.has(k))); return n.size === s.size ? s : n; }); }, [byKey]);

  const pick = (e: Entry, ev: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    const k = keyOf(e);
    setCursor(k);
    if (ev.shiftKey && anchor.current) {
      const keys = entries.map(keyOf); const a = keys.indexOf(anchor.current), b = keys.indexOf(k);
      if (a >= 0 && b >= 0) { setSel(new Set(keys.slice(Math.min(a, b), Math.max(a, b) + 1))); return; }
    }
    anchor.current = k;
    if (ev.ctrlKey || ev.metaKey) setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    else setSel(new Set([k]));
  };

  const clearFocus = () => { setSel(new Set()); setCursor(null); anchor.current = null; };
  useEffect(() => {
    if (dual) return;
    const down = (ev: MouseEvent) => {
      const t = ev.target as HTMLElement | null;
      if (!t || rootRef.current?.contains(t) || t.closest('[role=dialog],[role=menu],.modal,.menu-pop,[role=tree],[role=tooltip]')) return;
      setSel((s) => (s.size ? new Set() : s)); setCursor(null);
    };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [dual, rootRef]);

  return { sel, setSel, cursor, setCursor, anchor, pick, clearFocus };
}
