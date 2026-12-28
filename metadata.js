// Dubeats – liest Titel, Künstler, Album und Cover aus MP3, M4A und WAV

const ascii = (b, o, n) => {
  let s = '';
  for (let i = o; i < o + n && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u32le = (b, o) => ((b[o + 3] << 24) | (b[o + 2] << 16) | (b[o + 1] << 8) | b[o]) >>> 0;
const synchsafe = (b, o) => ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127);

async function read(file, offset, length) {
  return new Uint8Array(await file.slice(offset, Math.min(file.size, offset + length)).arrayBuffer());
}

/** Alte Tags geben oft „Latin-1“ an, enthalten aber UTF-8. Deshalb erst UTF-8 streng prüfen. */
function decodeLegacy(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
const clean = s => (s || '').replace(/\0+/g, ' ').replace(/\s+/g, ' ').trim();
const leadingNumber = s => { const n = parseInt(s, 10); return n > 0 ? n : 0; };
const yearFrom = s => { const m = /\d{4}/.exec(s || ''); return m ? Number(m[0]) : 0; };

/* ---------- ID3 (MP3, manchmal auch WAV) ---------- */

function decodeId3Text(bytes, enc) {
  let s;
  if (enc === 1) {
    if (bytes[0] === 0xfe && bytes[1] === 0xff) s = new TextDecoder('utf-16be').decode(bytes);
    else s = new TextDecoder('utf-16le').decode(bytes);
  } else if (enc === 2) s = new TextDecoder('utf-16be').decode(bytes);
  else if (enc === 3) s = new TextDecoder('utf-8').decode(bytes);
  else s = decodeLegacy(bytes);
  return s.split('\0').map(p => clean(p.replace(/\ufeff/g, ''))).filter(Boolean).join(', ');
}

function removeUnsync(b) {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return out.subarray(0, n);
}

function parsePicture(b, isV22) {
  const enc = b[0];
  let p = 1;
  let mime;
  if (isV22) {
    mime = ascii(b, 1, 3).toUpperCase() === 'PNG' ? 'image/png' : 'image/jpeg';
    p = 4;
  } else {
    const start = p;
    while (p < b.length && b[p] !== 0) p++;
    mime = ascii(b, start, p - start).toLowerCase();
    p++;
    if (mime === '-->') return null; // nur ein Link, kein Bild
  }
  const type = b[p++];
  if (enc === 1 || enc === 2) {
    while (p + 1 < b.length && (b[p] !== 0 || b[p + 1] !== 0)) p += 2;
    p += 2;
  } else {
    while (p < b.length && b[p] !== 0) p++;
    p++;
  }
  return p < b.length ? { type, bytes: b.slice(p) } : null;
}

async function parseId3v2(file, base) {
  const head = await read(file, base, 10);
  if (head.length < 10 || ascii(head, 0, 3) !== 'ID3') return null;
  const version = head[3];
  const flags = head[5];
  let body = await read(file, base + 10, synchsafe(head, 6));
  if ((flags & 0x80) && version < 4) body = removeUnsync(body);

  let pos = 0;
  if ((flags & 0x40) && version >= 3) pos = version === 4 ? synchsafe(body, 0) : u32(body, 0) + 4;

  const v22 = version === 2;
  const idLen = v22 ? 3 : 4;
  const headLen = v22 ? 6 : 10;
  const validId = o => o >= body.length || body[o] === 0 || /^[A-Z0-9]+$/.test(ascii(body, o, idLen));
  const text = {};
  let picture = null;

  while (pos + headLen <= body.length && body[pos] !== 0) {
    const id = ascii(body, pos, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let size;
    if (v22) size = (body[pos + 3] << 16) | (body[pos + 4] << 8) | body[pos + 5];
    else if (version === 3) size = u32(body, pos + 4);
    else {
      // Ältere iTunes-Versionen schreiben die Größe in v2.4 falsch. Beide Lesarten prüfen.
      size = synchsafe(body, pos + 4);
      const plain = u32(body, pos + 4);
      if (plain !== size && !validId(pos + 10 + size) && validId(pos + 10 + plain)) size = plain;
    }
    const start = pos + headLen;
    let data = body.subarray(start, Math.min(body.length, start + size));
    const f2 = v22 ? 0 : body[pos + 9];
    pos = start + size;
    if (size <= 0) continue;
    if (version === 4) {
      if (f2 & 0x0c) continue; // komprimiert oder verschlüsselt
      if (f2 & 0x01) data = data.subarray(4);
      if ((f2 & 0x02) || (flags & 0x80)) data = removeUnsync(data);
    } else if (version === 3 && (f2 & 0xc0)) continue;

    if (id === 'APIC' || id === 'PIC') {
      const pic = parsePicture(data, v22);
      if (pic && (!picture || (pic.type === 3 && picture.type !== 3))) picture = pic;
    } else if (id[0] === 'T' && id !== 'TXXX' && id !== 'TXX' && !text[id]) {
      text[id] = decodeId3Text(data.subarray(1), data[0]);
    }
  }
  const t = (...ids) => ids.map(i => text[i]).find(Boolean) || '';
  return {
    title: t('TIT2', 'TT2'), artist: t('TPE1', 'TP1'), albumArtist: t('TPE2', 'TP2'), album: t('TALB', 'TAL'),
    track: leadingNumber(t('TRCK', 'TRK')), disc: leadingNumber(t('TPOS', 'TPA')),
    year: yearFrom(t('TDRC', 'TYER', 'TYE', 'TDRL')), picture: picture && picture.bytes,
  };
}

async function parseId3v1(file) {
  if (file.size < 128) return null;
  const b = await read(file, file.size - 128, 128);
  if (ascii(b, 0, 3) !== 'TAG') return null;
  const f = (o, n) => {
    const part = b.subarray(o, o + n);
    const end = part.indexOf(0);
    return clean(decodeLegacy(end < 0 ? part : part.subarray(0, end)));
  };
  return {
    title: f(3, 30), artist: f(33, 30), album: f(63, 30), year: yearFrom(f(93, 4)),
    track: b[125] === 0 ? b[126] : 0,
  };
}

/* ---------- MP4 / M4A ---------- */

function* atoms(b, start, end) {
  let p = start;
  while (p + 8 <= end) {
    let size = u32(b, p);
    let head = 8;
    if (size === 1) { size = u32(b, p + 8) * 2 ** 32 + u32(b, p + 12); head = 16; }
    else if (size === 0) size = end - p;
    if (size < head) return;
    yield { type: ascii(b, p + 4, 4), start: p + head, end: Math.min(end, p + size) };
    p += size;
  }
}
const child = (b, parent, type) => {
  for (const a of atoms(b, parent.start, parent.end)) if (a.type === type) return a;
  return null;
};

async function parseMp4(file) {
  let p = 0;
  let moov = null;
  while (p + 8 <= file.size) {
    const h = await read(file, p, 16);
    let size = u32(h, 0);
    if (size === 1) size = u32(h, 8) * 2 ** 32 + u32(h, 12);
    else if (size === 0) size = file.size - p;
    if (size < 8) break;
    if (ascii(h, 4, 4) === 'moov') { moov = await read(file, p, size); break; }
    p += size;
  }
  if (!moov) return {};
  const root = { start: 8, end: moov.length };
  const out = {};

  const mvhd = child(moov, root, 'mvhd');
  if (mvhd) {
    const v1 = moov[mvhd.start] === 1;
    const scale = u32(moov, mvhd.start + (v1 ? 20 : 12));
    const dur = v1 ? u32(moov, mvhd.start + 24) * 2 ** 32 + u32(moov, mvhd.start + 28) : u32(moov, mvhd.start + 16);
    if (scale) out.duration = dur / scale;
  }

  const udta = child(moov, root, 'udta');
  const meta = (udta && child(moov, udta, 'meta')) || child(moov, root, 'meta');
  if (!meta) return out;
  if (ascii(moov, meta.start + 4, 4) !== 'hdlr') meta.start += 4; // Versionsfeld überspringen
  const ilst = child(moov, meta, 'ilst');
  if (!ilst) return out;

  for (const item of atoms(moov, ilst.start, ilst.end)) {
    const data = child(moov, item, 'data');
    if (!data) continue;
    const bytes = moov.subarray(data.start + 8, data.end);
    const str = () => clean(new TextDecoder('utf-8').decode(bytes));
    switch (item.type) {
      case '\xa9nam': out.title = str(); break;
      case '\xa9ART': out.artist = str(); break;
      case 'aART': out.albumArtist = str(); break;
      case '\xa9alb': out.album = str(); break;
      case '\xa9day': out.year = yearFrom(str()); break;
      case 'trkn': out.track = (bytes[2] << 8) | bytes[3]; break;
      case 'disk': out.disc = (bytes[2] << 8) | bytes[3]; break;
      case 'covr': if (!out.picture && bytes.length) out.picture = bytes.slice(); break;
    }
  }
  return out;
}

/* ---------- WAV ---------- */

async function parseWav(file) {
  const out = {};
  let byteRate = 0;
  let p = 12;
  while (p + 8 <= file.size) {
    const h = await read(file, p, 8);
    if (h.length < 8) break;
    const id = ascii(h, 0, 4);
    const size = u32le(h, 4);
    const start = p + 8;
    if (id === 'fmt ') {
      byteRate = u32le(await read(file, start, 16), 8);
    } else if (id === 'data') {
      if (byteRate) out.duration = Math.min(size, file.size - start) / byteRate;
    } else if (id === 'LIST' && size < 5e6) {
      const b = await read(file, start, size);
      if (ascii(b, 0, 4) === 'INFO') {
        const info = {};
        let q = 4;
        while (q + 8 <= b.length) {
          const n = u32le(b, q + 4);
          info[ascii(b, q, 4)] = clean(decodeLegacy(b.subarray(q + 8, q + 8 + n)));
          q += 8 + n + (n & 1);
        }
        out.title = out.title || info.INAM;
        out.artist = out.artist || info.IART;
        out.album = out.album || info.IPRD;
        out.year = out.year || yearFrom(info.ICRD);
        out.track = out.track || leadingNumber(info.IPRT || info.ITRK);
      }
    } else if (id.toLowerCase() === 'id3 ') {
      const tag = await parseId3v2(file, start);
      if (tag) for (const [k, v] of Object.entries(tag)) if (v) out[k] = v;
    }
    p = start + size + (size & 1);
  }
  return out;
}

/* ---------- Öffentliche Funktion ---------- */

/** Erkennt das Format am Inhalt, nicht nur an der Endung. Liefert null, wenn es kein passendes Audio ist. */
export async function detectType(file) {
  const b = await read(file, 0, 12);
  if (ascii(b, 0, 3) === 'ID3') return 'audio/mpeg';
  if (ascii(b, 4, 4) === 'ftyp') return 'audio/mp4';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return 'audio/wav';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return 'audio/mpeg';
  return /\.mp3$/i.test(file.name) ? 'audio/mpeg' : null;
}

export async function readMetadata(file, type) {
  let tags = {};
  try {
    if (type === 'audio/mp4') tags = await parseMp4(file);
    else if (type === 'audio/wav') tags = await parseWav(file);
    else {
      const v2 = (await parseId3v2(file, 0)) || {};
      const v1 = v2.title && v2.artist && v2.album ? null : await parseId3v1(file);
      tags = v2;
      if (v1) for (const [k, v] of Object.entries(v1)) if (v && !tags[k]) tags[k] = v;
    }
  } catch (err) {
    if (err && (err.name === 'NotReadableError' || err.name === 'NotFoundError')) throw err;
    console.warn('Metadaten unlesbar:', file.name, err); // Song trotzdem übernehmen, dann mit Dateiname
  }
  return {
    title: clean(tags.title) || file.name.replace(/\.[^.]+$/, '').trim() || 'Ohne Titel',
    artist: clean(tags.artist),
    albumArtist: clean(tags.albumArtist),
    album: clean(tags.album),
    track: tags.track || 0,
    disc: tags.disc || 0,
    year: tags.year || 0,
    duration: tags.duration || 0,
    picture: tags.picture || null,
  };
}
