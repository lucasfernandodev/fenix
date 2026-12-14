// Funções puras do empacotamento .crx (testadas em tests/crx-lib.test.ts).
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto';

export const PAGES_BASE = 'https://lucasfernandodev.github.io/fenix';

/** DER (SPKI) da chave pública a partir de uma chave privada PEM. */
export const publicDerFromPem = (pem) => createPublicKey(createPrivateKey(pem)).export({ type: 'spki', format: 'der' });

/** ID da extensão: 32 primeiros hex do SHA-256 da chave pública, com 0-9a-f trocados por a-p. */
export const extensionId = (publicDer) => createHash('sha256').update(publicDer).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

/** Mesmo ID, a partir do campo `key` (base64) do manifest. */
export const idFromManifestKey = (b64) => extensionId(Buffer.from(b64, 'base64'));

/** Manifesto de atualização (protocolo 2.0 do Chrome). */
export const updatesXml = ({ appid, version, codebase }) =>
  `<?xml version='1.0' encoding='UTF-8'?>\n<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>\n  <app appid='${appid}'>\n    <updatecheck codebase='${codebase}' version='${version}'/>\n  </app>\n</gupdate>\n`;

export const crxFileName = (version) => `fenix-${version}.crx`;
export const crxUrl = (version, base = PAGES_BASE) => `${base}/updates/${crxFileName(version)}`;
export const updateUrl = (base = PAGES_BASE) => `${base}/updates/updates.xml`;
