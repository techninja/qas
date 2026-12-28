/**
 * In-page WebP encoder for the Thumbnail_Script.
 * Evaluated via `page.evaluate`; receives a PNG data URL from a screenshot
 * and returns a WebP data URL within the byte limit.
 * No browser, no I/O — pure function serialised into the page.
 * @module scripts/labs/thumbEncode
 */

/** Thumbnail dimensions (px). */
export const THUMB_W = 400;
export const THUMB_H = 250;

/** Byte limits. */
export const THUMB_MAX_BYTES = 40 * 1024;

/** Starting quality and step for the quality ladder. */
const Q_START = 0.82;
const Q_STEP = 0.08;

/**
 * Encode a PNG data URL to a WebP data URL within `maxBytes`.
 * Runs inside the page via `page.evaluate(encodeThumb, { pngUrl, maxBytes })`.
 * @param {{ pngUrl: string, w: number, h: number, maxBytes: number }} args
 * @returns {Promise<{ dataUrl: string, bytes: number, quality: number }>}
 */
export async function encodeThumb({ pngUrl, w, h, maxBytes }) {
  const img = await createImageBitmap(await (await fetch(pngUrl)).blob());
  const canvas = Object.assign(document.createElement('canvas'), {
    width: w,
    height: h,
  });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  let q = 0.82;
  const step = 0.08;
  let dataUrl = '';
  while (q > 0.05) {
    dataUrl = canvas.toDataURL('image/webp', q);
    const bytes = Math.ceil(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);
    if (bytes <= maxBytes) return { dataUrl, bytes, quality: q };
    q -= step;
  }
  dataUrl = canvas.toDataURL('image/webp', 0.05);
  const bytes = Math.ceil(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);
  return { dataUrl, bytes, quality: 0.05 };
}

// Expose constants for the serialised call
encodeThumb._Q_START = Q_START;
encodeThumb._Q_STEP = Q_STEP;
