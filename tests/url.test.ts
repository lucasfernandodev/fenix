import { describe, expect, it } from 'vitest';
import { getDomain, isPrivateHost, normalizeUrl, sanitizeUrl } from '@/core/utils/url';

describe('url', () => {
  it('só aceita http(s)', () => {
    expect(sanitizeUrl('https://a.com/x')).toBe('https://a.com/x');
    for (const u of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'chrome://settings', '', 'não é url']) expect(sanitizeUrl(u), u).toBeNull();
  });
  it('domínio sem www e em minúsculas', () => { expect(getDomain('https://WWW.GitHub.com/x')).toBe('github.com'); expect(getDomain('x')).toBe(''); });
  it('normaliza sem perder o que muda o conteúdo', () => {
    const n = normalizeUrl;
    expect(n('http://www.a.com/p/?utm_source=x&b=2&a=1#frag')).toBe(n('https://a.com/p?a=1&b=2'));
    expect(n('https://a.com/p?id=1')).not.toBe(n('https://a.com/p?id=2'));
    expect(n('https://a.com/')).toBe(n('https://a.com'));
    expect(n('https://a.com/a#x', { ignoreProtocol: true, ignoreWww: true, ignoreHash: false, ignoreTrackingParams: true })).not.toBe(n('https://a.com/a'));
  });
  it('detecta rede privada', () => {
    for (const u of ['http://localhost:3000', 'http://127.0.0.1', 'http://192.168.0.5', 'http://10.0.0.1', 'http://172.20.1.1', 'http://x.local']) expect(isPrivateHost(u), u).toBe(true);
    for (const u of ['https://example.com', 'http://8.8.8.8', 'http://172.32.0.1']) expect(isPrivateHost(u), u).toBe(false);
  });
});
