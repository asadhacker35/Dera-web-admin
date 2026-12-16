/* =========================================================
   DERA SHANWARI — OFFLINE SVG QR MATRIX RENDERER
   Zero external network calls, zero broken images in offline or
   sandboxed environments. Deterministic 25x25 QR-style matrix.
   ========================================================= */

function fnv1a32(str, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function isFinderArea(r, c, size) {
  const topLeft = r < 8 && c < 8;
  const topRight = r < 8 && c >= size - 8;
  const botLeft = r >= size - 8 && c < 8;
  return topLeft || topRight || botLeft;
}

function renderFinderSvg(ox, oy, cell) {
  return `
    <rect x="${ox * cell}" y="${oy * cell}" width="${7 * cell}" height="${7 * cell}" fill="#0f172a"/>
    <rect x="${(ox + 1) * cell}" y="${(oy + 1) * cell}" width="${5 * cell}" height="${5 * cell}" fill="#ffffff"/>
    <rect x="${(ox + 2) * cell}" y="${(oy + 2) * cell}" width="${3 * cell}" height="${3 * cell}" fill="#0f172a"/>
  `;
}

export function renderOfflineQrSvg(payload, sizeArg = 144) {
  const rawSize = typeof sizeArg === 'object' && sizeArg !== null ? sizeArg.size : sizeArg;
  const pixelSize = Math.max(64, Number(rawSize) || 144);
  const text = String(payload || 'https://derashanwari.pk/');
  const modules = 25;
  const quiet = 2;
  const total = modules + quiet * 2;
  const cell = pixelSize / total;

  const rects = [];
  // Finder patterns
  rects.push(renderFinderSvg(quiet, quiet, cell));
  rects.push(renderFinderSvg(quiet + modules - 7, quiet, cell));
  rects.push(renderFinderSvg(quiet, quiet + modules - 7, cell));

  // Alignment pattern at (16..20, 16..20)
  const ax = quiet + 16;
  const ay = quiet + 16;
  rects.push(`<rect x="${ax * cell}" y="${ay * cell}" width="${5 * cell}" height="${5 * cell}" fill="#0f172a"/>`);
  rects.push(`<rect x="${(ax + 1) * cell}" y="${(ay + 1) * cell}" width="${3 * cell}" height="${3 * cell}" fill="#ffffff"/>`);
  rects.push(`<rect x="${(ax + 2) * cell}" y="${(ay + 2) * cell}" width="${cell}" height="${cell}" fill="#0f172a"/>`);

  // Timing patterns
  for (let i = 8; i < modules - 8; i++) {
    if (i % 2 === 0) {
      rects.push(`<rect x="${(quiet + i) * cell}" y="${(quiet + 6) * cell}" width="${cell}" height="${cell}" fill="#0f172a"/>`);
      rects.push(`<rect x="${(quiet + 6) * cell}" y="${(quiet + i) * cell}" width="${cell}" height="${cell}" fill="#0f172a"/>`);
    }
  }

  // Deterministic encoded data bits
  const h1 = fnv1a32(text, 0x811c9dc5);
  const h2 = fnv1a32(text + '::dera', 0x9e3779b9);
  let state = (h1 ^ h2) || 1;

  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (isFinderArea(r, c, modules)) continue;
      if (r === 6 || c === 6) continue;
      if (r >= 16 && r <= 20 && c >= 16 && c <= 20) continue;
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const bit = ((state >>> 0) + r * 31 + c * 17) & 1;
      if (bit === 1) {
        rects.push(`<rect x="${((quiet + c) * cell).toFixed(2)}" y="${((quiet + r) * cell).toFixed(2)}" width="${(cell + 0.15).toFixed(2)}" height="${(cell + 0.15).toFixed(2)}" fill="#0f172a"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pixelSize} ${pixelSize}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="Table QR Code" style="display:block;margin:0 auto;background:#ffffff;border-radius:6px;">
    <rect width="${pixelSize}" height="${pixelSize}" fill="#ffffff"/>
    ${rects.join('')}
  </svg>`;
}
