import { describe, it, expect, vi } from 'vitest';
import type { FolderNode } from '@/core/types';
import type { Fetcher } from '@/modules/checks/links';
import type { ThumbJob } from '@/modules/thumbs/service';
import { DEFAULT_SETTINGS, sanitizeSettings } from '@/modules/settings/registry';
import { dominantTone, fallbackTone, gradientFor, hueOf } from '@/ui-core/palette';
import { bm, call, folder, makeRuntime } from './helpers/env';

const px = (r: number, g: number, b: number, a = 255, n = 64) => Uint8ClampedArray.from(Array.from({ length: n }, () => [r, g, b, a]).flat());

describe('paleta dos espaços reservados', () => {
  it('cor dominante do ícone: vermelho ≈ 0°, verde ≈ 120°, azul ≈ 220°; cinza/transparente → sem cor', () => {
    expect(Math.min(dominantTone(px(220, 30, 30))!.h, 360 - dominantTone(px(220, 30, 30))!.h)).toBeLessThan(15);
    expect(Math.abs(dominantTone(px(30, 200, 40))!.h - 120)).toBeLessThan(20);
    expect(Math.abs(dominantTone(px(30, 90, 220))!.h - 220)).toBeLessThan(20);
    expect(dominantTone(px(128, 128, 128))).toBeNull();
    expect(dominantTone(px(255, 0, 0, 0))).toBeNull();
    expect(dominantTone(px(255, 255, 255))).toBeNull();
  });
  it('usa a cor que mais pesa, não a média', () => {
    const mixed = Uint8ClampedArray.from([...px(220, 30, 30, 255, 10), ...px(30, 90, 220, 255, 50)]);
    expect(Math.abs(dominantTone(mixed)!.h - 220)).toBeLessThan(20);
  });
  it('matiz de reserva é estável por texto; gradiente muda com o tema e mantém a família de cor', () => {
    expect(hueOf('github.com')).toBe(hueOf('github.com')); expect(hueOf('a.com')).not.toBe(hueOf('b.org'));
    const t = fallbackTone('x.com'); expect(t.h).toBeGreaterThanOrEqual(0); expect(t.h).toBeLessThan(360);
    const d = gradientFor({ h: 200, s: 0.8 }, true), l = gradientFor({ h: 200, s: 0.8 }, false);
    expect(d).toMatch(/^linear-gradient\(135deg, hsl\(200 \d+% 24%\), hsl\(228 \d+% 34%\)\)$/); expect(l).toContain('84%'); expect(d).not.toBe(l);
  });
});

describe('opções do modo miniatura', () => {
  it('cardsPerRow (0–8, padrão 0) e folderPreviews (padrão ligado) são validadas', () => {
    expect(DEFAULT_SETTINGS.manager.cardsPerRow).toBe(0); expect(DEFAULT_SETTINGS.manager.folderPreviews).toBe(true);
    expect(sanitizeSettings({ manager: { cardsPerRow: 5, folderPreviews: false } }).manager).toMatchObject({ cardsPerRow: 5, folderPreviews: false });
    expect(sanitizeSettings({ manager: { cardsPerRow: 99 } }).manager.cardsPerRow).toBe(0);
    expect(sanitizeSettings({ manager: { cardsPerRow: 'x', folderPreviews: 'sim' } }).manager).toMatchObject({ cardsPerRow: 0, folderPreviews: true });
  });
});

describe('prévia das pastas', () => {
  const html = '<html><head><meta property="og:image" content="/i.png"></head></html>';
  const enc = vi.fn(async (b: Blob) => ({ blob: new Blob([new Uint8Array(Math.min(50, b.size))], { type: 'image/webp' }), width: 320, height: 200 }));
  const fetcher = (async (u: string) => (u.endsWith('.png') ? new Response(new Uint8Array(200).fill(7), { status: 200, headers: { 'content-type': 'image/png' } }) : new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }))) as Fetcher;
  const TREE = [folder('0', '', [folder('1', 'Barra', [
    folder('p', 'Cheia', [bm('a', 'A', 'https://a.com/'), bm('b', 'B', 'https://b.com/'), bm('c', 'C', 'https://c.com/'), bm('d', 'D', 'https://d.com/'), bm('e', 'E', 'https://e.com/'), folder('inner', 'Interna', [bm('z', 'Z', 'https://z.com/')])]),
    folder('so', 'SoPastas', [folder('so2', 'Filha', [bm('y', 'Y', 'https://y.com/')])]),
    folder('vz', 'Vazia'),
  ]), folder('2', 'Outros')])];
  const fid = async (rt: Parameters<typeof call>[0], name: string) => { const w = (n: FolderNode[]): FolderNode | undefined => { for (const x of n) { if (x.name === name) return x; const r = w(x.children); if (r) return r; } }; return w(await call<FolderNode[]>(rt, 'folders.tree'))!.id; };

  it('até 4 favoritos diretos, os com miniatura primeiro; pasta só com subpastas usa as subpastas; vazia fica de fora (ícone)', async () => {
    const { rt } = await makeRuntime({ tree: TREE, fetcher, encoder: enc });
    const [cheia, so, vz, inner] = await Promise.all(['Cheia', 'SoPastas', 'Vazia', 'Interna'].map((n) => fid(rt, n)));
    let r = await call<Record<string, Array<{ url: string; thumb?: string }>>>(rt, 'thumbs.folderPreviews', [cheia, so, vz, inner]);
    expect(r[cheia]).toHaveLength(4); expect(r[cheia].every((x) => !x.thumb)).toBe(true);
    expect(r[so]).toEqual([{ url: 'https://y.com/' }]); /* só subpastas: usa a miniatura de cada subpasta (1 nível) */ expect(r[vz]).toBeUndefined(); expect(r[inner]).toHaveLength(1);
    // só “D” e “E” ganham miniatura → vêm primeiro
    await call(rt, 'thumbs.start', { urls: ['https://d.com/', 'https://e.com/'], mode: 'og', redo: 'missing' });
    for (let i = 0; i < 300; i++) { const s = await call<ThumbJob>(rt, 'thumbs.jobStatus'); if (!s.running && s.startedAt) break; await new Promise((x) => setTimeout(x, 10)); }
    r = await call(rt, 'thumbs.folderPreviews', [cheia]);
    expect(r[cheia]).toHaveLength(4);
    expect(r[cheia].slice(0, 2).map((x) => x.url).sort()).toEqual(['https://d.com/', 'https://e.com/']); expect(r[cheia].slice(0, 2).every((x) => x.thumb?.startsWith('data:'))).toBe(true);
    expect(r[cheia].slice(2).every((x) => !x.thumb)).toBe(true);
  });
});
