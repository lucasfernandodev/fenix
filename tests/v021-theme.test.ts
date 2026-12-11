import { describe, expect, it } from 'vitest';
import { contrastOn } from '@/ui-core/context';

const L = (hex: string) => { const h = hex.replace('#', ''); const c = [0, 2, 4].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a: string, b: string) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05);

describe('texto sobre o destaque (0.21.0)', () => {
  it('escolhe a cor com mais contraste para qualquer destaque', () => {
    for (const accent of ['#6ea8fe', '#ff8a3d', '#ffffff', '#000000', '#1d4ed8', '#7ee0a8', '#c5342a', '#abc']) {
      const full = accent.length === 4 ? '#' + accent.slice(1).split('').map((c) => c + c).join('') : accent;
      const pick = contrastOn(accent); const other = pick === '#ffffff' ? '#0b1220' : '#ffffff';
      expect(ratio(full, pick)).toBeGreaterThanOrEqual(ratio(full, other));
    }
    expect(ratio('#6ea8fe', contrastOn('#6ea8fe'))).toBeGreaterThan(4.5);
  });
  it('valor inválido não quebra', () => { expect(contrastOn('azul')).toBe('#0b1220'); });
});
