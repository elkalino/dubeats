// Dubeats – Musikbibliothek: Import, Löschen, Playlists, Favoriten, Backup
import * as db from './db.js';
import { detectType, readMetadata } from './metadata.js';
import * as covers from './covers.js';
import { isZip, readZip, unpack } from './zip.js';

export const songs = new Map();
export const playlists = new Map();

export const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
export const normalize = s => (s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export const artistName = song => song.artist || 'Unbekannter Künstler';
export const albumName = song => song.album || 'Ohne Album';
const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

let derived = {};
const changed = () => { derived = {}; };

export async function load() {
  const [s, p] = await Promise.all([db.getAll('songs'), db.getAll('playlists'), covers.loadThumbs()]);
  s.forEach(x => songs.set(x.id, x));
  p.forEach(x => playlists.set(x.id, x));
}

export const allSongs = () => [...songs.values()];
export const songsOf = ids => ids.map(id => songs.get(id)).filter(Boolean);
export const favorites = () => allSongs().filter(s => s.fav).sort((a, b) => b.fav - a.fav);
export const usedBytes = () => allSongs().reduce((n, s) => n + s.size, 0);

/* ---------- Alben und Künstler ---------- */

const albumKey = s => s.album ? normalize(s.album) + '|' + (normalize(s.albumArtist) || s.coverId || normalize(s.artist)) : '-';
const trackOrder = (a, b) => (a.disc - b.disc) || (a.track - b.track) || collator.compare(a.title, b.title);

export function albums() {
  if (derived.albums) return derived.albums;
  const map = new Map();
  for (const s of songs.values()) {
    const key = albumKey(s);
    if (!map.has(key)) map.set(key, { key, name: albumName(s), songs: [] });
    map.get(key).songs.push(s);
  }
  for (const al of map.values()) {
    al.songs.sort(trackOrder);
    const named = al.songs.find(s => s.albumArtist);
    if (al.key === '-') al.artist = 'Einzelne Songs';
    else if (named) al.artist = named.albumArtist;
    else {
      const count = new Map();
      al.songs.forEach(s => count.set(artistName(s), (count.get(artistName(s)) || 0) + 1));
      const [name, n] = [...count].sort((a, b) => b[1] - a[1])[0];
      al.artist = n * 2 >= al.songs.length ? name : 'Verschiedene Künstler';
    }
    al.cover = al.songs.find(s => s.coverId) || al.songs[0];
    al.year = Math.max(...al.songs.map(s => s.year || 0));
    al.addedAt = Math.max(...al.songs.map(s => s.addedAt));
  }
  return (derived.albums = map);
}
export const albumOf = song => albums().get(albumKey(song));

export const artistKey = s => normalize(s.artist) || '-';
export function artists() {
  if (derived.artists) return derived.artists;
  const map = new Map();
  for (const s of songs.values()) {
    const key = artistKey(s);
    if (!map.has(key)) map.set(key, { key, name: artistName(s), songs: [] });
    map.get(key).songs.push(s);
  }
  for (const ar of map.values()) {
    ar.songs.sort((a, b) => collator.compare(a.title, b.title));
    ar.cover = ar.songs.find(s => s.coverId) || ar.songs[0];
  }
  return (derived.artists = map);
}

/* ---------- Suche ---------- */

export function search(query) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const hit = text => { const t = normalize(text); return words.every(w => t.includes(w)); };
  if (!words.length) return { songs: [], albums: [], artists: [] };
  const title = s => (hit(s.title) ? 0 : 1); // Treffer im Titel zuerst
  return {
    songs: allSongs().filter(s => hit(`${s.title} ${s.artist} ${s.album}`))
      .sort((a, b) => title(a) - title(b) || collator.compare(a.title, b.title)),
    albums: [...albums().values()].filter(a => a.key !== '-' && hit(`${a.name} ${a.artist}`)).sort((a, b) => collator.compare(a.name, b.name)),
    artists: [...artists().values()].filter(a => a.key !== '-' && hit(a.name)).sort((a, b) => collator.compare(a.name, b.name)),
  };
}

/* ---------- Import ---------- */

let probeTimeouts = 0;
/** Prüft, ob das iPhone die Datei abspielen kann, und liefert die Dauer (0 = unbekannt). */
function probe(file, type) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file.slice(0, file.size, type));
    const a = new Audio();
    let timer = 0;
    const finish = fn => {
      clearTimeout(timer);
      a.onloadedmetadata = a.onerror = null;
      a.removeAttribute('src');
      a.load();
      URL.revokeObjectURL(url);
      fn();
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => { const d = a.duration; finish(() => resolve(Number.isFinite(d) ? d : 0)); };
    a.onerror = () => finish(() => reject({ userMessage: 'Beschädigt, kopiergeschützt oder nicht unterstützt.' }));
    // Manche iOS-Versionen antworten ohne Wiedergabe nicht. Dann nicht ewig warten.
    timer = setTimeout(() => { probeTimeouts++; finish(() => resolve(0)); }, probeTimeouts > 1 ? 600 : 5000);
    a.src = url;
    a.load();
  });
}

