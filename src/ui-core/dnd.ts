import { useEffect, useState } from 'react';
import type { ItemRef } from '@/core/types';

/**
 * Arrastar e soltar CENTRAL: lista, miniaturas, árvore, abas e painéis do Reorganizar usam este módulo.
 * O estado do arraste vive aqui (não no componente) para que QUALQUER fim de arraste — soltar, Esc, soltar fora —
 * limpe todos os destaques (bug da ABM v1.6.1: borda pontilhada presa).
 */
export interface DragPayload { items: ItemRef[]; source: string; sourceFolderId: string | null }

let current: DragPayload | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const dragging = (): DragPayload | null => current;
export const MIME = 'application/x-fenix-items';

export function startDrag(e: React.DragEvent, payload: DragPayload, label: string): void {
  current = payload;
  e.dataTransfer.effectAllowed = 'copyMove';
  try { e.dataTransfer.setData(MIME, JSON.stringify(payload.items)); e.dataTransfer.setData('text/plain', label); } catch { /* alguns navegadores bloqueiam */ }
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost'; ghost.textContent = label;
  document.body.appendChild(ghost);
  e.dataTransfer.setDragImage(ghost, 12, 12);
  setTimeout(() => ghost.remove(), 0);
  emit();
}
export function endDrag(): void { if (current) { current = null; emit(); } }

if (typeof window !== 'undefined') {
  window.addEventListener('dragend', endDrag, true);
  window.addEventListener('drop', () => setTimeout(endDrag, 0), true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') endDrag(); }, true);
  window.addEventListener('blur', endDrag);
}

/** `true` enquanto há arraste em andamento (para mostrar zonas de soltar). */
export function useDragging(): DragPayload | null {
  const [, tick] = useState(0);
  useEffect(() => { const l = () => tick((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return current;
}

export const wantsCopy = (e: { ctrlKey: boolean; altKey: boolean }): boolean => e.ctrlKey || e.altKey;

/** Posição relativa do ponteiro no alvo, para decidir antes / dentro / depois. */
export function zoneOf(e: React.DragEvent, el: HTMLElement, horizontal: boolean, allowInside: boolean): 'before' | 'inside' | 'after' {
  const r = el.getBoundingClientRect();
  const t = horizontal ? (e.clientX - r.left) / Math.max(1, r.width) : (e.clientY - r.top) / Math.max(1, r.height);
  if (allowInside) return t < 0.25 ? 'before' : t > 0.75 ? 'after' : 'inside';
  return t < 0.5 ? 'before' : 'after';
}
