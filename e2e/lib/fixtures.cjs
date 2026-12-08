// Servidor local de fixtures: páginas com og:image, imagens PNG de formatos diferentes e respostas HTTP de teste.
const http = require('node:http'); const zlib = require('node:zlib');
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (w, h, rgb) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0]; raw[o + 1] = (rgb[1] + x) & 255; raw[o + 2] = rgb[2]; } } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const IMAGES = { wide: png(900, 300, [200, 60, 90]), tall: png(200, 700, [40, 120, 200]), sq: png(400, 400, [60, 180, 90]) };

/** Rotas: /og<wide|tall|sq> (página com og:image), /<wide|tall|sq>.png, /ok (200), /gone (404), /redir (302 → /ok), /noog (200 sem imagem). `hits` conta pedidos por caminho. */
exports.startFixtures = async () => {
  const hits = {};
  const server = http.createServer((req, res) => {
    const u = req.url.split('?')[0]; hits[u] = (hits[u] || 0) + 1;
    const page = (b, code = 200) => { res.writeHead(code, { 'content-type': 'text/html' }); res.end(b); };
    const m = u.match(/^\/og(wide|tall|sq)$/); if (m) return page(`<html><head><title>Página ${m[1]}</title><meta property="og:image" content="/${m[1]}.png"></head><body>${m[1]}</body></html>`);
    const p = u.match(/^\/(wide|tall|sq)\.png$/); if (p) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(IMAGES[p[1]]); }
    if (u === '/ok' || u === '/noog') return page('<html><head><title>OK</title></head><body>ok</body></html>');
    if (u === '/slow') return void setTimeout(() => page('<html><head><title>Lento</title></head><body>lento</body></html>'), 4000);
    if (u === '/slowload') return page('<html><head><title>Carrega devagar</title></head><body style="background:#fc6">corpo na hora<img src="/slowimg" width="10" height="10"></body></html>'); // abre já; o evento load só vem com a imagem (4 s)
    if (u === '/slowimg') return void setTimeout(() => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(IMAGES.sq); }, 4000);
    if (u === '/gone') return page('<html><body>sumiu</body></html>', 404);
    if (u === '/redir') { res.writeHead(302, { location: '/ok' }); return res.end(); }
    res.writeHead(404); res.end('no');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, hits, close: () => server.close() };
};
