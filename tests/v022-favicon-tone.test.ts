import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TONE_KEY, TONE_MAX_ENTRIES, TONE_TTL_MS, __flushTones, __resetTones, knownTone, rememberTone, toneKey, toneOfPixels } from '@/ui-core/favicon-tone';

const px = (...p: Array<[number, number, number, number]>) => Uint8ClampedArray.from(p.flat());
const fill = (n: number, c: [number, number, number, number]) => Array.from({ length: n }, () => c);

describe('tom do favicon (0.22.0)', () => {
  it('claro, escuro e médio pela luminosidade dos pixels visíveis', () => {
    expect(toneOfPixels(px(...fill(8, [255, 255, 255, 255])))).toBe('light');
    expect(toneOfPixels(px(...fill(8, [20, 20, 20, 255])))).toBe('dark');
    expect(toneOfPixels(px(...fill(8, [120, 130, 140, 255])))).toBe('mid');
    expect(toneOfPixels(px(...fill(8, [66, 133, 244, 255])))).toBe('mid'); // azul saturado não leva quadro
  });
  it('transparência não conta: ícone preto em fundo transparente é escuro; vazio é médio', () => {
    expect(toneOfPixels(px(...fill(6, [0, 0, 0, 255]), ...fill(200, [255, 255, 255, 0])))).toBe('dark');
    expect(toneOfPixels(px(...fill(50, [255, 255, 255, 0])))).toBe('mid');
  });
  it('a chave é o host (www e outras páginas do site compartilham o resultado)', () => {
    expect(toneKey('https://GitHub.com/a/b?x=1')).toBe('github.com');
    expect(toneKey('chrome://settings')).toBeNull(); expect(toneKey('nada')).toBeNull();
  });
});

describe('tom do favicon: guardado, sem reprocessar', () => {
  let store: Record<string, unknown>;
  beforeEach(() => {
    __resetTones(); store = {};
    vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => { Object.assign(store, o); } }, onChanged: { addListener: () => {} } } });
  });
  it('grava por host em chrome.storage.local e lembra', async () => {
    rememberTone('https://a.test/x', 'light', 1000); expect(knownTone('https://a.test/outra', 1500)).toBe('light');
    await __flushTones(); expect((store[TONE_KEY] as Record<string, { t: string }>)['a.test'].t).toBe('light');
  });
  it('vence em 30 dias (analisa de novo) e junta com o que outra página gravou', async () => {
    store[TONE_KEY] = { 'b.test': { t: 'dark', at: 5 } };
    rememberTone('https://a.test/', 'light', 1000); await __flushTones();
    expect(Object.keys(store[TONE_KEY] as object).sort()).toEqual(['a.test', 'b.test']);
    expect(knownTone('https://a.test/', 1000 + TONE_TTL_MS + 1)).toBeUndefined();
  });
  it('limita o tamanho guardado descartando os mais antigos', async () => {
    const big: Record<string, { t: string; at: number }> = {}; for (let i = 0; i < TONE_MAX_ENTRIES; i++) big[`h${i}.test`] = { t: 'dark', at: i + 10 };
    store[TONE_KEY] = big; rememberTone('https://novo.test/', 'light', 10_000_000); await __flushTones();
    const out = store[TONE_KEY] as Record<string, unknown>; expect(Object.keys(out)).toHaveLength(TONE_MAX_ENTRIES); expect(out['novo.test']).toBeTruthy(); expect(out['h0.test']).toBeUndefined();
  });
});
