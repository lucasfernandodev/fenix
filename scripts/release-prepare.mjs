// Prepara uma versão nova: sobe a versão nos 3 lugares e cria os esqueletos do changelog e do TESTES-MANUAIS.
// Uso: npm run release:prepare <versão> [título curto]      (não commita nem publica nada)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SEMVER = /^\d+\.\d+\.\d+$/;
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

/** Funções puras (testadas): cada uma recebe o texto do arquivo e devolve o novo texto. */
export const bumpJsonVersion = (text, v) => { if (!/"version": "[^"]+"/.test(text)) throw new Error('sem campo "version"'); return text.replace(/"version": "[^"]+"/, `"version": "${v}"`); };
export const bumpConstants = (text, v) => { if (!/APP_VERSION = '[^']+'/.test(text)) throw new Error('sem APP_VERSION'); return text.replace(/APP_VERSION = '[^']+'/, `APP_VERSION = '${v}'`); };
export const addChangelog = (text, v, date) => {
  if (text.includes(`version: '${v}'`)) throw new Error(`o changelog já tem a versão ${v}`);
  const marker = 'export const CHANGELOG: ChangelogEntry[] = [\n';
  if (!text.includes(marker)) throw new Error('marcador do changelog não encontrado');
  return text.replace(marker, `${marker}  {\n    version: '${v}', date: '${date}',\n    added: [],\n    improved: [\n      'TODO: descreva as mudanças desta versão.',\n    ],\n    fixed: [],\n  },\n`);
};
export const addManualTests = (text, v, title) => {
  if (text.includes(`## ${v} —`)) throw new Error(`TESTES-MANUAIS já tem a versão ${v}`);
  return text.replace(/\s*$/, '\n') + `\n## ${v} — ${title}\n\n- [ ] TODO: itens que só dá para validar à mão nesta versão.\n\n**NÃO verificado nesta versão:**\n\n- TODO\n`;
};

function main() {
  const [v, ...rest] = process.argv.slice(2); const title = rest.join(' ') || 'TODO título';
  if (!v || !SEMVER.test(v)) { console.error('Uso: npm run release:prepare <MAJOR.MINOR.PATCH> [título]'); process.exit(1); }
  const cur = JSON.parse(readFileSync('package.json', 'utf8')).version;
  if (cmp(v, cur) <= 0) { console.error(`A versão ${v} precisa ser maior que a atual (${cur}).`); process.exit(1); }
  const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const edit = (f, fn) => writeFileSync(f, fn(readFileSync(f, 'utf8')));
  edit('package.json', (t) => bumpJsonVersion(t, v)); edit('public/manifest.json', (t) => bumpJsonVersion(t, v)); edit('src/core/constants.ts', (t) => bumpConstants(t, v));
  edit('src/core/changelog.ts', (t) => addChangelog(t, v, date)); edit('docs/TESTES-MANUAIS.md', (t) => addManualTests(t, v, title));
  console.log(`Versão ${cur} → ${v} (${date}). Falta: preencher os TODO em src/core/changelog.ts e docs/TESTES-MANUAIS.md, e rodar npm run package.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
