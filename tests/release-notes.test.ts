import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error módulo .mjs sem tipos
import { loadChangelog, renderNotes } from '../scripts/release-notes.mjs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

describe('notas da release (a partir do changelog existente)', () => {
  it('a versão de package.json, do manifesto e do app é a mesma e tem entrada no changelog', async () => {
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as { version: string };
    expect(manifest.version).toBe(pkg.version);
    expect(readFileSync('src/core/constants.ts', 'utf8')).toContain(`APP_VERSION = '${pkg.version}'`);
    const log = await loadChangelog();
    expect(log[0].version).toBe(pkg.version); // a entrada mais nova é a que será publicada
    expect(() => renderNotes(log, pkg.version, '2026-01-02')).not.toThrow();
  });
  it('extrai só a versão pedida, usa a data da publicação, inclui verificações e link dos testes manuais', async () => {
    const log = await loadChangelog();
    const old = log[log.length - 1].version;
    const md: string = renderNotes(log, old, '2030-05-06', '- Testes: 1 passaram', 'dono/repo');
    expect(md).toContain(`## Fenix ${old} — 2030-05-06`);
    expect(md).toContain('### Verificações do processo de publicação\n- Testes: 1 passaram');
    expect(md).toContain('https://github.com/dono/repo/blob/v' + old + '/docs/TESTES-MANUAIS.md');
    for (const other of log.filter((e: { version: string }) => e.version !== old)) expect(md).not.toContain(`## Fenix ${other.version}`);
  });
  it('sem entrada no changelog, falha (nunca publica release sem notas)', async () => {
    expect(() => renderNotes([], '9.9.9', '2026-01-02')).toThrow(/não tem entrada/);
  });
});
