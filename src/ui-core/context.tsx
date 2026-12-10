import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Entity } from '@/core/change-bus';
import type { Settings } from '@/modules/settings/registry';
import { api, subscribe } from './client';
import { inIncognito } from './browser';

export interface ToastItem { id: number; text: string; kind: 'info' | 'success' | 'error'; action?: { label: string; run: () => void } }
export type Rev = Record<Entity, number>;
const ZERO: Rev = { bookmark: 0, folder: 0, tag: 0, thumb: 0, group: 0, settings: 0, trash: 0, backup: 0, meta: 0 };

interface Ctx {
  settings: Settings | null;
  rev: Rev;
  toasts: ToastItem[];
  toast: (text: string, kind?: ToastItem['kind'], action?: ToastItem['action']) => void;
  dismiss: (id: number) => void;
  updateSettings: (patch: unknown) => Promise<void>;
  /** Executa uma ação da API; erros viram aviso e devolvem undefined. */
  attempt: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
}
const C = createContext<Ctx | null>(null);
export const useApp = (): Ctx => { const c = useContext(C); if (!c) throw new Error('useApp fora do AppProvider'); return c; };

export function applyTheme(theme: string, accent: string, density = 'comfortable'): void {
  const dark = theme === 'dark' || (theme === 'system' && !window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  // Modo anônimo: destaque alaranjado fixo (themes.css) no lugar da cor escolhida.
  if (inIncognito()) { document.documentElement.setAttribute('data-incognito', 'true'); document.documentElement.style.removeProperty('--accent'); }
  else document.documentElement.style.setProperty('--accent', accent);
  document.documentElement.setAttribute('data-density', density === 'compact' ? 'compact' : 'comfortable');
  try { window.localStorage.setItem('fenix-theme', theme); } catch { /* localStorage não é garantido */ }
}

export function AppProvider({ children, onSettings }: { children: ReactNode; onSettings?: (s: Settings) => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rev, setRev] = useState<Rev>(ZERO);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const loadSettings = useCallback(async () => { const s = await api.settings.get(); setSettings(s); onSettings?.(s); }, [onSettings]);
  useEffect(() => { void loadSettings().catch(() => {}); }, [loadSettings]);
  useEffect(() => {
    if (settings) applyTheme(settings.appearance.theme, settings.appearance.accent, settings.appearance.density);
  }, [settings]);

  // Agrupa eventos por ~150 ms e copia o conjunto ANTES de limpar (o atualizador do setState roda depois).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const dirty = new Set<Entity>();
    const off = subscribe((entities) => {
      entities.forEach((e) => dirty.add(e));
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const d = new Set(dirty); dirty.clear();
        setRev((r) => { const n = { ...r }; d.forEach((e) => { n[e] += 1; }); return n; });
        if (d.has('settings')) void loadSettings().catch(() => {});
      }, 150);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [loadSettings]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((text: string, kind: ToastItem['kind'] = 'info', action?: ToastItem['action']) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, text, kind, action }]);
    setTimeout(() => dismiss(id), action ? 8000 : 4500);
  }, [dismiss]);
  const attempt = useCallback(async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { toast((e as Error).message, 'error'); return undefined; } }, [toast]);
  const updateSettings = useCallback(async (patch: unknown) => { const s = await attempt(() => api.settings.update(patch)); if (s) setSettings(s); }, [attempt]);

  const value = useMemo<Ctx>(() => ({ settings, rev, toasts, toast, dismiss, updateSettings, attempt }), [settings, rev, toasts, toast, dismiss, updateSettings, attempt]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