/** extra: Angaben aus der Online-Suche, falls die Datei selbst keine enthält. */
export async function importOne(file, extra = null) {
  if (!file.size) throw { userMessage: 'Die Datei ist leer oder noch nicht aus iCloud geladen.' };
  const type = await detectType(file);
  if (!type) throw { userMessage: 'Kein MP3, M4A oder WAV.' };
  for (const s of songs.values()) {
    if ((s.fileName === file.name && s.size === file.size) || (extra && extra.key && s.source === extra.key)) return 'duplicate';
  }
  const meta = await readMetadata(file, type);
  if (extra) {
    if (meta.title === file.name.replace(/\.[^.]+$/, '').trim()) meta.title = extra.title || meta.title;
    for (const k of ['artist', 'album', 'track']) if (!meta[k] && extra[k]) meta[k] = extra[k];
    if (!meta.picture && extra.getCover) meta.picture = await extra.getCover();
  }
  const duration = (await probe(file, type)) || meta.duration;
  const cover = meta.picture ? await covers.processCover(meta.picture) : null;
  delete meta.picture;

  const id = newId();
  // Rohdaten sind auf iOS am zuverlässigsten. Sehr große Dateien bleiben ein Blob, um Arbeitsspeicher zu sparen.
  const data = file.size > 150e6 ? file.slice(0, file.size, type) : await file.arrayBuffer();
  const song = {
    id, ...meta, duration, type, size: file.size, fileName: file.name, coverId: cover ? cover.id : null,
    addedAt: Date.now(), playCount: 0, lastPlayed: 0, fav: 0,
  };
  if (extra && extra.key) song.source = extra.key;
  await db.tx(['songs', 'files', 'covers', 'thumbs'], 'readwrite', t => {
    t.objectStore('files').put({ id, data });
    t.objectStore('songs').put(song);
    if (cover && !cover.existing) {
      t.objectStore('covers').put({ id: cover.id, data: cover.large });
      t.objectStore('thumbs').put({ id: cover.id, data: cover.small, color: cover.color });
    }
  });
  if (cover && !cover.existing) covers.registerThumb({ id: cover.id, data: cover.small, color: cover.color });
  songs.set(id, song);
  changed();
  return 'added';
}

/** Importiert nacheinander, damit der Arbeitsspeicher des iPhones reicht. */
export async function importFiles(files, { onProgress, isCancelled }) {
  const result = { added: 0, duplicates: 0, failed: [], cancelled: false, full: false };
  const jobs = [];
  for (const file of files) {
    if (!isZip(file)) { jobs.push({ name: file.name, open: async () => file }); continue; }
    try {
      const { songs: entries, cover } = await readZip(file);
      const getCover = async () => (cover ? new Uint8Array(await (await unpack(cover)).arrayBuffer()) : null);
      entries.forEach(e => jobs.push({ name: e.name, open: () => unpack(e), extra: { getCover } }));
    } catch (err) {
      console.warn('ZIP unlesbar:', file.name, err);
      result.failed.push({ name: file.name, reason: db.explainError(err) });
    }
  }
  for (let i = 0; i < jobs.length; i++) {
    const { name, open, extra } = jobs[i];
    if (isCancelled()) { result.cancelled = true; break; }
    onProgress(i, jobs.length, name);
    try {
      if (await importOne(await open(), extra) === 'added') result.added++;
      else result.duplicates++;
    } catch (err) {
      console.warn('Import fehlgeschlagen:', name, err);
      result.failed.push({ name, reason: db.explainError(err) });
      if (err && err.name === 'QuotaExceededError') { result.full = true; break; }
    }
  }
  return result;
}

export async function loadFile(id) {
  const rec = await db.get('files', id);
  if (!rec) throw { userMessage: 'Die Audiodatei fehlt im Speicher. Lösche den Song und importiere ihn neu.' };
  const type = songs.has(id) ? songs.get(id).type : '';
  return rec.data instanceof Blob ? rec.data : new Blob([rec.data], { type });
}

/* ---------- Songs ändern und löschen ---------- */

export const saveSong = song => db.put('songs', song);

export async function setFavorite(song, on) {
  const old = song.fav;
  song.fav = on ? Date.now() : 0;
  try { await saveSong(song); } catch (err) { song.fav = old; throw err; }
}

export async function deleteSongs(ids) {
  const gone = new Set(ids);
  const rest = allSongs().filter(s => !gone.has(s.id));
  const stillUsed = new Set(rest.map(s => s.coverId));
  const orphans = new Set(songsOf(ids).map(s => s.coverId).filter(c => c && !stillUsed.has(c)));
  const touched = [...playlists.values()].filter(p => p.songIds.some(id => gone.has(id)))
    .map(p => ({ ...p, songIds: p.songIds.filter(id => !gone.has(id)) }));
  await db.tx(['songs', 'files', 'covers', 'thumbs', 'playlists'], 'readwrite', t => {
    gone.forEach(id => { t.objectStore('songs').delete(id); t.objectStore('files').delete(id); });
    orphans.forEach(id => { t.objectStore('covers').delete(id); t.objectStore('thumbs').delete(id); });
    touched.forEach(p => t.objectStore('playlists').put(p));
  });
  gone.forEach(id => songs.delete(id));
  orphans.forEach(covers.forgetCover);
  touched.forEach(p => playlists.set(p.id, p));
  changed();
}

