// Suíte e2e em Chromium real: roda cada fase e falha se o script sair com erro, lançar exceção ou registrar erros de página.
// Uso: npm run build && NODE_PATH=$(npm root -g) node e2e/run-all.cjs [f8 f9 ...]
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const only = process.argv.slice(2);
const files = fs.readdirSync(__dirname).filter((f) => /^f\d.*\.cjs$/.test(f)).filter((f) => !only.length || only.some((o) => f.startsWith(o + '.') || f === o + '.cjs')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const results = [];
for (const f of files) {
  const t = Date.now();
  const r = spawnSync('node', [path.join(__dirname, f)], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 300_000, env: process.env });
  const text = `${r.stdout}\n${r.stderr}`;
  const problems = [];
  if (r.status !== 0) problems.push(`saída ${r.status}${r.signal ? ' (' + r.signal + ')' : ''}`);
  const m = text.match(/"errors": \[([^\]]*)\]/) || text.match(/pageerrors (\[.*\])/);
  if (m && /\S/.test(m[1].replace(/^\[|\]$/g, ''))) problems.push('erros de página: ' + m[0].slice(0, 200));
  results.push({ f, ok: problems.length === 0, ms: Date.now() - t, problems });
  console.log(`${problems.length ? '✗' : '✓'} ${f} (${((Date.now() - t) / 1000).toFixed(0)} s)${problems.length ? ' — ' + problems.join('; ') : ''}`);
  if (problems.length) console.log(text.split('\n').slice(-12).join('\n'));
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} passaram`);
process.exit(bad.length ? 1 : 0);
