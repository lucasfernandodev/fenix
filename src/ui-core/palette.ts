/**
 * Cores dos espaços reservados das miniaturas (quando não há imagem): o fundo é gerado a partir das cores do
 * próprio ícone/emoji. Funções puras (testáveis); a amostragem de pixels fica no hook.
 */
export interface Tone { h: number; s: number }

/** Hash estável de texto → matiz 0–359 (usado quando não dá para ler as cores do ícone). */
export function hueOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h) % 360;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/**
 * Cor dominante de um ícone (pixels RGBA): histograma de matiz em 24 faixas, cada pixel pesa por saturação,
 * opacidade e por não estar quase preto/branco. Devolve `null` se o ícone for praticamente cinza/transparente.
 */
export function dominantTone(rgba: ArrayLike<number>): Tone | null {
  const bins = new Float64Array(24), sat = new Float64Array(24); let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255; if (a < 0.4) continue;
    const { h, s, l } = rgbToHsl(rgba[i], rgba[i + 1], rgba[i + 2]);
    const w = a * s * (1 - Math.abs(l - 0.5) * 1.6); if (w <= 0.02) continue;
    const b = Math.floor(h / 15) % 24; bins[b] += w; sat[b] += w * s; total += w;
  }
  if (total < 0.5) return null;
  let best = 0; for (let b = 1; b < 24; b++) if (bins[b] > bins[best]) best = b;
  // média circular simples entre a faixa vencedora e as vizinhas evita “saltos” entre faixas parecidas
  const prev = (best + 23) % 24, next = (best + 1) % 24; const w = bins[best] + bins[prev] + bins[next];
  const h = ((best + 0.5) * 15 * bins[best] + ((prev + 0.5) * 15 + (prev > best ? -360 : 0)) * bins[prev] + ((next + 0.5) * 15 + (next < best ? 360 : 0)) * bins[next]) / w;
  return { h: ((h % 360) + 360) % 360, s: Math.min(1, sat[best] / bins[best]) };
}

/** Gradiente do fundo: duas cores vizinhas no círculo cromático; claro/escuro conforme o tema. */
export function gradientFor(tone: Tone, dark = true): string {
  const s = Math.round(Math.max(35, Math.min(75, tone.s * 100 * 0.9 + 15)));
  const h1 = Math.round(tone.h), h2 = Math.round((tone.h + 28) % 360);
  return dark
    ? `linear-gradient(135deg, hsl(${h1} ${s}% 24%), hsl(${h2} ${s}% 34%))`
    : `linear-gradient(135deg, hsl(${h1} ${s}% 84%), hsl(${h2} ${s}% 74%))`;
}
export const fallbackTone = (seed: string): Tone => ({ h: hueOf(seed), s: 0.5 });
