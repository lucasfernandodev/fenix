export interface EncodeOptions { width: number; height: number; quality: number }
export type Encoder = (blob: Blob, o: EncodeOptions) => Promise<{ blob: Blob; width: number; height: number }>;

/** Reduz e recorta (cobre o quadro) para WebP. Roda no service worker (OffscreenCanvas). */
export const browserEncoder: Encoder = async (blob, o) => {
  const bmp = await createImageBitmap(blob);
  try {
    if (bmp.width < 2 || bmp.height < 2) throw new Error('Imagem pequena demais.');
    const scale = Math.max(o.width / bmp.width, o.height / bmp.height);
    const w = bmp.width * scale, h = bmp.height * scale;
    const cv = new OffscreenCanvas(o.width, o.height); const g = cv.getContext('2d');
    if (!g) throw new Error('Sem canvas.');
    g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.drawImage(bmp, (o.width - w) / 2, (o.height - h) / 2, w, h);
    return { blob: await cv.convertToBlob({ type: 'image/webp', quality: o.quality }), width: o.width, height: o.height };
  } finally { bmp.close(); }
};
