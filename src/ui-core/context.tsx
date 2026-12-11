import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Entity } from '@/core/change-bus';
import type { Settings } from '@/modules/settings/registry';
import { api, subscribe } from './client';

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

const LIGHT_QUERY = '(prefers-color-scheme: light)';
/** Tema efetivo ('system' segue o sistema operacional; sem matchMedia, escuro). */
export function resolveTheme(theme: string): 'dark' | 'light' {
  if (theme === 'light' || theme === 'dark') return theme;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark';
}

/** Cor de texto (escura ou branca) com mais contraste sobre o destaque escolhido; aceita #rgb e #rrggbb. */
export function contrastOn(accent: string): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(accent.trim());
  if (!m) return '#0b1220';
  const hex = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const ch = [0, 2, 4].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  return (1.05) / (L + 0.05) >= (L + 0.05) / (0.0045 + 0.05) ? '#ffffff' : '#0b1220';
}

export function applyTheme(theme: string, accent: string, density = 'comfortable'): void {
  document.documentElement.setAttribute('data-theme', resolveTheme(theme));
  document.documentElement.style.setProperty('--accent', accent);
  document.documentElement.style.setProperty('--accent-contrast', contrastOn(accent));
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
  // Em "Sistema", acompanha a troca do sistema operacional sem recarregar a página.
  const themeSetting = settings?.appearance.theme;
  useEffect(() => {
    if (themeSetting !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(LIGHT_QUERY);
    const on = () => document.documentElement.setAttribute('data-theme', resolveTheme('system'));
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [themeSetting]);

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

/** Tema efetivo atual (claro/escuro), reativo à configuração e ao sistema. */
export function useResolvedTheme(): 'dark' | 'light' {
  const { settings } = useApp();
  const setting = settings?.appearance.theme ?? 'dark';
  const [, bump] = useState(0);
  useEffect(() => {
    if (setting !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(LIGHT_QUERY);
    const on = () => bump((n) => n + 1);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [setting]);
  return resolveTheme(setting);
}
