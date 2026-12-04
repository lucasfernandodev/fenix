/** Classificação de "assets" (arquivos que não são páginas) por extensão/URL e por Content-Type. */
export type AssetKind = 'image' | 'video' | 'audio' | 'script' | 'style' | 'font' | 'pdf' | 'archive' | 'document' | 'data';
const EXT: Record<string, AssetKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', avif: 'image', bmp: 'image', ico: 'image',
  mp4: 'video', webm: 'video', mkv: 'video', mov: 'video', avi: 'video', m3u8: 'video',
  mp3: 'audio', wav: 'audio', ogg: 'audio', flac: 'audio', m4a: 'audio', aac: 'audio',
  js: 'script', mjs: 'script', css: 'style', woff: 'font', woff2: 'font', ttf: 'font', otf: 'font', eot: 'font',
  pdf: 'pdf', zip: 'archive', rar: 'archive', '7z': 'archive', gz: 'archive', tar: 'archive',
  doc: 'document', docx: 'document', xls: 'document', xlsx: 'document', ppt: 'document', pptx: 'document', epub: 'document',
  json: 'data', xml: 'data', csv: 'data',
};
export function assetKindByUrl(url: string): AssetKind | null {
  let path: string; try { path = new URL(url).pathname.toLowerCase(); } catch { return null; }
  const m = /\.([a-z0-9]{1,5})$/.exec(path);
  return m ? EXT[m[1]] ?? null : null;
}
export function assetKindByContentType(ct: string | null | undefined): AssetKind | null {
  const t = (ct ?? '').split(';')[0].trim().toLowerCase();
  if (!t || t === 'text/html' || t === 'application/xhtml+xml') return null;
  if (t.startsWith('image/')) return 'image'; if (t.startsWith('video/')) return 'video'; if (t.startsWith('audio/')) return 'audio';
  if (t.startsWith('font/') || t === 'application/font-woff') return 'font';
  if (t === 'text/css') return 'style'; if (t.includes('javascript')) return 'script'; if (t === 'application/pdf') return 'pdf';
  if (t === 'application/zip' || t.includes('x-rar') || t.includes('gzip') || t.includes('x-7z')) return 'archive';
  if (t === 'application/json' || t.includes('xml') || t === 'text/csv') return 'data';
  if (t.includes('officedocument') || t === 'application/msword' || t === 'application/epub+zip') return 'document';
  return null;
}
export const ASSET_LABEL: Record<AssetKind, string> = { image: 'Imagem', video: 'Vídeo', audio: 'Áudio', script: 'Script', style: 'CSS', font: 'Fonte', pdf: 'PDF', archive: 'Compactado', document: 'Documento', data: 'Dados' };
