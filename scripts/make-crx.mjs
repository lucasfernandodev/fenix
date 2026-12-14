// Gera o .crx assinado e o updates.xml. Uso (na Action, depois de `npm run build`):
//   FENIX_CRX_KEY="$(cat fenix-key.pem)" node scripts/make-crx.mjs [pastaDeSaida=crx-out]
// Falha se a chave não for a do `key` do manifest (evita publicar um .crx com outro ID).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PAGES_BASE, crxFileName, crxUrl, extensionId, idFromManifestKey, publicDerFromPem, updatesXml } from './crx-lib.mjs';

const DIST = process.env.FENIX_DIST || 'dist'; // só os testes mudam FENIX_DIST / FENIX_PAGES_BASE
const BASE = process.env.FENIX_PAGES_BASE || PAGES_BASE;
const pem = process.env.FENIX_CRX_KEY;
if (!pem || !pem.includes('PRIVATE KEY')) throw new Error('FENIX_CRX_KEY ausente (secret do repositório com o .pem).');
const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8'));
if (!manifest.key) throw new Error(`${DIST}/manifest.json sem \`key\`.`);
const id = extensionId(publicDerFromPem(pem));
if (id !== idFromManifestKey(manifest.key)) throw new Error(`A chave do secret gera o ID ${id}, mas o manifest fixa ${idFromManifestKey(manifest.key)}. Abortado.`);
if (!manifest.update_url) throw new Error(`${DIST}/manifest.json sem \`update_url\`.`);

const out = process.argv[2] || 'crx-out';
mkdirSync(out, { recursive: true });
const crx = join(out, crxFileName(manifest.version));
const tmp = mkdtempSync(join(tmpdir(), 'fenix-key-'));
const keyPath = join(tmp, 'key.pem');
try {
  writeFileSync(keyPath, pem.endsWith('\n') ? pem : pem + '\n', { mode: 0o600 });
  execFileSync('npx', ['--no-install', 'crx3', '-p', keyPath, '-o', crx, '--', DIST], { stdio: 'inherit' });
} finally { rmSync(tmp, { recursive: true, force: true }); }
if (!existsSync(crx)) throw new Error('crx3 não gerou o arquivo.');
writeFileSync(join(out, 'updates.xml'), updatesXml({ appid: id, version: manifest.version, codebase: crxUrl(manifest.version, BASE) }));
console.log(`CRX ${crx} (ID ${id}, versão ${manifest.version})`);
console.log(readdirSync(out).join(' '));