/* ---------- Playlists ---------- */

export async function savePlaylist(pl) {
  const next = { ...pl, updatedAt: Date.now() };
  await db.put('playlists', next);
  playlists.set(next.id, next);
  return next;
}
export const createPlaylist = (name, songIds = []) =>
  savePlaylist({ id: newId(), name, songIds: [...new Set(songIds)], createdAt: Date.now() });

/** Hängt Songs an und gibt zurück, wie viele wirklich neu waren. */
export async function addToPlaylist(id, songIds) {
  const pl = playlists.get(id);
  const fresh = [...new Set(songIds)].filter(s => !pl.songIds.includes(s));
  if (fresh.length) await savePlaylist({ ...pl, songIds: [...pl.songIds, ...fresh] });
  return fresh.length;
}
export async function deletePlaylist(id) {
  await db.del('playlists', id);
  playlists.delete(id);
}

/* ---------- Backup ---------- */

const reference = s => ({ title: s.title, artist: s.artist, album: s.album, fileName: s.fileName, size: s.size });

export function createBackup() {
  return {
    app: 'Dubeats', version: 1, exportedAt: new Date().toISOString(),
    favorites: favorites().map(reference),
    playlists: [...playlists.values()].map(p => ({
      name: p.name, createdAt: p.createdAt, songs: songsOf(p.songIds).map(reference),
    })),
  };
}

/** Spielt ein Backup ein. Vorhandenes bleibt erhalten, Fehlendes wird ergänzt. */
export async function restoreBackup(text) {
  const invalid = { userMessage: 'Das ist keine gültige Dubeats-Backup-Datei. Wähle die Datei, die mit „dubeats-backup“ beginnt.' };
  let data;
  try { data = JSON.parse(text); } catch { throw invalid; }
  if (!data || !['Dubeats', 'Moth', 'Tonfalter'].includes(data.app) || !Array.isArray(data.favorites) || !Array.isArray(data.playlists)) throw invalid;
  if (data.version > 1) throw { userMessage: 'Dieses Backup stammt aus einer neueren Version von Dubeats. Aktualisiere zuerst die App.' };

  const byFile = new Map();
  const byTags = new Map();
  const byTitle = new Map();
  const n = v => normalize(typeof v === 'string' ? v : '');
  for (const s of songs.values()) {
    byFile.set(s.fileName + '|' + s.size, s);
    byTags.set([n(s.title), n(s.artist), n(s.album)].join('|'), s);
    byTitle.set([n(s.title), n(s.artist)].join('|'), s);
  }
  const missing = new Set();
  const find = r => {
    if (!r || typeof r !== 'object') return null;
    const s = byFile.get(r.fileName + '|' + r.size) || byTags.get([n(r.title), n(r.artist), n(r.album)].join('|')) ||
      byTitle.get([n(r.title), n(r.artist)].join('|'));
    if (!s) missing.add([n(r.title), n(r.artist), n(r.album)].join('|'));
    return s || null;
  };

  const now = Date.now();
  const favs = data.favorites.map(find).filter(s => s && !s.fav)
    .map((s, i) => ({ song: s, fav: now - i })); // Reihenfolge der Favoriten erhalten
  const lists = [];
  for (const p of data.playlists) {
    if (!p || typeof p.name !== 'string' || !Array.isArray(p.songs)) continue;
    const ids = p.songs.map(find).filter(Boolean).map(s => s.id);
    if (!ids.length && p.songs.length) continue; // kein einziger Song vorhanden
    const old = lists.find(l => l.name === p.name) || [...playlists.values()].find(l => l.name === p.name);
    const songIds = [...new Set([...(old ? old.songIds : []), ...ids])];
    const next = old ? { ...old, songIds, updatedAt: now }
      : { id: newId(), name: p.name.slice(0, 80) || 'Playlist', songIds, createdAt: Number(p.createdAt) || now, updatedAt: now };
    const at = lists.findIndex(l => l.id === next.id);
    if (at >= 0) lists[at] = next; else lists.push(next);
  }
  await db.tx(['songs', 'playlists'], 'readwrite', t => {
    favs.forEach(f => t.objectStore('songs').put({ ...f.song, fav: f.fav }));
    lists.forEach(l => t.objectStore('playlists').put(l));
  });
  favs.forEach(f => { f.song.fav = f.fav; });
  lists.forEach(l => playlists.set(l.id, l));
  return { favorites: favs.length, playlists: lists.length, missing: missing.size };
}
