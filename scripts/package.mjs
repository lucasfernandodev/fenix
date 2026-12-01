// Gera fenix-extension.zip (build) e fenix-source.zip (fonte, sem node_modules/dist). Rodar via `npm run package`.
import { execSync } from 'node:child_process';
import { cpSync, rmSync, existsSync, mkdirSync } from 'node:fs';
const sh = (c) => execSync(c, { stdio: 'inherit' });
if (!existsSync('dist/manifest.json')) throw new Error('dist/ não existe: rode o build.');
rmSync('pkg', { recursive: true, force: true });
mkdirSync('pkg', { recursive: true });
cpSync('dist', 'pkg/fenix', { recursive: true });
rmSync('fenix-extension.zip', { force: true });
sh('cd pkg && zip -qr ../fenix-extension.zip fenix');
rmSync('pkg', { recursive: true, force: true });
rmSync('fenix-source.zip', { force: true });
sh("zip -qr fenix-source.zip . -x 'node_modules/*' 'dist/*' '*.zip' 'pkg/*' '.git/*'");
console.log('Gerado: fenix-extension.zip e fenix-source.zip');
