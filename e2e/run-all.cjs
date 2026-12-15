// Suíte e2e essencial (Chromium real), em paralelo: cada spec tem a própria cópia da extensão e o próprio perfil.
// Uso: npm run build && NODE_PATH=$(npm root -g) node e2e/run-all.cjs [nome-parcial ...]   (ex.: popup thumbs)
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const path = require('node:path');
const only = process.argv.slice(2);
const specs = fs.readdirSync(path.join(__dirname, 'specs')).filter((f) => f.endsWith('.cjs')).filter((f) => !only.length || only.some((o) => f.includes(o))).sort();
const run = (f) => new Promise((resolve) => {
  const t = Date.now(); let text = '';
  const p = spawn('node', [path.join(__dirname, 'specs', f)], { cwd: path.join(__dirname, '..'), env: process.env });
  const timer = setTimeout(() => p.kill('SIGKILL'), 240_000);
  p.stdout.on('data', (d) => (text += d)); p.stderr.on('data', (d) => (text += d));
  p.on('close', (code, sig) => { clearTimeout(timer); resolve({ f, ok: code === 0, ms: Date.now() - t, text, why: code === 0 ? '' : `saída ${code}${sig ? ' (' + sig + ')' : ''}` }); });
});
(async () => {
  const t0 = Date.now();
  // no máximo E2E_JOBS specs ao mesmo tempo (padrão 6): com 20 specs em máquinas de 2 CPUs, tudo junto estoura os tempos de espera
  const jobs = Math.max(1, Number(process.env.E2E_JOBS) || 6); const res = new Array(specs.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, specs.length) }, async () => { while (next < specs.length) { const i = next++; res[i] = await run(specs[i]); } }));
  for (const r of res) { console.log(`${r.ok ? '✓' : '✗'} ${r.f} (${(r.ms / 1000).toFixed(0)} s)${r.why ? ' — ' + r.why : ''}`); if (!r.ok) console.log(r.text.split('\n').slice(-10).join('\n')); }
  const bad = res.filter((r) => !r.ok); console.log(`\n${res.length - bad.length}/${res.length} passaram em ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad.length ? 1 : 0);
})();
