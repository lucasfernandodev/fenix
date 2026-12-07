import { describe, expect, it } from 'vitest';
// @ts-expect-error script .mjs sem tipos
import { addChangelog, addManualTests, bumpConstants, bumpJsonVersion } from '../scripts/release-prepare.mjs';

describe('release:prepare', () => {
  it('sobe a versão nos arquivos e recusa texto sem o campo', () => {
    expect(bumpJsonVersion('{ "name":"x", "version": "0.1.0" }', '0.2.0')).toContain('"version": "0.2.0"');
    expect(bumpConstants("export const APP_VERSION = '0.1.0';", '0.2.0')).toBe("export const APP_VERSION = '0.2.0';");
    expect(() => bumpJsonVersion('{}', '1.0.0')).toThrow(); expect(() => bumpConstants('x', '1.0.0')).toThrow();
  });
  it('cria a entrada do changelog no topo e não duplica', () => {
    const src = "x\nexport const CHANGELOG: ChangelogEntry[] = [\n  {\n    version: '0.1.0', date: 'd',\n  },\n];\n";
    const out = addChangelog(src, '0.2.0', '2026-01-01'); expect(out.indexOf("'0.2.0'")).toBeLessThan(out.indexOf("'0.1.0'"));
    expect(() => addChangelog(out, '0.2.0', 'd')).toThrow();
  });
  it('acrescenta a seção em TESTES-MANUAIS com a lista “NÃO verificado”', () => {
    const out = addManualTests('# T\n', '0.2.0', 'Título'); expect(out).toContain('## 0.2.0 — Título'); expect(out).toContain('NÃO verificado');
    expect(() => addManualTests(out, '0.2.0', 'x')).toThrow();
  });
});
