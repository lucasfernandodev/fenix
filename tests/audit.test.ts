import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { APP_VERSION } from '@/core/constants';
import { CHANGELOG } from '@/core/changelog';

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const src = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));

describe('auditoria do código', () => {
  it('só database/db.ts usa indexedDB e deleteDatabase', () => {
    for (const f of src) {
      const t = readFileSync(f, 'utf8');
      if (f.endsWith(join('database', 'db.ts'))) continue;
      expect(/\bindexedDB\b/.test(t.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), f).toBe(false);
      expect(/deleteDatabase\(/.test(t.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')) && !f.endsWith(join('background', 'api', 'data.ts')), f).toBe(false);
    }
  });
  it('sem innerHTML, dangerouslySetInnerHTML, eval ou new Function', () => {
    for (const f of src) expect(/innerHTML|dangerouslySetInnerHTML|\beval\(|new Function\(/.test(readFileSync(f, 'utf8')), f).toBe(false);
  });
  it('componentes não tocam o banco nem chrome.* de dados', () => {
    for (const f of src.filter((x) => /(components|pages)/.test(x))) {
      const t = readFileSync(f, 'utf8');
      expect(/@\/database|chrome\.bookmarks|indexedDB/.test(t), f).toBe(false);
    }
  });
  it('a versão é a mesma em constants, package.json, manifest e changelog', () => {
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(APP_VERSION);
    expect(JSON.parse(readFileSync('public/manifest.json', 'utf8')).version).toBe(APP_VERSION);
    expect(CHANGELOG[0].version).toBe(APP_VERSION);
  });
  it('manifest: permissões sensíveis são opcionais', () => {
    const m = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    for (const p of ['tabs', 'history', 'topSites']) { expect(m.permissions).not.toContain(p); expect(m.optional_permissions).toContain(p); }
    expect(m.optional_host_permissions).toContain('<all_urls>');
    expect(m.permissions).toContain('unlimitedStorage');
    expect(m.manifest_version).toBe(3);
  });
});
