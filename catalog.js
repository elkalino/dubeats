// Dubeats – weitere Musikquellen zum Anhören: Apple-Hörproben, Audius und Internetradio
import { normalize } from './library.js';
import { request } from './online.js';

const wordsOf = text => normalize(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

/* ---------- Apple: große Künstler, etwa 30 Sekunden Hörprobe, Link zum Song ---------- */

const APPLE = 'https://itunes.apple.com';
const appleTrack = s => ({
  key: `apple/${s.trackId}`, kind: 'apple', title: s.trackName, artist: s.artistName, album: s.collectionName || '',
  cover: (s.artworkUrl100 || '').replace('100x100', '300x300'), url: s.previewUrl, link: s.trackViewUrl,
});
const playable = list => (list || []).filter(s => s.wrapperType === 'track' && s.kind === 'song' && s.previewUrl).map(appleTrack);

/* Apples Suche öffnet auf dem iPhone die Musik-App statt zu antworten. Der Abruf eines Künstlers klappt dagegen. */
const appleArtistSongs = async id =>
  playable((await request(`${APPLE}/lookup?id=${id}&entity=song&limit=50&country=DE`)).results);

/* ---------- MusicBrainz: offenes Verzeichnis, findet auch alle großen Künstler ---------- */

const pause = ms => new Promise(res => { setTimeout(res, ms); });
/** Das Verzeichnis ist oft kurz überlastet. Dann mit Abstand noch einmal fragen. */
async function musicbrainz(path, signal) {
  for (let attempt = 0; ; attempt++) {
    try { return await request(`https://musicbrainz.org/ws/2/${path}`, signal); } catch (err) {
      if (attempt >= 3 || (signal && signal.aborted)) throw err;
      await pause(1300);
      if (signal && signal.aborted) throw err;
    }
  }
}
export async function findArtists(text, signal) {
  const p = new URLSearchParams({ query: wordsOf(text).join(' '), fmt: 'json', limit: '12' });
  const words = wordsOf(text);
  return ((await musicbrainz(`artist?${p}`, signal)).artists || [])
    .filter(a => { const n = normalize([a.name, ...(a.aliases || []).map(x => x.name)].join(' ')); return words.every(w => n.includes(w)); })
    .map(a => ({ name: a.name, mbid: a.id, note: a.disambiguation || (a.area && a.area.name) || '', top: a.score >= 95 }));
}
const PAGES = [['official homepage', '', 'Offizielle Website'], ['', 'bandcamp.com', 'Bandcamp'], ['', 'soundcloud.com', 'SoundCloud'],
  ['', 'music.apple.com', 'Apple Music'], ['', 'open.spotify.com', 'Spotify'], ['', 'youtube.com', 'YouTube']];
/** Hörproben und offizielle Seiten eines Künstlers. */
export async function artistDetails(mbid) {
  const rels = (await musicbrainz(`artist/${encodeURIComponent(mbid)}?inc=url-rels&fmt=json`)).relations || [];
  const urls = rels.filter(r => !r.ended && r.url && /^https?:\/\//.test(r.url.resource)).map(r => ({ type: r.type, url: r.url.resource }));
  const pages = PAGES.map(([type, host, name]) => {
    const hit = urls.find(u => (type ? u.type === type : u.url.includes(host)));
    return hit && { name, url: hit.url };
  }).filter(Boolean);
  const apple = urls.map(u => /(?:music|itunes)\.apple\.com\/.*artist\/(?:[^/]*\/)?(?:id)?(\d+)/.exec(u.url)).find(Boolean);
  return { pages, apple: apple ? await appleArtistSongs(apple[1]).catch(() => []) : [] };
}

/* ---------- Audius: ganze Songs, die Künstler selbst veröffentlichen ---------- */

const AUDIUS = 'https://api.audius.co/v1';
export async function audiusSongs(text, signal) {
  const p = new URLSearchParams({ query: text, limit: '40', app_name: 'Dubeats' });
  const words = wordsOf(text);
  return ((await request(`${AUDIUS}/tracks/search?${p}`, signal)).data || [])
    .filter(t => t.is_streamable !== false && !t.is_stream_gated && !t.is_delete && t.user)
    .filter(t => { const s = normalize(`${t.title} ${t.user.name} ${t.genre || ''} ${t.tags || ''}`); return words.every(w => s.includes(w)); })
    .slice(0, 12).map(t => ({
      key: `audius/${t.id}`, kind: 'audius', title: t.title, artist: t.user.name, duration: t.duration || 0,
      cover: (t.artwork && t.artwork['480x480']) || '', url: `${AUDIUS}/tracks/${encodeURIComponent(t.id)}/stream?app_name=Dubeats`,
      link: `https://audius.co${t.permalink}`,
    }));
}

/* ---------- Internetradio (radio-browser.info) ---------- */

const RADIO = ['https://all.api.radio-browser.info', 'https://de1.api.radio-browser.info'];
async function radio(path, signal) {
  try { return await request(RADIO[0] + path, signal); } catch (err) {
    if (signal && signal.aborted) throw err;
    return request(RADIO[1] + path, signal);
  }
}
/** Manche Sender stopfen Suchwörter in ihren Namen. Nur den eigentlichen Namen behalten. */
const cleanName = raw => {
  const s = raw.replace(/_+/g, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}).!]+$/u, '');
  const head = s.split(/\s*(?:\|+|<<|>>|\*|@| -+ | – |, )\s*/)[0].trim();
  return ((s.length > 34 && head.length > 3 ? head : s) || 'Radiosender').slice(0, 60);
};
const https = u => (/^https:\/\//.test(u || '') ? u : '');

export async function stations(text, signal) {
  const base = { hidebroken: 'true', is_https: 'true', order: 'clickcount', reverse: 'true', limit: '40' };
  const ask = extra => radio(`/json/stations/search?${new URLSearchParams({ ...base, ...extra })}`, signal);
  const q = text.trim();
  const results = q ? await Promise.all([ask({ name: q }), ask({ tag: normalize(q) })]) : [await ask({ countrycode: 'DE' })];
  const want = normalize(q);
  const fits = s => (s.countrycode === 'DE' ? 1 : 0) + (want && normalize(cleanName(s.name)).includes(want) ? 2 : 0) - (s.name.length > 60 ? 2 : 0);
  const seen = new Set();
  return results.flat()
    .sort((a, b) => fits(b) - fits(a) || b.clickcount - a.clickcount)
    .map(s => ({
      key: `radio/${s.stationuuid}`, kind: 'radio', id: s.stationuuid, title: cleanName(s.name), url: https(s.url_resolved),
      artist: [s.country === 'Germany' ? 'Deutschland' : s.countrycode, s.tags.split(',').slice(0, 2).join(', ')].filter(Boolean).join(', '),
      cover: https(s.favicon), link: https(s.homepage),
    }))
    .filter(s => {
      const id = normalize(s.title);
      if (!s.url || seen.has(id) || seen.has(s.url)) return false;
      seen.add(id); seen.add(s.url);
      return true;
    }).slice(0, 50);
}
/** Das Verzeichnis bittet Apps, Wiedergaben zu melden. Es werden keine Nutzerdaten mitgeschickt. */
export const countStation = id => { fetch(`${RADIO[0]}/json/url/${id}`).catch(() => {}); };
