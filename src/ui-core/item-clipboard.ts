/**
 * Área de transferência PRÓPRIA do Fenix (Ctrl+C / Ctrl+X / Ctrl+V sobre favoritos e pastas).
 *
 * O que vai para a área de transferência do sistema é só TEXTO (URLs e nomes), útil para colar fora. O que o Fenix cola são os itens
 * guardados aqui (só ids, em `chrome.storage.session`). Para o Ctrl+V nunca agir com dado velho:
 *  1) o texto colado precisa ser o MESMO que o Fenix copiou (ou carregar o selo `application/x-fenix-clip` com o mesmo código); se a pessoa
 *     copiou outra coisa depois, o conteúdo do Fenix é descartado e o Ctrl+V não faz nada;
 *  2) vale por 1 hora;
 *  3) recortar NÃO apaga nem move nada: só marca; o item só muda de lugar no Ctrl+V (e depois de passar pela mesma checagem de conflitos);
 *  4) antes de colar, o serviço revalida os ids (sumiu? pasta dentro de si mesma?) — ver `items.precheck`.
 */
import { useSyncExternalStore } from 'react';
import type { ItemRef } from '@/core/types';

export type ClipOp = 'copy' | 'cut';
export interface Clip { v: 1; op: ClipOp; items: ItemRef[]; text: string; nonce: string; at: number }
export const CLIP_KEY = 'fenix:clip';
export const CLIP_TTL_MS = 3_600_000;
export const CLIP_MIME = 'application/x-fenix-clip';
export const CLIP_MAX_ITEMS = 5000;

let current: Clip | null = null;
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };
const session = (): chrome.storage.StorageArea | null => { try { return chrome.storage?.session ?? null; } catch { return null; } };

export const isFresh = (c: Clip | null, now = Date.now()): c is Clip => !!c && c.v === 1 && now - c.at < CLIP_TTL_MS && Array.isArray(c.items) && c.items.length > 0;
const valid = (raw: unknown): Clip | null => {
  const c = raw as Partial<Clip> | null; if (!c || c.v !== 1 || (c.op !== 'copy' && c.op !== 'cut') || typeof c.text !== 'string' || typeof c.nonce !== 'string' || typeof c.at !== 'number' || !Array.isArray(c.items)) return null;
  const items = c.items.filter((i): i is ItemRef => !!i && (i.kind === 'bookmark' || i.kind === 'folder') && typeof i.id === 'string').slice(0, CLIP_MAX_ITEMS);
  return items.length ? { v: 1, op: c.op, items, text: c.text, nonce: c.nonce, at: c.at } : null;
};

export function loadClip(): Promise<void> {
  if (loaded) return loaded;
  loaded = (async () => {
    const a = session(); if (!a) return;
    try { const c = valid((await a.get(CLIP_KEY))[CLIP_KEY]); if (c && !current) { current = c; emit(); } } catch { /* só em memória */ }
    try { chrome.storage.onChanged?.addListener?.((ch: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === 'session' && ch[CLIP_KEY]) { current = valid(ch[CLIP_KEY].newValue); emit(); } }); } catch { /* ignora */ }
  })();
  return loaded;
}

const newNonce = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export function setClip(op: ClipOp, items: ItemRef[], text: string, now = Date.now()): Clip | null {
  const c = valid({ v: 1, op, items, text, nonce: newNonce(), at: now }); if (!c) return null;
  current = c; emit(); void session()?.set({ [CLIP_KEY]: c }).catch(() => undefined); return c;
}
export function clearClip(): void { current = null; emit(); void session()?.remove(CLIP_KEY).catch(() => undefined); }
export const peekClip = (now = Date.now()): Clip | null => (isFresh(current, now) ? current : null);

/** O que veio do Ctrl+V é do Fenix? (selo com o mesmo código, ou texto idêntico ao que o Fenix copiou) */
export function isOurs(c: Clip, pasted: { text: string; seal: string }): boolean {
  if (pasted.seal) return pasted.seal === c.nonce;
  return pasted.text === c.text && c.text.length > 0;
}

/** Texto para a área de transferência do sistema: URL dos favoritos, nome das pastas (uma por linha). */
export function clipText(lines: string[]): string { return lines.map((l) => l.replace(/[\r\n]+/g, ' ').trim()).filter(Boolean).join('\n'); }

/** Chaves `kind:id` dos itens recortados (para esmaecer na lista). */
export function useCutKeys(): Set<string> {
  void loadClip();
  useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => version);
  const c = peekClip(); return new Set(c && c.op === 'cut' ? c.items.map((i) => `${i.kind}:${i.id}`) : []);
}
export const __resetClip = () => { current = null; loaded = null; version = 0; };
