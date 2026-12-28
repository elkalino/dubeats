// Dubeats – Online-Suche nach frei verfügbarer Musik im Internet Archive (archive.org)

const BASE = 'https://archive.org';
/** Nur Sammlungen, die zum Laden freigegeben sind, oder Einträge mit Creative-Commons-Lizenz. */
const FREE = '(collection:netlabels OR collection:etree OR licenseurl:*creativecommons*)' +
  ' AND NOT collection:stream_only AND NOT access-restricted-item:true';

const path = (id, name) => `${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;
/** /cors/ erlaubt der App, Dateien zu lesen. /download/ kann dafür spulen und dient zum Reinhören. */
const readUrl = (id, name) => `${BASE}/cors/${path(id, name)}`;
const first = v => String((Array.isArray(v) ? v[0] : v) ?? '').trim().replace(/^<?unknown>?$/i, '');
const seconds = v => {
  const s = String(v || '');
  if (!s.includes(':')) return parseFloat(s) || 0;
  return s.split(':').reduce((n, p) => n * 60 + (parseFloat(p) || 0), 0);
};
const fail = userMessage => ({ userMessage });

async function request(url, signal) {
  const timeout = new AbortController();
  const stop = () => timeout.abort();
  if (signal) signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, 25000);
  try {
    const res = await fetch(url, { signal: timeout.signal });
    if (!res.ok) throw fail(`Das Internet Archive antwortet gerade nicht richtig (Fehler ${res.status}). Versuche es später noch einmal.`);
    return await res.json();
  } catch (err) {
    if (signal && signal.aborted) throw err;
    if (err.userMessage) throw err;
    throw fail(navigator.onLine === false ? 'Du bist offline. Die Online-Suche braucht Internet.'
      : 'Das Internet Archive ist gerade nicht erreichbar. Prüfe deine Verbindung und versuche es noch einmal.');
  } finally {
    clearTimeout(timer);
  }
}

export const coverUrl = id => `${BASE}/services/img/${encodeURIComponent(id)}`;
export const pageUrl = id => `${BASE}/details/${encodeURIComponent(id)}`;

export async function search(text, signal) {
  const words = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const q = words.map(w => `(title:"${w}" OR creator:"${w}")`).join(' AND ') + ` AND mediatype:audio AND ${FREE}`;
  const params = new URLSearchParams({ q, rows: '40', page: '1', output: 'json' });
  ['identifier', 'title', 'creator', 'year'].forEach(f => params.append('fl[]', f));
  params.append('sort[]', 'downloads desc');
  const data = await request(`${BASE}/advancedsearch.php?${params}`, signal);
  const docs = (data.response && data.response.docs) || [];
  return docs.map(d => ({ id: d.identifier, title: first(d.title) || d.identifier, artist: first(d.creator), year: first(d.year) }));
}

/** Titelliste eines Eintrags. Pro Song wird die beste MP3- oder M4A-Fassung gewählt. */
export async function loadItem(id) {
  const data = await request(`${BASE}/metadata/${encodeURIComponent(id)}`);
  const m = data.metadata;
  if (!m) throw fail('Dieser Eintrag ist nicht mehr verfügbar.');
  const best = new Map();
  for (const f of data.files || []) {
    if (!/\.(mp3|m4a)$/i.test(f.name) || f.private === 'true') continue;
    const key = f.source === 'derivative' && f.original ? first(f.original) : f.name;
    const rank = /64Kbps/i.test(f.format) ? 0 : /\.m4a$/i.test(f.name) ? 1 : 2;
    if (!best.has(key) || best.get(key).rank < rank) best.set(key, { f, rank });
  }
  const images = (data.files || []).filter(f => /\.(jpe?g|png)$/i.test(f.name) && f.private !== 'true' && Number(f.size) < 3e6);
  const image = images.find(f => f.source === 'original' && /cover|front|folder/i.test(f.name) && !/_thumb\./i.test(f.name)) || images.find(f => f.name === '__ia_thumb.jpg');
  const title = first(m.title) || id;
  const artist = first(m.creator);
  const tracks = [...best.values()].map(({ f }) => ({
    key: `${id}/${f.name}`,
    url: `${BASE}/download/${path(id, f.name)}`,
    readUrl: readUrl(id, f.name),
    coverUrl: image ? readUrl(id, image.name) : '',
    fileName: f.name.split('/').pop(),
    title: first(f.title) || f.name.split('/').pop().replace(/\.[^.]+$/, ''),
    artist: first(f.artist) || first(f.creator) || artist,
    album: first(f.album) || title,
    track: parseInt(first(f.track), 10) || 0,
    duration: seconds(f.length),
    size: Number(f.size) || 0,
  })).sort((a, b) => a.track - b.track || a.fileName.localeCompare(b.fileName, 'de', { numeric: true }));
  const license = first(m.licenseurl);
  return {
    id, title, artist, tracks, year: (/\d{4}/.exec(first(m.year) || first(m.date)) || [''])[0],
    license: /^https?:\/\/creativecommons\.org\//.test(license) ? license : '',
  };
}

/** Lädt einen Song und meldet den Fortschritt (0 bis 1). */
export async function download(track, signal, onProgress) {
  let res;
  try {
    try { res = await fetch(track.readUrl, { signal }); } catch (err) {
      if (signal.aborted) throw err;
      res = await fetch(track.url, { signal }); // zweiter Weg
    }
    if (!res.ok) throw fail(res.status === 401 || res.status === 403 ? 'Dieser Song ist nicht zum Herunterladen freigegeben.' : `Der Song ist gerade nicht verfügbar (Fehler ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || track.size;
    const parts = [];
    let got = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      if (total) onProgress(Math.min(1, got / total));
    }
    return new File(parts, track.fileName);
  } catch (err) {
    if (signal.aborted || err.userMessage) throw err;
    throw fail('Der Download wurde unterbrochen. Prüfe deine Verbindung und versuche es noch einmal.');
  }
}

/** Bild des Eintrags für Songs ohne eigenes Cover. Ohne Bild geht es auch. */
export async function loadCover(url, signal) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch { return null; }
}
