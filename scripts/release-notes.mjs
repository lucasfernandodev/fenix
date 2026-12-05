// Notas da release a partir do changelog que já existe (src/core/changelog.ts). NÃO gera changelog novo.
// Uso: node scripts/release-notes.mjs <versão> <data AAAA-MM-DD> [arquivo-de-verificações.md] [repo dono/nome] > release-notes.md
// Falha (exit 1) se a versão não tiver entrada no changelog: assim nunca sai release sem notas.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

export async function loadChangelog(file = 'src/core/changelog.ts') {
  const js = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return (await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))).CHANGELOG;
}

const SECTIONS = [['added', 'Novidades'], ['improved', 'Melhorias'], ['fixed', 'Correções']];
export function renderNotes(changelog, version, date, checks = '', repo = '') {
  const e = changelog.find((x) => x.version === version);
  if (!e) throw new Error(`O changelog (src/core/changelog.ts) não tem entrada para a versão ${version}.`);
  const out = [`## Fenix ${version} — ${date}`];
  for (const [k, title] of SECTIONS) if (e[k]?.length) out.push('', `### ${title}`, ...e[k].map((i) => `- ${i}`));
  if (checks.trim()) out.push('', '### Verificações do processo de publicação', checks.trim());
  const link = repo ? `[docs/TESTES-MANUAIS.md](https://github.com/${repo}/blob/v${version}/docs/TESTES-MANUAIS.md)` : '`docs/TESTES-MANUAIS.md`';
  out.push('', '### Testes manuais', `O que ainda precisa de validação manual (e o que NÃO foi verificado) nesta versão está em ${link}.`);
  return out.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [version, date, checksFile, repo] = process.argv.slice(2);
  if (!version || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) { console.error('Uso: release-notes.mjs <versão> <AAAA-MM-DD> [verificações.md] [repo]'); process.exit(2); }
  try { process.stdout.write(renderNotes(await loadChangelog(), version, date, checksFile ? readFileSync(checksFile, 'utf8') : '', repo)); }
  catch (err) { console.error(err.message); process.exit(1); }
}
