/**
 * Claro/escuro de cada favicon, para o quadro que o separa do fundo (ícone claro no tema claro, ou escuro no escuro).
 * O resultado é guardado por site em `chrome.storage.local` — a imagem é analisada uma única vez (e de novo só depois de 30 dias).
 */
import { useSyncExternalStore } from 'react';

export type Tone = 'light' | 'dark' | 'mid';
interface Entry { t: Tone; at: number }
export const TONE_KEY = 'fenix:favicon-tones';
export const TONE_MAX_ENTRIES = 4000;
export const TONE_TTL_MS = 30 * 86_400_000;
const LIGHT_AT = 0.72; const DARK_AT = 0.28;

/** Luminosidade média (0–1) dos pixels visíveis, ponderada pela opacidade; transparente demais = sem informação. */
export function toneOfPixels(rgba: ArrayLike<number>): Tone {
  let sum = 0; let weight = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255; if (a < 0.1) continue;
    sum += ((0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) / 255) * a; weight += a;
  }
  if (weight < 2) return 'mid'; // quase nada desenhado: não dá para dizer
  const y = sum / weight;
  return y >= LIGHT_AT ? 'light' : y <= DARK_AT ? 'dark' : 'mid';
}

/** Chave por site: o Chrome entrega o mesmo ícone para as páginas do mesmo host. */
export const toneKey = (url: string): string | null => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : null; } catch { return null; } };

let map = new Map<string, Entry>();
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();
let version = 0;
const pending = new Map<string, Entry>();
let timer: ReturnType<typeof setTimeout> | null = null;
const emit = () => { version++; listeners.forEach((l) => l()); };
const area = (): chrome.storage.LocalStorageArea | null => { try { return chrome.storage?.local ?? null; } catch { return null; } };

const fromStored = (raw: unknown): Map<string, Entry> => {
  const m = new Map<string, Entry>();
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const e = v as Partial<Entry> | null; if (e && (e.t === 'light' || e.t === 'dark' || e.t === 'mid') && typeof e.at === 'number') m.set(k, { t: e.t, at: e.at });
  }
  return m;
};

function load(): Promise<void> {
  if (loaded) return loaded;
  loaded = (async () => {
    const a = area(); if (!a) return;
    try { map = fromStored((await a.get(TONE_KEY))[TONE_KEY]); } catch { /* sem armazenamento: só em memória */ }
    try { chrome.storage.onChanged?.addListener?.((ch: Record<string, chrome.storage.StorageChange>, name: string) => { if (name === 'local' && ch[TONE_KEY]) { map = fromStored(ch[TONE_KEY].newValue); pending.forEach((e, k) => { if (!map.has(k)) map.set(k, e); }); emit(); } }); } catch { /* ignora */ }
    emit();
  })();
  return loaded;
}

async function flush(): Promise<void> {
  timer = null; const a = area(); if (!a || !pending.size) return;
  const batch = new Map(pending); pending.clear();
  try {
    const cur = fromStored((await a.get(TONE_KEY))[TONE_KEY]); batch.forEach((e, k) => cur.set(k, e));
    if (cur.size > TONE_MAX_ENTRIES) [...cur.entries()].sort((x, y) => x[1].at - y[1].at).slice(0, cur.size - TONE_MAX_ENTRIES).forEach(([k]) => cur.delete(k));
    await a.set({ [TONE_KEY]: Object.fromEntries(cur) });
  } catch { batch.forEach((e, k) => pending.set(k, e)); /* tenta de novo na próxima análise */ }
}

/** Tom guardado (ou undefined se ainda não analisado / vencido). */
export function knownTone(url: string, now = Date.now()): Tone | undefined {
  const k = toneKey(url); const e = k ? map.get(k) : undefined;
  return e && now - e.at < TONE_TTL_MS ? e.t : undefined;
}
export function rememberTone(url: string, tone: Tone, now = Date.now()): void {
  const k = toneKey(url); if (!k) return;
  const e = { t: tone, at: now }; map.set(k, e); pending.set(k, e); emit();
  if (!timer) timer = setTimeout(() => void flush(), 600);
}

/** Lê os pixels do ícone já carregado (mesma origem da extensão, então o canvas não fica "sujo"). */
export function analyzeImage(img: HTMLImageElement): Tone | null {
  try {
    const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) return null;
    const s = Math.min(32, w, h) || 1; const c = document.createElement('canvas'); c.width = s; c.height = s;
    const ctx = c.getContext('2d', { willReadFrequently: true }); if (!ctx) return null;
    ctx.drawImage(img, 0, 0, s, s);
    return toneOfPixels(ctx.getImageData(0, 0, s, s).data);
  } catch { return null; }
}

/** Tom do favicon do endereço; dispara a análise (uma vez por site) quando a imagem carrega. */
export function useFaviconTone(url: string): { tone: Tone | undefined; onLoad: (e: { currentTarget: HTMLImageElement }) => void } {
  void load();
  useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => version);
  const tone = knownTone(url);
  const onLoad = (e: { currentTarget: HTMLImageElement }) => {
    if (knownTone(url) !== undefined) return;
    void load().then(() => { if (knownTone(url) !== undefined) return; const t = analyzeImage(e.currentTarget); if (t) rememberTone(url, t); });
  };
  return { tone, onLoad };
}

/** Só para testes. */
export function __resetTones(): void { map = new Map(); pending.clear(); loaded = null; if (timer) clearTimeout(timer); timer = null; version = 0; }
export const __flushTones = flush;
