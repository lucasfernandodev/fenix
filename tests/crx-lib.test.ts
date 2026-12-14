import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
// @ts-expect-error módulo .mjs sem tipos
import { crxFileName, crxUrl, extensionId, idFromManifestKey, publicDerFromPem, updatesXml, updateUrl } from '../scripts/crx-lib.mjs';
import manifest from '../public/manifest.json';

describe('empacotamento .crx', () => {
  it('o ID vem do SHA-256 da chave pública (a-p) e é o mesmo pelo PEM e pelo `key` do manifest', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    const der = publicDerFromPem(pem) as Buffer;
    const id = extensionId(der) as string;
    expect(id).toMatch(/^[a-p]{32}$/);
    expect(idFromManifestKey(der.toString('base64'))).toBe(id);
  });
  it('o manifest do projeto fixa o ID publicado e aponta o update_url para o Pages', () => {
    expect(idFromManifestKey(manifest.key)).toBe('cahffchccjepnajcaainejcdfiopigbn');
    expect(manifest.update_url).toBe(updateUrl());
    expect(updateUrl()).toBe('https://lucasfernandodev.github.io/fenix/updates/updates.xml');
  });
  it('updates.xml: protocolo 2.0, appid, versão e codebase do .crx com a versão no nome', () => {
    const xml = updatesXml({ appid: 'a'.repeat(32), version: '1.2.3', codebase: crxUrl('1.2.3') }) as string;
    expect(xml).toContain("<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>");
    expect(xml).toContain(`<app appid='${'a'.repeat(32)}'>`);
    expect(xml).toContain("codebase='https://lucasfernandodev.github.io/fenix/updates/fenix-1.2.3.crx' version='1.2.3'");
    expect(crxFileName('1.2.3')).toBe('fenix-1.2.3.crx');
  });
});
