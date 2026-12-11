import { useEffect, useState } from 'react';
import type { ItemConflict } from '@/modules/items/service';

export type Choice = 'skip' | 'both' | 'replace';
export interface ConflictRequest { op: 'move' | 'copy'; destName: string; total: number; conflicts: ItemConflict[] }
type Pending = ConflictRequest & { resolve: (c: Choice | null) => void };

/** Pergunta única e global (um modal por vez): quem move/copia pergunta e espera a resposta; null = cancelou tudo. */
let current: Pending | null = null; const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function askConflict(req: ConflictRequest): Promise<Choice | null> {
  current?.resolve(null);
  return new Promise((resolve) => { current = { ...req, resolve: (c) => { if (current === pending) current = null; emit(); resolve(c); } }; const pending = current; emit(); });
}
export function useConflictRequest(): Pending | null {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return current;
}
