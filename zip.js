// Dubeats – holt Songs aus ZIP-Dateien, wie Bandcamp sie für Alben liefert

const AUDIO = /\.(mp3|m4a|wav)$/i;
const fail = userMessage => ({ userMessage });
const BROKEN = 'Die ZIP-Datei ist beschädigt oder unvollständig. Lade sie noch einmal herunter.';

async function view(file, start, end) {
  return new DataView(await file.slice(start, end).arrayBuffer());
}
function decodeName(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export const isZip = file => /\.zip$/i.test(file.name);

/** Liest nur das Inhaltsverzeichnis. Entpackt wird erst später und einzeln, das schont den Arbeitsspeicher. */
export async function readZip(file) {
  const tailStart = Math.max(0, file.size - 65557);
  const tail = await view(file, tailStart, file.size);
  let p = tail.byteLength - 22;
  while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw fail(BROKEN);
  const count = tail.getUint16(p + 10, true);
  const size = tail.getUint32(p + 12, true);
  const offset = tail.getUint32(p + 16, true);
  if (offset === 0xffffffff || count === 0xffff) throw fail('Die ZIP-Datei ist zu groß. Tippe sie in der Dateien-App an, um sie zu entpacken, und importiere dann die Songs.');
  if (offset + size > file.size) throw fail(BROKEN);

  const dir = await view(file, offset, offset + size);
  const songs = [];
  let cover = null;
  for (let i = 0, o = 0; i < count; i++) {
    if (o + 46 > dir.byteLength || dir.getUint32(o, true) !== 0x02014b50) throw fail(BROKEN);
    const nameLen = dir.getUint16(o + 28, true);
    const path = decodeName(new Uint8Array(dir.buffer, o + 46, nameLen));
    const entry = {
      name: path.split('/').pop(), encrypted: Boolean(dir.getUint16(o + 8, true) & 1), method: dir.getUint16(o + 10, true),
      packed: dir.getUint32(o + 20, true), size: dir.getUint32(o + 24, true), start: dir.getUint32(o + 42, true), zip: file,
    };
    o += 46 + nameLen + dir.getUint16(o + 30, true) + dir.getUint16(o + 32, true);
    if (path.startsWith('__MACOSX/') || entry.name.startsWith('.')) continue;
    if (AUDIO.test(entry.name)) songs.push(entry);
    else if (/^(cover|front|folder)\.(jpe?g|png)$/i.test(entry.name)) cover = entry;
  }
  if (!songs.length) throw fail('In dieser ZIP-Datei sind keine MP3-, M4A- oder WAV-Dateien. Wähle beim Herunterladen das Format MP3.');
  return { songs, cover };
}

export async function unpack(entry) {
  if (entry.encrypted) throw fail('Die ZIP-Datei ist mit einem Passwort geschützt.');
  if (entry.method !== 0 && (entry.method !== 8 || !('DecompressionStream' in window))) {
    throw fail('Diese ZIP-Datei lässt sich hier nicht öffnen. Tippe sie in der Dateien-App an, um sie zu entpacken, und importiere dann die Songs.');
  }
  const head = await view(entry.zip, entry.start, entry.start + 30);
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw fail(BROKEN);
  const from = entry.start + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = entry.zip.slice(from, from + entry.packed);
  if (entry.method === 0) return new File([raw], entry.name);
  try {
    const data = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    if (data.byteLength !== entry.size) throw new Error('Länge falsch');
    return new File([data], entry.name);
  } catch { throw fail(BROKEN); }
}
