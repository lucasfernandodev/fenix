/**
 * Recursos: endereços que levam direto a um arquivo (imagem, vídeo, PDF, CSS, JS…) e não a uma página.
 * Identificação por TRÊS sinais: extensão na URL, `Content-Type` e `Content-Disposition`.
 */
export type ResourceKind = 'image' | 'video' | 'audio' | 'script' | 'style' | 'font' | 'pdf' | 'archive' | 'document' | 'data' | 'other';
export type ResourceSource = 'url' | 'content-type' | 'content-disposition';
export interface ResourceHit { kind: ResourceKind; source: ResourceSource }

const EXT: Record<string, ResourceKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', avif: 'image', bmp: 'image', ico: 'image', tif: 'image', tiff: 'image',
  mp4: 'video', webm: 'video', mkv: 'video', mov: 'video', avi: 'video', m3u8: 'video', m4v: 'video',
  mp3: 'audio', wav: 'audio', ogg: 'audio', flac: 'audio', m4a: 'audio', aac: 'audio', opus: 'audio',
  js: 'script', mjs: 'script', css: 'style', woff: 'font', woff2: 'font', ttf: 'font', otf: 'font', eot: 'font',
  pdf: 'pdf', zip: 'archive', rar: 'archive', '7z': 'archive', gz: 'archive', tar: 'archive', tgz: 'archive',
  doc: 'document', docx: 'document', xls: 'document', xlsx: 'document', ppt: 'document', pptx: 'document', odt: 'document', epub: 'document', txt: 'document',
  json: 'data', xml: 'data', csv: 'data',
};

const extOf = (name: string): ResourceKind | null => { const m = /\.([a-z0-9]{1,5})$/i.exec(name.trim()); return m ? EXT[m[1].toLowerCase()] ?? null : null; };

export function resourceKindByUrl(url: string): ResourceKind | null {
  let path: string; try { path = decodeURIComponent(new URL(url).pathname); } catch { return null; }
  return extOf(path);
}

const mediaType = (ct: string | null | undefined): string => (ct ?? '').split(';')[0].trim().toLowerCase();
/** Página de verdade (HTML): nunca é recurso, mesmo que a URL termine em “.pdf” (ex.: login no lugar do arquivo). */
export const isPageType = (ct: string | null | undefined): boolean => { const t = mediaType(ct); return t === 'text/html' || t === 'application/xhtml+xml'; };

export function resourceKindByContentType(ct: string | null | undefined): ResourceKind | null {
  const t = mediaType(ct);
  if (!t || isPageType(t)) return null;
  if (t.startsWith('image/')) return 'image'; if (t.startsWith('video/')) return 'video'; if (t.startsWith('audio/')) return 'audio';
  if (t.startsWith('font/') || t === 'application/font-woff') return 'font';
  if (t === 'text/css') return 'style'; if (t.includes('javascript') || t === 'application/ecmascript') return 'script'; if (t === 'application/pdf') return 'pdf';
  if (t === 'application/zip' || t.includes('x-rar') || t.includes('gzip') || t.includes('x-7z') || t === 'application/x-tar') return 'archive';
  if (t === 'application/json' || t === 'text/csv' || t === 'application/xml' || t === 'text/xml') return 'data';
  if (t.includes('officedocument') || t === 'application/msword' || t === 'application/epub+zip' || t === 'application/vnd.ms-excel' || t === 'application/vnd.ms-powerpoint') return 'document';
  return null; // text/plain, application/octet-stream…: ambíguo, não prova nada sozinho
}

/** `attachment; filename="a.pdf"` / `filename*=UTF-8''a%20b.pdf`. `attachment` = a resposta é um download. */
export function parseDisposition(h: string | null | undefined): { attachment: boolean; filename?: string } | null {
  const v = (h ?? '').trim(); if (!v) return null;
  const attachment = /^\s*attachment\b/i.test(v);
  let filename: string | undefined;
  const star = /filename\*\s*=\s*(?:[\w-]+'[\w-]*')?("?)([^;"]+)\1/i.exec(v);
  if (star) { try { filename = decodeURIComponent(star[2]); } catch { filename = star[2]; } }
  if (!filename) { const m = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(v); if (m) filename = (m[1] ?? m[2] ?? '').trim(); }
  return { attachment, filename: filename || undefined };
}

export interface ResourceHeaders { contentType?: string | null; contentDisposition?: string | null }
/**
 * Decide se o endereço é um recurso. `headers` ausente = a requisição não deu resposta legível.
 * Regras (segurança antes de cobertura):
 *  1. servidor diz “página HTML” e não manda como download → NÃO é recurso, vença quem vencer a extensão;
 *  2. `Content-Disposition` com arquivo (nome com extensão conhecida ou `attachment`) → recurso;
 *  3. `Content-Type` de arquivo → recurso;
 *  4. extensão da URL (também quando não houve resposta legível) → recurso;
 *  5. nada disso → não é recurso (continua documento).
 */
export function detectResource(url: string, headers?: ResourceHeaders | null): ResourceHit | null {
  const disp = parseDisposition(headers?.contentDisposition);
  if (isPageType(headers?.contentType) && !disp?.attachment) return null;
  if (disp?.filename) { const k = extOf(disp.filename); if (k) return { kind: k, source: 'content-disposition' }; }
  const byCt = resourceKindByContentType(headers?.contentType);
  if (byCt) return { kind: byCt, source: 'content-type' };
  if (disp?.attachment) return { kind: resourceKindByUrl(url) ?? 'other', source: 'content-disposition' };
  const byUrl = resourceKindByUrl(url);
  return byUrl ? { kind: byUrl, source: 'url' } : null;
}

export const RESOURCE_LABEL: Record<ResourceKind, string> = { image: 'Imagens', video: 'Vídeos', audio: 'Áudios', pdf: 'PDFs', document: 'Documentos', style: 'CSS', script: 'JS', font: 'Fontes', archive: 'Compactados', data: 'Dados', other: 'Outros' };
/** Ordem das categorias na tela Recursos. */
export const RESOURCE_ORDER: readonly ResourceKind[] = ['image', 'video', 'audio', 'pdf', 'document', 'style', 'script', 'font', 'archive', 'data', 'other'];
export const isResourceKind = (k: unknown): k is ResourceKind => typeof k === 'string' && (RESOURCE_ORDER as readonly string[]).includes(k);
