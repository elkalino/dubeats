// Dubeats – Cover verkleinern, Farben bestimmen und Ersatz-Cover zeichnen
import * as db from './db.js';

const thumbs = new Map(); // coverId -> { url, color }
const large = new Map();  // coverId -> Blob-URL (nur die letzten paar)

function hashBytes(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return (h >>> 0).toString(16) + '-' + bytes.length;
}
function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild unlesbar'));
    img.src = url;
  });
}

function drawSquare(img, size) {
  const w = img.naturalWidth || size;
  const h = img.naturalHeight || size;
  const side = Math.min(w, h);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  return c;
}
const toJpeg = async (canvas, q) => {
  const blob = await new Promise((res, rej) =>
    canvas.toBlob(b => (b ? res(b) : rej(new Error('Bild nicht speicherbar'))), 'image/jpeg', q));
  return blob.arrayBuffer();
};

/** Durchschnittsfarbe, kräftige Bildpunkte zählen mehr. */
function averageColor(img) {
  const d = drawSquare(img, 24).getContext('2d').getImageData(0, 0, 24, 24).data;
  let r = 0, g = 0, b = 0, sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const w = 8 + Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; sum += w;
  }
  return [r, g, b].map(v => Math.round(v / sum));
}

/** Verarbeitet ein eingebettetes Cover. Unlesbare Bilder ergeben null (dann Ersatz-Cover). */
export async function processCover(bytes) {
  const id = hashBytes(bytes);
  if (thumbs.has(id)) return { id, existing: true };
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const img = await loadImage(url);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) return null;
    return {
      id,
      color: averageColor(img),
      large: await toJpeg(drawSquare(img, Math.min(900, side)), 0.86),
      small: await toJpeg(drawSquare(img, Math.min(320, side)), 0.82),
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function registerThumb(rec) {
  if (thumbs.has(rec.id)) return;
  thumbs.set(rec.id, { url: URL.createObjectURL(new Blob([rec.data], { type: 'image/jpeg' })), color: rec.color });
}
export async function loadThumbs() {
  for (const rec of await db.getAll('thumbs')) registerThumb(rec);
}
export function forgetCover(id) {
  const t = thumbs.get(id);
  if (t) URL.revokeObjectURL(t.url);
  thumbs.delete(id);
  if (large.has(id)) URL.revokeObjectURL(large.get(id));
  large.delete(id);
}

/* ---------- Ersatz-Cover: Klangbalken vor einem Kreis ---------- */

const PALETTES = [ // Hintergrund, Kreis, Balken
  ['#1a1012', '#ff3b47', '#f7f1f0'], ['#c4152a', '#160507', '#ffd9d4'],
  ['#5c0a17', '#ff6a5e', '#ffe6e1'], ['#f1e4e0', '#d81e33', '#1a0c0e'],
  ['#2b2123', '#8f1022', '#ff8a80'], ['#e8303f', '#ffc9c0', '#1a0709'],
  ['#0f0b0b', '#7a0d1c', '#ff4d57'], ['#8f1022', '#f7e2dd', '#14080a'],
];
const generated = new Map();

function drawing(seed) {
  let h = hashText(seed);
  const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 2 ** 32; };
  const [bg, lamp, fg] = PALETTES[Math.floor(rnd() * PALETTES.length)];
  const cx = 60 + rnd() * 200;
  const cy = 50 + rnd() * 110;
  const r = 60 + rnd() * 60;
  let bars = '';
  for (let i = 0; i < 6; i++) {
    const hgt = 34 + Math.sin(((i + 1) / 7) * Math.PI) * (60 + rnd() * 90);
    const y = 170 - hgt / 2 + (rnd() - 0.5) * 26;
    const dx = 12 + i * 21;
    for (const x of [160 + dx - 6, 160 - dx - 6]) {
      bars += `<rect x="${x}" y="${y.toFixed(1)}" width="12" height="${hgt.toFixed(1)}" rx="6"/>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 320 320">` +
    `<rect width="320" height="320" fill="${bg}"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${lamp}"/>` +
    `<g fill="${fg}">${bars}</g></svg>`;
  const n = parseInt(bg.slice(1), 16);
  return { url: 'data:image/svg+xml,' + encodeURIComponent(svg), color: [n >> 16, (n >> 8) & 255, n & 255] };
}
export function generatedCover(seed) {
  if (!generated.has(seed)) {
    if (generated.size > 3000) generated.clear();
    generated.set(seed, drawing(seed));
  }
  return generated.get(seed);
}

/* ---------- Abfragen ---------- */

const seedOf = song => song.album ? song.album + '|' + (song.albumArtist || song.artist) : song.title + '|' + song.artist;

/** Kleines Cover, sofort verfügbar. */
export const coverOf = song => (song.coverId && thumbs.get(song.coverId)) || generatedCover(seedOf(song));

async function largeBuffer(song) {
  const rec = song.coverId ? await db.get('covers', song.coverId).catch(() => null) : null;
  return rec ? rec.data : null;
}

/** Großes Cover für den Vollbild-Player. */
export async function largeCoverUrl(song) {
  if (song.coverId && large.has(song.coverId)) return large.get(song.coverId);
  const data = await largeBuffer(song);
  if (!data) return coverOf(song).url;
  const url = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));
  large.set(song.coverId, url);
  if (large.size > 6) {
    const oldest = large.keys().next().value;
    URL.revokeObjectURL(large.get(oldest));
    large.delete(oldest);
  }
  return url;
}

/** Cover als Daten-URL für den Sperrbildschirm (dort sind nur JPEG/PNG zuverlässig). */
export async function artworkDataUrl(song) {
  const data = await largeBuffer(song);
  const src = data ? URL.createObjectURL(new Blob([data], { type: 'image/jpeg' })) : coverOf(song).url;
  try {
    return drawSquare(await loadImage(src), 512).toDataURL('image/jpeg', 0.85);
  } finally {
    if (data) URL.revokeObjectURL(src);
  }
}
