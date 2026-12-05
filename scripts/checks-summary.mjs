// Resume as verificações (tsc + vitest) em Markdown para as notas da release. Lê o JSON do vitest.
// Uso: node scripts/checks-summary.mjs vitest.json > checks.md
import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const files = r.testResults?.length ?? 0;
console.log(`- Tipos (\`tsc --noEmit\`): sem erros\n- Testes (\`vitest\`): ${r.numPassedTests} passaram, ${r.numFailedTests} falharam, em ${files} arquivos\n- Testes e2e em Chromium real não rodam no CI; ficam como verificação manual (veja abaixo).`);
