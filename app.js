// Dubeats – Oberfläche und Zusammenspiel aller Teile
import * as db from './db.js';
import * as lib from './library.js';
import { artworkDataUrl, coverOf, generatedCover, largeCoverUrl } from './covers.js';
import { Player } from './player.js';
import * as online from './online.js';
import * as catalog from './catalog.js';
import {
  $, esc, icon, logo, time, longTime, bytes, plural, songCount, openSheet, openMenu, dialog, toast,
  makeSortable, makeSlider, dragToClose, refreshLayers, closeTopSheet,
} from './ui.js';

const APP_VERSION = '1.4.0';
const view = $('#view');
const isStandalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const showError = err => { console.error(err); toast(db.explainError(err), { error: true }); };
/** Führt eine Aktion aus und zeigt Fehler verständlich an. */
const guard = fn => async (...args) => { try { return await fn(...args); } catch (err) { showError(err); return undefined; } };

/* ================= Zustand und Navigation ================= */

const TABS = [
  { id: 'start', label: 'Start', icon: 'home' },
  { id: 'suche', label: 'Suche', icon: 'search' },
  { id: 'bibliothek', label: 'Bibliothek', icon: 'library' },
];
const stacks = { start: [{ name: 'home' }], suche: [{ name: 'search', q: '', mode: 'local' }], bibliothek: [{ name: 'library' }] };
let tab = 'start';
const prefs = {
  section: 'songs',
  sort: {
    songs: { by: 'title', desc: false }, albums: { by: 'name', desc: false },
    artists: { by: 'name', desc: false }, playlists: { by: 'updatedAt', desc: true },
  },
};
const route = () => stacks[tab][stacks[tab].length - 1];
const savePrefs = () => db.setSetting('prefs', prefs).catch(() => {});

function go(next) { route().scroll = view.scrollTop; stacks[tab].push(next); render('push'); }
function back() {
  if (stacks[tab].length < 2) return;
  stacks[tab].pop();
  render('pop');
}
function switchTab(id) {
  if (id === tab) {
    if (stacks[tab].length > 1) { stacks[tab].length = 1; render('pop'); } else view.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  route().scroll = view.scrollTop;
  tab = id;
  render('fade');
}

/** Song-Listen der aktuellen Ansicht, damit beim Antippen die ganze Liste abgespielt wird. */
const lists = {};

/* ================= Bausteine ================= */

const img = (song, cls = '') => `<img class="cover ${cls}" src="${esc(coverOf(song).url)}" alt="" loading="lazy" decoding="async">`;

function row(song, i, list, { num, grip, remove, plain } = {}) {
  const label = `${song.title}, ${lib.artistName(song)}`;
  return `<li class="row" data-song="${song.id}" ${grip ? 'data-sort' : ''}>
    ${remove ? `<button class="icon-btn minus" data-a="removeFromPlaylist" data-i="${i}" aria-label="${esc(song.title)} aus der Playlist entfernen">${icon('minus')}</button>` : ''}
    <button class="row-main" ${plain ? 'disabled' : `data-a="playRow" data-list="${list}" data-i="${i}"`} aria-label="${esc(label)}${plain ? '' : ' abspielen'}">
      ${num !== undefined ? `<span class="num">${num}</span>` : ''}${num !== undefined && list === 'album' ? '' : img(song)}
      <span class="row-text"><span class="t">${esc(song.title)}</span><span class="s">${song.fav ? icon('heart', 'mini-heart') : ''}${esc(lib.artistName(song))}</span></span>
    </button>
    ${grip ? `<button class="icon-btn grip" aria-label="${esc(song.title)} verschieben, Pfeiltasten nutzen">${icon('grip')}</button>`
    : `<span class="dur">${time(song.duration)}</span><button class="icon-btn" data-a="songMenu" data-id="${song.id}" aria-label="Optionen für ${esc(song.title)}">${icon('more')}</button>`}
  </li>`;
}
function songList(songs, name, label, opts = {}) {
  lists[name] = { ids: songs.map(s => s.id), label };
  return `<ul class="rows">${songs.map((s, i) => row(s, i, name, { ...opts, num: opts.num ? opts.num(s, i) : undefined })).join('')}</ul>`;
}
const card = (song, title, sub, attrs, cls = '') => `<button class="card ${cls}" ${attrs}>${img(song)}<span class="t">${esc(title)}</span><span class="s">${esc(sub)}</span></button>`;

const topBar = (right = '') => `<div class="topbar"><button class="icon-btn" data-a="back" aria-label="Zurück">${icon('back')}</button><span></span>${right}</div>`;
const playButtons = list => `<div class="play-btns">
  <button class="btn btn-main" data-a="playAll" data-list="${list}">${icon('play')}Abspielen</button>
  <button class="btn" data-a="shuffleAll" data-list="${list}">${icon('shuffle')}Zufällig</button></div>`;
const empty = (title, text, button = '') => `<div class="empty">${logo('empty-logo')}<h2>${title}</h2><p>${text}</p>${button}</div>`;
const importButton = `<button class="btn btn-main" data-a="import">${icon('plus')}Musik importieren</button>`;

/** Safari und Home-Bildschirm-App haben getrennte Speicher. Deshalb erst installieren, dann importieren. */
const installHint = () => isIos && !isStandalone ? `<aside class="hint"><h3>Zuerst installieren, dann importieren</h3>
  <p>Songs, die du hier in Safari importierst, fehlen später in der App auf dem Home-Bildschirm. Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“.</p></aside>` : '';

const favCover = cls => `<span class="cover fav-cover ${cls || ''}">${icon('heart')}</span>`;
function playlistCover(pl, cls = '') {
  const songs = lib.songsOf(pl.songIds);
  const seen = [];
  for (const s of songs) {
    const u = coverOf(s).url;
    if (!seen.some(x => coverOf(x).url === u)) seen.push(s);
    if (seen.length === 4) break;
  }
  if (seen.length === 4) return `<span class="cover mosaic ${cls}">${seen.map(s => img(s)).join('')}</span>`;
  if (seen.length) return img(seen[0], cls);
  return `<span class="cover empty-cover ${cls}">${icon('note')}</span>`;
}

/* ================= Ansichten ================= */

const views = {
  home() {
    const all = lib.allSongs();
    const gear = `<button class="icon-btn" data-a="settings" aria-label="Einstellungen">${icon('gear')}</button>`;
    const head = `<header class="head"><div class="brand">${logo('brand-logo')}<h1>Start</h1></div>${gear}</header>`;
    if (!all.length) {
      return head + installHint() + empty('Hier wird es gleich laut', 'Hol deine MP3-, M4A- oder WAV-Dateien aus der Dateien-App. Sie bleiben auf deinem Gerät und spielen auch ohne Internet.', importButton);
    }
    const recent = all.filter(s => s.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 12);
    const most = all.filter(s => s.playCount).sort((a, b) => b.playCount - a.playCount || b.lastPlayed - a.lastPlayed).slice(0, 5);
    const favs = lib.favorites();
    const shelf = (songs, name, label, cls = '') => {
      lists[name] = { ids: songs.map(s => s.id), label };
      return `<div class="shelf ${cls}">${songs.map((s, i) => card(s, s.title, lib.artistName(s), `data-a="playRow" data-list="${name}" data-i="${i}" data-song="${s.id}"`)).join('')}</div>`;
    };
    let html = head + installHint();
    if (recent.length) html += `<section><h2>Zuletzt gehört</h2>${shelf(recent, 'recent', 'Zuletzt gehört', 'shelf-big')}</section>`;
    else {
      const fresh = all.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 12);
      html += `<section><h2>Neu importiert</h2>${shelf(fresh, 'fresh', 'Neu importiert', 'shelf-big')}</section>`;
    }
    html += `<section><h2>Meistgehört</h2>${most.length ? songList(most, 'most', 'Meistgehört', { num: (s, i) => i + 1 })
      : '<p class="quiet">Hör ein paar Songs, dann entsteht hier deine Rangliste.</p>'}</section>`;
    html += `<section><h2>Favoriten${favs.length ? '<button class="link" data-a="favorites">Alle anzeigen</button>' : ''}</h2>${favs.length ? shelf(favs.slice(0, 12), 'favs', 'Favoriten')
      : '<p class="quiet">Tippe im Player auf das Herz, um einen Song hier abzulegen.</p>'}</section>`;
    return html;
  },

  search(r) {
    const hint = { local: 'Titel, Künstler oder Album', online: 'Künstler oder Song', radio: 'Sender oder Musikrichtung' }[r.mode];
    return `<header class="head"><h1>Suche</h1></header>
      <div class="segments three" role="tablist">${[['local', 'Meine Musik'], ['online', 'Online'], ['radio', 'Radio']].map(([k, n]) =>
        `<button role="tab" aria-selected="${r.mode === k}" data-a="searchMode" data-id="${k}">${n}</button>`).join('')}</div>
      <div class="search-box">${icon('search')}<input id="q" type="search" value="${esc(r.q)}" placeholder="${hint}" aria-label="Suche: ${hint}"
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
        <button class="icon-btn" id="q-clear" data-a="clearSearch" aria-label="Eingabe löschen" ${r.q ? '' : 'hidden'}>${icon('close')}</button></div>
      <div id="results">${resultsFor(r)}</div>`;
  },

  onlineArtist(r) {
    const head = `${topBar()}<header class="head"><h1>${esc(r.artist)}</h1></header>`;
    if (r.error) return head + retryBox(r.error);
    if (!r.data) return head + '<div class="empty small"><p role="status">Aufnahmen werden geladen …</p></div>';
    const { items, apple, pages } = r.data;
    return `${head}${apple.length ? `<section><h2>Songs</h2>${appleNote}${trackRows(apple)}</section>` : ''}
      ${items.length ? `<section><h2>Zum Speichern</h2><p class="quiet">Freie Aufnahmen aus dem Internet Archive.</p>${onlineList(items)}</section>` : ''}
      ${apple.length || items.length ? '' : '<div class="empty small"><p>Hörproben oder freie Songs gibt es hier gerade nicht.</p></div>'}
      ${pages.length ? `<section class="elsewhere"><h2>Offizielle Seiten</h2><ul>${pages.map(p => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener"><span>${p.name}</span>${icon('chevron', 'dim')}</a></li>`).join('')}</ul></section>` : ''}${elsewhere(r.artist)}`;
  },

  online(r) {
    if (r.error) return topBar() + retryBox(r.error);
    if (!r.data) return topBar() + '<div class="empty small"><p role="status">Titelliste wird geladen …</p></div>';
    const d = r.data;
    d.tracks.forEach(t => tracksByKey.set(t.key, t));
    const saved = savedSources();
    const open = d.tracks.filter(t => !saved.has(t.key) && !downloads.has(t.key));
    const rows = d.tracks.map((t, i) => {
      const state = saved.has(t.key) ? 'saved' : downloads.has(t.key) ? 'busy' : '';
      return `<li class="row" data-track="${esc(t.key)}"><button class="row-main" data-a="preview" data-key="${esc(t.key)}" aria-label="In ${esc(t.title)} reinhören"><span class="num preview-icon">${icon('play')}</span>
        <span class="row-text"><span class="t">${esc(t.title)}</span><span class="s">${esc([t.artist, t.duration ? time(t.duration) : '', t.size ? bytes(t.size) : ''].filter(Boolean).join(', '))}</span></span></button>
        ${state === 'saved' ? `<span class="icon-btn accent" role="img" aria-label="Schon in deiner Bibliothek">${icon('check')}</span>`
        : state === 'busy' ? '<span class="icon-btn" role="img" aria-label="Wird gespeichert"><i class="spinner"></i></span>'
        : `<button class="icon-btn" data-a="saveTrack" data-i="${i}" aria-label="${esc(t.title)} speichern">${icon('download')}</button>`}</li>`;
    }).join('');
    return detail({
      cover: onlineCover(d.id, 'hero'), color: [110, 14, 26], title: d.title, sub: esc(d.artist),
      meta: [d.year, songCount(d.tracks.length)].filter(Boolean).join(', '),
      body: (d.tracks.length ? `${open.length > 1 ? `<button class="btn btn-main wide" data-a="saveAll">${icon('download')}Alle speichern</button>` : ''}<ul class="rows">${rows}</ul>`
        : '<div class="empty small"><p>Dieser Eintrag enthält keine passenden Audiodateien.</p></div>') +
        `<p class="quiet source-note">Quelle: <a href="${esc(online.pageUrl(d.id))}" target="_blank" rel="noopener">Internet Archive</a>${d.license ? `, <a href="${esc(d.license)}" target="_blank" rel="noopener">Creative-Commons-Lizenz</a>` : ''}</p>`,
    });
  },

  library() {
    const sec = prefs.section;
    const names = { songs: 'Songs', albums: 'Alben', artists: 'Künstler', playlists: 'Playlists' };
    const sort = prefs.sort[sec];
    const opt = SORTS[sec].find(o => o.by === sort.by);
    return `<header class="head"><h1>Bibliothek</h1>${sec === 'playlists'
      ? `<button class="icon-btn" data-a="newPlaylist" aria-label="Neue Playlist">${icon('plus')}</button>`
      : `<button class="icon-btn" data-a="import" aria-label="Musik importieren">${icon('plus')}</button>`}</header>
      <div class="segments" role="tablist">${Object.entries(names).map(([k, n]) =>
        `<button role="tab" aria-selected="${k === sec}" data-a="section" data-id="${k}">${n}</button>`).join('')}</div>
      <button class="sort-btn" data-a="sort">${icon('sort')}${opt.label}, ${sort.desc ? opt.down : opt.up}</button>
      ${librarySection(sec)}`;
  },

  album(r) {
    const al = lib.albums().get(r.key);
    if (!al) return null;
    const sum = al.songs.reduce((n, s) => n + s.duration, 0);
    const several = new Set(al.songs.map(s => s.disc || 1)).size > 1;
    return detail({
      cover: img(al.cover, 'hero'), color: coverOf(al.cover).color, title: al.name,
      sub: esc(al.artist), meta: [al.year || '', songCount(al.songs.length), longTime(sum)].filter(Boolean).join(', '),
      menu: `data-a="groupMenu" data-kind="album" data-key="${esc(r.key)}"`, list: 'album',
      body: songList(al.songs, 'album', al.name, { num: s => (several && s.track ? `${s.disc || 1}.${s.track}` : s.track || '–') }),
    });
  },

  artist(r) {
    const ar = lib.artists().get(r.key);
    if (!ar) return null;
    const albums = [...lib.albums().values()].filter(a => a.key !== '-' && a.songs.some(s => lib.artistKey(s) === r.key))
      .sort((a, b) => b.year - a.year);
    return detail({
      cover: img(ar.cover, 'hero round'), color: coverOf(ar.cover).color, title: ar.name, sub: '',
      meta: [plural(albums.length, 'Album', 'Alben'), songCount(ar.songs.length)].join(', '),
      menu: `data-a="groupMenu" data-kind="artist" data-key="${esc(r.key)}"`, list: 'artist',
      body: (albums.length ? `<section><h2>Alben</h2><div class="shelf">${albums.map(a =>
        card(a.cover, a.name, a.year ? String(a.year) : songCount(a.songs.length), `data-a="album" data-key="${esc(a.key)}"`)).join('')}</div></section>` : '') +
        `<section><h2>Songs</h2>${songList(ar.songs, 'artist', ar.name)}</section>`,
    });
  },

  favorites() {
    const songs = lib.favorites();
    if (!songs.length) return topBar() + empty('Noch keine Favoriten', 'Tippe im Player oder im Menü eines Songs auf das Herz.');
    return detail({
      cover: favCover('hero'), color: [150, 18, 34], title: 'Favoriten', sub: '',
      meta: songCount(songs.length), list: 'favorites', body: songList(songs, 'favorites', 'Favoriten'),
    });
  },

  playlist(r) {
    const pl = lib.playlists.get(r.id);
    if (!pl) return null;
    const songs = lib.songsOf(pl.songIds);
    const add = `<button class="btn" data-a="pickSongs" data-id="${pl.id}" aria-label="Songs hinzufügen">${icon('plus')}Hinzufügen</button>`;
    const editing = r.edit && songs.length;
    return detail({
      cover: playlistCover(pl, 'hero'), color: songs.length ? coverOf(songs[0]).color : [43, 33, 35], title: pl.name, sub: '',
      meta: songs.length ? `${songCount(songs.length)}, ${longTime(songs.reduce((n, s) => n + s.duration, 0))}` : 'Noch leer',
      menu: `data-a="playlistMenu" data-id="${pl.id}"`, list: songs.length && !editing ? 'playlist' : '',
      body: songs.length ? `<div class="list-tools">${add}<button class="btn" data-a="editPlaylist">${editing ? 'Fertig' : `${icon('grip')}Bearbeiten`}</button></div>` +
        songList(songs, 'playlist', pl.name, editing ? { grip: true, remove: true, plain: true } : {})
        : `<div class="empty small"><p>Such dir Songs aus deiner Bibliothek aus.</p>${add}</div>`,
    });
  },

  settings() {
    return `${topBar()}<header class="head"><h1>Einstellungen</h1></header>${installHint()}
      <section class="panel"><h2>Speicher</h2><div id="storage"><p class="quiet">Wird berechnet …</p></div>
        <button class="btn" data-a="import">${icon('plus')}Musik importieren</button>
        ${lib.songs.size ? `<button class="btn btn-quiet-danger" data-a="deleteAll">${icon('trash')}Alle Songs löschen</button>` : ''}</section>
      <section class="panel"><h2>Backup</h2>
        <p>Sichert deine Playlists und Favoriten in einer kleinen Datei. Die Musikdateien selbst sind nicht enthalten.</p>
        <button class="btn" data-a="exportBackup">${icon('upload')}Backup exportieren</button>
        <button class="btn" data-a="importBackup">${icon('download')}Backup importieren</button>
        <p class="quiet">Nach einer Neuinstallation: erst die Songs importieren, dann das Backup. Dubeats erkennt die Songs an Dateiname, Titel und Künstler wieder.</p></section>
      <p class="about">${logo('about-logo')}Dubeats ${APP_VERSION}<br>Deine Musik verlässt dieses Gerät nicht.</p>`;
  },
};

function detail({ cover, color, title, sub, meta, menu, list, body }) {
  return `<div class="detail" style="--tint:${tint(color)}">${topBar(menu ? `<button class="icon-btn" ${menu} aria-label="Optionen">${icon('more')}</button>` : '')}
    <div class="detail-head">${cover}<h1>${esc(title)}</h1>${sub ? `<p class="detail-sub">${sub}</p>` : ''}<p class="quiet">${esc(meta)}</p></div>
    ${list ? playButtons(list) : ''}${body}</div>`;
}

/** Dunkelt die Coverfarbe so weit ab, dass weiße Schrift immer lesbar bleibt. */
function tint([r, g, b]) {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) || 1;
  const f = Math.min(1, 74 / lum);
  return `rgb(${Math.round(r * f)} ${Math.round(g * f)} ${Math.round(b * f)})`;
}

const SORTS = {
  songs: [
    { by: 'title', label: 'Titel', up: 'A bis Z', down: 'Z bis A', get: s => s.title },
    { by: 'artist', label: 'Künstler', up: 'A bis Z', down: 'Z bis A', get: lib.artistName },
    { by: 'album', label: 'Album', up: 'A bis Z', down: 'Z bis A', get: lib.albumName },
    { by: 'addedAt', label: 'Hinzugefügt', up: 'älteste zuerst', down: 'neueste zuerst', get: s => s.addedAt, first: true },
    { by: 'playCount', label: 'Wiedergaben', up: 'wenigste zuerst', down: 'meiste zuerst', get: s => s.playCount, first: true },
    { by: 'duration', label: 'Dauer', up: 'kürzeste zuerst', down: 'längste zuerst', get: s => s.duration },
  ],
  albums: [
    { by: 'name', label: 'Titel', up: 'A bis Z', down: 'Z bis A', get: a => a.name },
    { by: 'artist', label: 'Künstler', up: 'A bis Z', down: 'Z bis A', get: a => a.artist },
    { by: 'year', label: 'Jahr', up: 'älteste zuerst', down: 'neueste zuerst', get: a => a.year, first: true },
    { by: 'addedAt', label: 'Hinzugefügt', up: 'älteste zuerst', down: 'neueste zuerst', get: a => a.addedAt, first: true },
  ],
  artists: [
    { by: 'name', label: 'Name', up: 'A bis Z', down: 'Z bis A', get: a => a.name },
    { by: 'count', label: 'Anzahl Songs', up: 'wenigste zuerst', down: 'meiste zuerst', get: a => a.songs.length, first: true },
  ],
  playlists: [
    { by: 'name', label: 'Name', up: 'A bis Z', down: 'Z bis A', get: p => p.name },
    { by: 'updatedAt', label: 'Geändert', up: 'älteste zuerst', down: 'neueste zuerst', get: p => p.updatedAt, first: true },
    { by: 'count', label: 'Anzahl Songs', up: 'wenigste zuerst', down: 'meiste zuerst', get: p => p.songIds.length, first: true },
  ],
};
function sorted(section, items) {
  const { by, desc } = prefs.sort[section];
  const { get } = SORTS[section].find(o => o.by === by);
  const name = x => x.title || x.name;
  return items.sort((a, b) => {
    const x = get(a), y = get(b);
    const c = typeof x === 'string' ? lib.collator.compare(x, y) : x - y;
    return (desc ? -c : c) || lib.collator.compare(name(a), name(b));
  });
}

const artistRow = a => `<li class="row"><button class="row-main" data-a="artist" data-key="${esc(a.key)}">${img(a.cover, 'round')}
  <span class="row-text"><span class="t">${esc(a.name)}</span><span class="s">${songCount(a.songs.length)}</span></span>${icon('chevron', 'dim')}</button></li>`;
const albumCard = a => card(a.cover, a.name, a.artist, `data-a="album" data-key="${esc(a.key)}"`);

function librarySection(sec) {
  if (sec === 'playlists') {
    const favs = lib.favorites();
    const item = (attrs, cover, name, n) => `<li class="row"><button class="row-main tall" ${attrs}>${cover}
      <span class="row-text"><span class="t">${esc(name)}</span><span class="s">${songCount(n)}</span></span>${icon('chevron', 'dim')}</button></li>`;
    return `<ul class="rows">${item('data-a="favorites"', favCover(), 'Favoriten', favs.length)}
      ${sorted('playlists', [...lib.playlists.values()]).map(p => item(`data-a="playlist" data-id="${p.id}"`, playlistCover(p), p.name, lib.songsOf(p.songIds).length)).join('')}</ul>
      <button class="btn wide" data-a="newPlaylist">${icon('plus')}Neue Playlist</button>`;
  }
  if (!lib.songs.size) return empty('Deine Bibliothek ist leer', 'Importiere MP3-, M4A-, WAV- oder ZIP-Dateien, auch mehrere auf einmal.', importButton);
  if (sec === 'songs') {
    const songs = sorted('songs', lib.allSongs());
    return playButtons('songs') + songList(songs, 'songs', 'Alle Songs');
  }
  if (sec === 'albums') return `<div class="grid">${sorted('albums', [...lib.albums().values()]).map(albumCard).join('')}</div>`;
  return `<ul class="rows">${sorted('artists', [...lib.artists().values()]).map(artistRow).join('')}</ul>`;
}

function searchResults(q) {
  if (!lib.songs.size) return empty('Noch nichts zu finden', 'Importiere zuerst ein paar Songs oder such online nach freier Musik.', importButton);
  if (!q.trim()) return `<div class="empty small"><p>${songCount(lib.songs.size)} in deiner Bibliothek. Tippe los, die Treffer erscheinen sofort.</p></div>`;
  const r = lib.search(q);
  if (!r.songs.length && !r.albums.length && !r.artists.length) {
    return `<div class="empty small"><h2>Keine Treffer</h2><p>Zu „${esc(q.trim())}“ gibt es nichts. Prüfe die Schreibweise oder suche nur nach einem Wort.</p><button class="btn" data-a="searchMode" data-id="online">Online suchen</button></div>`;
  }
  const shown = r.songs.slice(0, 100);
  return (r.artists.length ? `<section><h2>Künstler</h2><ul class="rows">${r.artists.slice(0, 5).map(artistRow).join('')}</ul></section>` : '') +
    (r.albums.length ? `<section><h2>Alben</h2><div class="shelf">${r.albums.slice(0, 20).map(albumCard).join('')}</div></section>` : '') +
    (shown.length ? `<section><h2>Songs</h2>${songList(shown, 'search', 'Suche')}${r.songs.length > 100
      ? `<p class="quiet">Die ersten 100 von ${songCount(r.songs.length)}. Tippe mehr ein, um einzugrenzen.</p>` : ''}</section>` : '');
}

/* ----- Online-Suche ----- */

const retryBox = text => `<div class="empty small"><h2>Das hat nicht geklappt</h2><p>${esc(text)}</p><button class="btn" data-a="retryItem">Noch einmal versuchen</button></div>`;

// Songs, die gespeichert werden sollen:
const downloads = new Map(); // Schlüssel -> Song, wartend oder gerade im Download
const savedSources = () => new Set(lib.allSongs().map(s => s.source).filter(Boolean));
const onlineCover = (id, cls = '') => `<img class="cover ${cls}" src="${esc(online.coverUrl(id))}" alt="" loading="lazy" decoding="async">`;

/** Dienste, die das Laden aus fremden Apps nicht erlauben. Dort lädt man selbst und importiert danach. */
function elsewhere(q) {
  const s = encodeURIComponent(q.trim());
  const web = encodeURIComponent(`${q.trim()} Musik offizielle Website`);
  const link = (url, name, note) => `<li><a href="${url}" target="_blank" rel="noopener"><span>${name}<small>${note}</small></span>${icon('chevron', 'dim')}</a></li>`;
  return `<section class="elsewhere"><h2>Auch hier suchen</h2><ul>
    ${link(`https://bandcamp.com/search?q=${s}`, 'Bandcamp', 'Manche Alben gibt es kostenlos')}
    ${link(`https://soundcloud.com/search/sounds?q=${s}`, 'SoundCloud', 'Nur Songs mit Download-Knopf')}
    ${link(`https://duckduckgo.com/?q=${web}`, 'Website des Künstlers', 'Manchmal mit Gratis-Songs')}</ul>
    <button class="btn wide" data-a="howTo">So kommen die Songs in Dubeats</button></section>`;
}
function howTo() {
  openSheet({ title: 'So kommen die Songs in Dubeats', html: `<ol class="steps">
    <li>Such den Song auf der Seite und tippe auf den offiziellen Download-Knopf. Wähle als Format MP3.</li>
    <li>Bei Bandcamp: Steht dort „Name your price“, kannst du oft 0 eingeben. Du lädst dann meist eine ZIP-Datei.</li>
    <li>Bei SoundCloud musst du angemeldet sein. Fehlt der Knopf, tippe in Safari auf das Seitenmenü und auf „Desktop-Website anfordern“. Ist er dann immer noch nicht da, hat der Künstler den Download nicht freigegeben.</li>
    <li>Die Datei landet in der Dateien-App unter „Downloads“.</li>
    <li>Komm hierher zurück und importiere sie. ZIP-Dateien musst du nicht entpacken.</li></ol>
    ${importButton.replace('btn-main', 'btn-main wide')}` });
}

const resultsFor = r => ({ local: () => searchResults(r.q), online: () => onlineResults(r), radio: () => radioResults(r) }[r.mode]());
function onlineResults(r) {
  return onlineBody(r) + (r.q.trim() ? elsewhere(r.q) : '');
}
function onlineBody(r) {
  if (!r.q.trim()) {
    return `<div class="empty small"><p>Such nach einem Künstler: Von den großen gibt es Hörproben von Apple. Freie Musik kannst du ganz hören und zum Teil für unterwegs speichern.</p>
      <p>Dein Suchwort wird dafür an MusicBrainz, Audius und das Internet Archive gesendet.</p></div>`;
  }
  if (r.error) return `<div class="empty small"><h2>Das hat nicht geklappt</h2><p>${esc(r.error)}</p><button class="btn" data-a="retrySearch">Noch einmal versuchen</button></div>`;
  if (!r.items) return '<div class="empty small"><p role="status">Suche läuft …</p></div>';
  const { artists, items, audius } = r.items;
  if (!items.length && !artists.length && !audius.length) return `<div class="empty small"><h2>Keine Treffer</h2><p>Zu „${esc(r.q.trim())}“ haben wir nichts gefunden. Prüfe die Schreibweise oder versuch es mit einem anderen Wort.</p></div>`;
  return (artists.length ? `<section><h2>Künstler</h2><ul class="rows online-artists">${artists.map(artistResult).join('')}</ul></section>` : '') +
    (audius.length ? `<section><h2>Ganze Songs</h2><p class="quiet">Kostenlos bei Audius, solange du online bist.</p>${trackRows(audius)}</section>` : '') +
    (items.length ? `<section><h2>Zum Speichern</h2><p class="quiet">Freie Alben und Aufnahmen aus dem Internet Archive.</p>${onlineList(items)}</section>` : '');
}
const appleNote = '<p class="quiet">Hörproben, bereitgestellt von iTunes. Über den Pfeil findest du den ganzen Song bei Apple Music.</p>';
function artistResult(a) {
  const cover = a.id ? onlineCover(a.id, 'round') : `<img class="cover round" src="${esc(generatedCover(a.name).url)}" alt="">`;
  return `<li class="row"><button class="row-main tall" data-a="onlineArtist" data-id="${esc(a.name)}" data-mbid="${esc(a.mbid || '')}" data-archive="${a.id ? 1 : ''}">${cover}
    <span class="row-text"><span class="t">${esc(a.name)}</span><span class="s">${esc(a.note || 'Künstler')}</span></span>${icon('chevron', 'dim')}</button></li>`;
}
function onlineList(items) {
  return `<ul class="rows online-list">${items.map(x => `<li class="row"><button class="row-main tall" data-a="onlineItem" data-id="${esc(x.id)}">${onlineCover(x.id)}
    <span class="row-text"><span class="t">${esc(x.title)}</span><span class="s">${esc([x.artist, x.year].filter(Boolean).join(', '))}</span></span>${icon('chevron', 'dim')}</button></li>`).join('')}</ul>`;
}

/** Fragt alle Quellen gleichzeitig. Fällt eine aus, zählen die übrigen. */
async function searchEverywhere(q, signal) {
  const all = await Promise.allSettled([online.search(q, signal), catalog.findArtists(q, signal), catalog.audiusSongs(q, signal)]);
  if (all.every(x => x.status === 'rejected')) throw all[0].reason;
  const [archive, artists, audius] = all.map(x => (x.status === 'fulfilled' ? x.value : null));
  const found = archive || { artists: [], items: [] };
  const key = n => lib.normalize(n).replace(/^the /, '');
  const want = key(q);
  const merged = new Map();
  // Gleichnamige Künstler bleiben getrennt, der bekannteste zuerst.
  for (const a of artists || []) merged.set(merged.has(key(a.name)) ? a.mbid : key(a.name), { ...a });
  for (const a of found.artists) {
    if (merged.has(key(a.name))) merged.get(key(a.name)).id = a.id;
    else merged.set(key(a.name), { name: a.name, id: a.id });
  }
  const rank = a => (key(a.name) === want ? 0 : key(a.name).startsWith(want) ? 1 : 2);
  return {
    artists: [...merged.values()].map((a, i) => ({ a, i })).sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i).slice(0, 6).map(x => x.a),
    items: found.items, audius: audius || [],
  };
}
async function loadArtist(r) {
  const [items, details] = await Promise.allSettled([r.archive ? online.artistItems(r.artist) : [], r.mbid ? catalog.artistDetails(r.mbid) : { apple: [], pages: [] }]);
  const failed = [r.archive && items, r.mbid && details].filter(Boolean);
  if (failed.length && failed.every(x => x.status === 'rejected')) throw failed[0].reason;
  return { items: items.value || [], ...(details.value || { apple: [], pages: [] }) };
}

let searchTimer = 0;
let searchAbort = null;
function onlineSearch(r, delay) {
  clearTimeout(searchTimer);
  if (searchAbort) searchAbort.abort();
  r.items = null;
  r.error = '';
  if (!r.q.trim() && r.mode !== 'radio') return;
  const abort = searchAbort = new AbortController();
  const show = () => { if (route() === r && r.mode !== 'local') { $('#results').innerHTML = resultsFor(r); markPreview(); } };
  searchTimer = setTimeout(async () => {
    try { r.items = await (r.mode === 'radio' ? catalog.stations(r.q, abort.signal) : searchEverywhere(r.q, abort.signal)); } catch (err) {
      if (abort.signal.aborted) return;
      r.error = db.explainError(err);
    }
    if (!abort.signal.aborted) show();
  }, delay);
}

async function openOnline(r) {
  go(r);
  await loadItem(r);
}
async function loadItem(r) {
  r.error = '';
  try { r.data = await (r.name === 'onlineArtist' ? loadArtist(r) : online.loadItem(r.id)); } catch (err) { r.error = db.explainError(err); }
  if (route() === r) render();
}

/* ----- Live-Wiedergabe: Radio, Hörproben und Streams aus dem Internet ----- */

const liveAudio = new Audio();
liveAudio.preload = 'none';
let live = null; // { key, kind, title, artist, cover, url, link, playing }
const tracksByKey = new Map(); // alle gerade angezeigten Online-Songs und Sender
let favStations = [];

const fallbackCover = t => generatedCover(`${t.title}|${t.artist || ''}`).url;
const trackCover = (t, cls = '') => `<img class="cover ${cls}" src="${esc(t.cover || fallbackCover(t))}" data-fallback="${esc(fallbackCover(t))}" alt="" loading="lazy" decoding="async">`;
// Senderlogos fehlen oft. Dann das Ersatz-Cover zeigen.
document.addEventListener('error', e => {
  const f = e.target.dataset && e.target.dataset.fallback;
  if (f) { delete e.target.dataset.fallback; e.target.src = f; }
}, true);

function startLive(track) {
  if (player.wantPlay) player.pause();
  live = { ...track, playing: true };
  const mine = live;
  liveAudio.src = track.url;
  liveAudio.play().catch(err => {
    if (err.name === 'AbortError' || live !== mine || err.name === 'NotSupportedError') return; // „error“ meldet sich selbst
    liveFailed();
  });
  if (track.kind === 'radio') catalog.countStation(track.id);
  liveMetadata(mine);
  updatePlayer();
}
function liveFailed() {
  const radio = live && live.kind === 'radio';
  stopLive();
  showError({ userMessage: navigator.onLine === false ? 'Du bist offline. Dafür brauchst du Internet.'
    : radio ? 'Dieser Sender ist gerade nicht erreichbar. Probier einen anderen.' : 'Der Song lässt sich gerade nicht abspielen. Versuche es noch einmal.' });
}
function stopLive() {
  if (!live) return false;
  const was = live.playing;
  live = null;
  liveAudio.pause();
  liveAudio.removeAttribute('src');
  liveAudio.load();
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  player._announce(); // Sperrbildschirm wieder dem eigenen Song überlassen
  player._playbackState();
  shownId = null;
  updatePlayer();
  return was;
}
function pauseLive() {
  live.playing = false;
  liveAudio.pause();
  liveState();
}
function resumeLive() {
  live.playing = true;
  if (live.kind === 'radio') liveAudio.src = live.url; // Radio läuft weiter: beim aktuellen Programm einsteigen
  const mine = live;
  liveAudio.play().catch(err => { if (live === mine && err.name !== 'AbortError' && err.name !== 'NotSupportedError') liveFailed(); });
  liveState();
}
function liveState() {
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = live.playing ? 'playing' : 'paused';
  updatePlayer();
}
/** Tasten auf Sperrbildschirm und Kopfhörer. Ohne Aktion: läuft gerade etwas live? */
function liveControl(action) {
  if (!live) return false;
  if (action === 'play') resumeLive();
  else if (action === 'pause') pauseLive();
  else if (action === 'stop') return stopLive();
  return true;
}
async function liveMetadata(t) {
  if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
  const base = { title: t.title, artist: t.artist || '', album: t.kind === 'radio' ? 'Radio' : t.album || '' };
  navigator.mediaSession.metadata = new MediaMetadata(base);
  try { navigator.mediaSession.setPositionState(); } catch { /* unkritisch */ }
  const src = t.cover || await artworkDataUrl({ title: t.title, artist: t.artist || '', album: '' }).catch(() => '');
  if (live === t && src) navigator.mediaSession.metadata = new MediaMetadata({ ...base, artwork: [{ src, sizes: '512x512' }] });
}
liveAudio.addEventListener('ended', () => { if (live) stopLive(); });
liveAudio.addEventListener('error', () => { if (live && liveAudio.getAttribute('src')) liveFailed(); });
liveAudio.addEventListener('playing', () => { if (live) { live.playing = true; liveState(); } });
liveAudio.addEventListener('pause', () => { // z. B. Anruf oder gezogene Kopfhörer
  if (live && live.playing && liveAudio.paused && !liveAudio.ended && liveAudio.currentTime > 0) { live.playing = false; liveState(); }
});
liveAudio.addEventListener('timeupdate', () => {
  if (!live) return;
  const d = liveAudio.duration;
  $('#mini-bar').style.transform = `scaleX(${Number.isFinite(d) && d ? liveAudio.currentTime / d : 1})`;
  player._checkSleep();
});

function preview(track) {
  if (live && live.key === track.key) { if (live.playing) pauseLive(); else resumeLive(); } else startLive(track);
}
function markPreview() {
  document.querySelectorAll('[data-track]').forEach(el => {
    const on = Boolean(live && el.dataset.track === live.key);
    el.classList.toggle('current', on);
    $('.preview-icon', el).innerHTML = icon(on && live.playing ? 'pause' : 'play');
  });
}

const LINK_NAME = { apple: 'Bei Apple Music ansehen', audius: 'Bei Audius ansehen', radio: 'Website des Senders' };
function trackRow(t) {
  tracksByKey.set(t.key, t);
  const fav = t.kind === 'radio' && favStations.some(s => s.key === t.key);
  const right = t.kind === 'radio'
    ? `<button class="icon-btn heart ${fav ? 'on' : ''}" data-a="favStation" data-key="${esc(t.key)}" aria-pressed="${fav}" aria-label="${esc(t.title)} als Lieblingssender">${icon('heart')}</button>`
    : `<a class="icon-btn" href="${esc(t.link)}" target="_blank" rel="noopener" aria-label="${esc(t.title)}: ${LINK_NAME[t.kind]}">${icon('external')}</a>`;
  const sub = [t.artist, t.duration ? time(t.duration) : ''].filter(Boolean).join(', ');
  return `<li class="row" data-track="${esc(t.key)}"><button class="row-main" data-a="preview" data-key="${esc(t.key)}" aria-label="${esc(t.title)} abspielen">
    <span class="art">${trackCover(t)}<span class="preview-icon">${icon('play')}</span></span>
    <span class="row-text"><span class="t">${esc(t.title)}</span><span class="s">${esc(sub)}</span></span></button>${right}</li>`;
}
const trackRows = list => `<ul class="rows">${list.map(trackRow).join('')}</ul>`;

function liveMenu() {
  const t = live;
  openMenu(t.kind === 'radio' ? 'Radio' : t.kind === 'apple' ? 'Hörprobe' : 'Online-Song', [
    t.kind === 'radio' && { icon: 'heart', label: favStations.some(s => s.key === t.key) ? 'Aus Lieblingssendern entfernen' : 'Zu Lieblingssendern', run: guard(() => toggleStation(t)) },
    { icon: 'moon', label: 'Sleep-Timer', note: sleepLeft(), run: () => actions.sleep() },
    t.link && LINK_NAME[t.kind] && { icon: 'external', label: LINK_NAME[t.kind], run: () => { window.open(t.link, '_blank', 'noopener'); } },
    { icon: 'close', label: 'Beenden', run: () => stopLive() },
  ], `<div class="menu-head">${trackCover(t)}<div class="row-text"><span class="t">${esc(t.title)}</span><span class="s">${esc(t.artist || '')}</span></div></div>`);
}
async function toggleStation(t) {
  const had = favStations.some(s => s.key === t.key);
  const { playing, ...station } = t;
  const next = had ? favStations.filter(s => s.key !== t.key) : [station, ...favStations];
  await db.setSetting('stations', next);
  favStations = next;
  toast(had ? 'Aus Lieblingssendern entfernt' : 'Zu Lieblingssendern hinzugefügt');
  render();
}

/* ----- Radio ----- */

const GENRES = ['Deutschrap', 'Hip Hop', 'Charts', 'Pop', 'Rock', 'Dance', 'Techno', 'R&B', 'Schlager', 'Oldies', 'Chillout', 'Jazz'];
function radioResults(r) {
  const chips = `<div class="chips">${GENRES.map(g => `<button data-a="genre" data-id="${esc(g)}" aria-pressed="${r.q === g}">${esc(g)}</button>`).join('')}</div>`;
  const mine = !r.q.trim() && favStations.length ? `<section><h2>Lieblingssender</h2>${trackRows(favStations)}</section>` : '';
  let body;
  if (r.error) body = `<div class="empty small"><h2>Das hat nicht geklappt</h2><p>${esc(r.error)}</p><button class="btn" data-a="retrySearch">Noch einmal versuchen</button></div>`;
  else if (!r.items) body = '<div class="empty small"><p role="status">Sender werden gesucht …</p></div>';
  else if (!r.items.length) body = '<div class="empty small"><h2>Kein Sender gefunden</h2><p>Such nach einem Sendernamen oder tippe oben auf eine Musikrichtung.</p></div>';
  else body = `<section><h2>${r.q.trim() ? 'Sender' : 'Beliebt in Deutschland'}</h2>${trackRows(r.items)}</section>`;
  return chips + mine + body;
}

let downloadAbort = null;
async function saveTracks(tracks) {
  if (importing && !downloadAbort) { toast('Es läuft schon ein Import. Warte, bis er fertig ist.'); return; }
  tracks.forEach(t => downloads.set(t.key, t));
  const refresh = () => { if (route().name === 'online') render(); };
  refresh();
  if (downloadAbort) return; // läuft schon und nimmt die neuen Songs mit
  importing = true;
  const abort = downloadAbort = new AbortController();
  $('#progress').hidden = false;
  document.body.classList.add('has-progress');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  let added = 0;
  const failed = [];
  try {
    while (downloads.size && !abort.signal.aborted) {
      const [key, t] = downloads.entries().next().value;
      $('#progress-title').textContent = downloads.size > 1 ? `Speichere, noch ${songCount(downloads.size)}` : 'Speichere Song';
      $('#progress-file').textContent = t.title;
      $('#progress-bar').style.width = '0%';
      let full = false;
      try {
        const file = await online.download(t, abort.signal, f => { $('#progress-bar').style.width = `${f * 100}%`; });
        await lib.importOne(file, { ...t, getCover: () => online.loadCover(t.coverUrl, abort.signal) });
        added++;
      } catch (err) {
        if (!abort.signal.aborted) {
          console.warn('Download fehlgeschlagen:', t.url, err);
          failed.push(`${t.title}: ${db.explainError(err)}`);
          full = Boolean(err && err.name === 'QuotaExceededError');
        }
      }
      downloads.delete(key);
      if (full) downloads.clear();
      refresh();
    }
  } finally {
    downloads.clear();
    downloadAbort = null;
    importing = false;
    $('#progress').hidden = true;
    document.body.classList.remove('has-progress');
    refresh();
  }
  if (failed.length > 1) {
    dialog({ title: `${songCount(failed.length)} nicht gespeichert`, text: `${songCount(added)} gespeichert.`, ok: 'Verstanden', cancel: '',
      html: `<ul class="fail-list">${failed.slice(0, 30).map(f => `<li>${esc(f)}</li>`).join('')}</ul>` });
  } else if (failed.length) toast(failed[0], { error: true });
  else toast(abort.signal.aborted ? `Abgebrochen. ${songCount(added)} gespeichert.` : `${songCount(added)} in deiner Bibliothek gespeichert`);
}

function render(anim = '') {
  const r = route();
  const html = views[r.name](r);
  if (html === null) { stacks[tab].pop(); render(anim); return; } // z. B. Album wurde gelöscht
  const top = anim === 'push' ? 0 : anim ? r.scroll || 0 : view.scrollTop;
  view.innerHTML = `<div class="page ${anim}">${html}</div>`;
  view.scrollTop = top;
  $('#tabs').querySelectorAll('button').forEach(b => {
    if (b.dataset.id === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (r.name === 'playlist' && r.edit) {
    const list = $('.rows', view);
    if (list) makeSortable(list, view, guard((from, to) => movePlaylistSong(r.id, from, to)));
  }
  if (r.name === 'settings') showStorage();
  if (r.name === 'search') bindSearch(r);
  markPreview();
  markPlaying();
}

function bindSearch(r) {
  const input = $('#q');
  input.addEventListener('input', () => {
    r.q = input.value;
    if (r.mode !== 'local') onlineSearch(r, 700);
    $('#results').innerHTML = resultsFor(r);
    $('#q-clear').hidden = !r.q;
    markPlaying();
    markPreview();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
}

async function showStorage() {
  let est = null;
  try { est = await navigator.storage.estimate(); } catch { /* ältere iOS-Versionen */ }
  const box = $('#storage');
  if (!box) return;
  const music = lib.usedBytes();
  let html = `<p class="storage-big"><strong>${bytes(music)}</strong> ${lib.songs.size === 1 ? 'belegt 1 Song' : `belegen ${songCount(lib.songs.size)}`}</p>`;
  if (est && est.quota) {
    const used = Math.max(est.usage || 0, music);
    html += `<div class="bar"><i style="width:${Math.max(0.5, Math.min(100, used / est.quota * 100))}%"></i></div>
      <p class="quiet">Insgesamt nutzt Dubeats ${bytes(used)}. Der Browser erlaubt bis zu ${bytes(est.quota)}, sofern auf dem Gerät so viel frei ist.</p>`;
  }
  box.innerHTML = html;
}

/* ================= Player-Anbindung ================= */

const player = new Player($('#audio'), {
  getSong: id => lib.songs.get(id),
  loadFile: lib.loadFile,
  onChange: () => { if (player.wantPlay && live) stopLive(); updatePlayer(); saveSession(); },
  onTime: updateTime,
  onStarted: guard(async song => { song.lastPlayed = Date.now(); await lib.saveSong(song); refreshHome(); }),
  onCounted: guard(async song => { song.playCount++; await lib.saveSong(song); refreshHome(); }),
  onDuration: (song, d) => {
    if (Math.abs((song.duration || 0) - d) < 1) return;
    song.duration = d;
    lib.saveSong(song).catch(() => {});
  },
  live: liveControl,
  onError: showError,
  onSleep: () => toast('Sleep-Timer: Wiedergabe angehalten'),
});

/** Die Startseite nur neu zeichnen, wenn sie sichtbar ist und niemand gerade wischt. */
function refreshHome() {
  if (route().name !== 'home' || document.hidden) return;
  const pos = [...view.querySelectorAll('.shelf')].map(s => s.scrollLeft);
  render();
  view.querySelectorAll('.shelf').forEach((s, i) => { s.scrollLeft = pos[i] || 0; });
}

let sessionTimer = 0;
function saveSession(now = false) {
  if (!ready) return;
  clearTimeout(sessionTimer);
  const save = () => db.setSetting('session', player.serialize()).catch(() => {});
  if (now) save(); else sessionTimer = setTimeout(save, 600);
}
let ready = false;
let lastSaved = 0;

let shownId = null;
function playButton(id, playing) {
  const b = $(id);
  if (b.dataset.state === String(playing)) return;
  b.dataset.state = String(playing);
  b.innerHTML = icon(playing ? 'pause' : 'play');
  b.setAttribute('aria-label', playing ? 'Pause' : 'Abspielen');
}
function updatePlayer() {
  markPreview();
  $('#mini-next').innerHTML = icon(live ? 'close' : 'next');
  $('#mini-next').setAttribute('aria-label', live ? 'Beenden' : 'Nächster Song');
  if (live) {
    const m = $('#mini');
    m.hidden = false;
    document.body.classList.add('has-mini');
    if (shownId !== live.key) {
      shownId = live.key;
      $('#mini-cover').dataset.fallback = fallbackCover(live);
      $('#mini-cover').src = live.cover || fallbackCover(live);
      $('#mini-title').textContent = live.title;
      $('#mini-artist').textContent = { radio: 'Radio, live', apple: `Hörprobe, ${live.artist}` }[live.kind] || live.artist;
      $('#mini-bar').style.transform = 'scaleX(0)';
    }
    playButton('#mini-play', live.playing);
    updateSleep();
    markPlaying();
    return;
  }
  const song = player.song;
  $('#mini').hidden = !song;
  document.body.classList.toggle('has-mini', Boolean(song));
  if (!song) { shownId = null; closePlayer(); markPlaying(); updateQueueSheet(); return; }

  if (shownId !== song.id) {
    shownId = song.id;
    const c = coverOf(song);
    $('#mini-cover').src = c.url;
    $('#mini-title').textContent = $('#p-title').textContent = song.title;
    $('#mini-artist').textContent = lib.artistName(song);
    $('#p-artist').textContent = lib.artistName(song) + (song.album ? ` · ${song.album}` : '');
    $('#player').style.setProperty('--tint', tint(c.color));
    const big = $('#p-cover');
    big.src = c.url;
    largeCoverUrl(song).then(url => { if (shownId === song.id && url !== c.url) big.src = url; }).catch(() => {});
  }
  const playing = player.wantPlay;
  playButton('#mini-play', playing);
  playButton('#p-play', playing);
  $('#player').classList.toggle('playing', playing);
  $('#p-label').textContent = player.label || 'Warteschlange';
  const sh = $('#p-shuffle');
  sh.setAttribute('aria-pressed', player.shuffle);
  sh.setAttribute('aria-label', player.shuffle ? 'Zufallswiedergabe ausschalten' : 'Zufallswiedergabe einschalten');
  const rp = $('#p-repeat');
  rp.innerHTML = icon(player.repeat === 'one' ? 'repeatOne' : 'repeat');
  rp.setAttribute('aria-pressed', player.repeat !== 'off');
  rp.setAttribute('aria-label', { off: 'Wiederholen: aus', all: 'Wiederholen: alle Songs', one: 'Wiederholen: ein Song' }[player.repeat]);
  const h = $('#p-heart');
  h.classList.toggle('on', Boolean(song.fav));
  h.setAttribute('aria-pressed', Boolean(song.fav));
  h.setAttribute('aria-label', song.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen');
  updateSleep();
  markPlaying();
  updateTime();
  updateQueueSheet();
}

function sleepLeft() {
  if (!player.sleep) return '';
  if (player.sleep.endOfSong) return 'Bis Songende';
  const s = Math.max(0, Math.ceil((player.sleep.until - Date.now()) / 1000));
  return 'Noch ' + time(s);
}
let sleepText = null;
function updateSleep() {
  const text = sleepLeft();
  if (text === sleepText) return;
  sleepText = text;
  const b = $('#p-sleep');
  b.innerHTML = icon('moon') + `<span>${text || 'Sleep-Timer'}</span>`;
  b.classList.toggle('on', Boolean(text));
}
setInterval(updateSleep, 1000);

const setTime = (pos, dur) => {
  const f = dur ? Math.min(1, pos / dur) : 0;
  $('#seek-fill').style.transform = `scaleX(${f})`;
  $('#seek-knob').style.left = `${f * 100}%`;
  $('#p-pos').textContent = time(pos);
};
function updateTime() {
  const dur = player.duration;
  const pos = player.position;
  if (!live) $('#mini-bar').style.transform = `scaleX(${dur ? Math.min(1, pos / dur) : 0})`;
  $('#p-dur').textContent = time(dur);
  if (!slider.active) setTime(pos, dur);
  const s = $('#seek');
  s.setAttribute('aria-valuemax', Math.round(dur));
  s.setAttribute('aria-valuenow', Math.round(pos));
  s.setAttribute('aria-valuetext', `${time(pos)} von ${time(dur)}`);
  if (Date.now() - lastSaved > 5000) { lastSaved = Date.now(); saveSession(); }
}
const slider = makeSlider($('#seek'), {
  onInput: f => setTime(f * player.duration, player.duration),
  onCommit: f => player.seek(f * player.duration),
});
$('#seek').addEventListener('keydown', e => {
  const step = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5 }[e.key];
  if (step) { e.preventDefault(); player.seek(player.position + step); }
});

function markPlaying() {
  const id = player.song && !live ? player.song.id : '';
  document.querySelectorAll('[data-song]').forEach(el => el.classList.toggle('current', el.dataset.song === id));
}

function openPlayer() {
  if (!player.song) return;
  const p = $('#player');
  p.inert = false;
  p.classList.add('open');
  refreshLayers();
  $('#p-down').focus({ preventScroll: true });
}
function closePlayer() {
  $('#player').classList.remove('open');
  refreshLayers();
}
dragToClose($('#player'), $('#player'), closePlayer, '.seek, .controls, .player-foot');

/* ----- Warteschlange ----- */

let queueSheet = null;
function queueHtml() {
  const cur = player.song;
  const upcoming = player.queue.slice(player.index + 1);
  if (!cur) return '';
  return `<h3>Jetzt läuft</h3><ul class="rows">${row(cur, 0, '', { plain: true })}</ul>
    <h3>Als Nächstes${upcoming.length ? '<button class="link" data-a="clearQueue">Leeren</button>' : ''}</h3>
    ${upcoming.length ? `<ul class="rows" id="queue-list">${upcoming.map((e, i) => {
      const s = lib.songs.get(e.id);
      const at = player.index + 1 + i;
      return `<li class="row" data-sort><button class="icon-btn minus" data-a="queueRemove" data-i="${at}" aria-label="${esc(s.title)} aus der Warteschlange entfernen">${icon('minus')}</button>
        <button class="row-main" data-a="queuePlay" data-i="${at}" aria-label="${esc(s.title)} abspielen">${img(s)}<span class="row-text"><span class="t">${esc(s.title)}</span><span class="s">${esc(lib.artistName(s))}</span></span></button>
        <button class="icon-btn grip" aria-label="${esc(s.title)} verschieben, Pfeiltasten nutzen">${icon('grip')}</button></li>`;
    }).join('')}</ul>` : `<p class="quiet">Danach kommt nichts mehr${player.repeat === 'all' ? ', die Liste beginnt von vorn' : ''}. Über das Menü eines Songs kannst du ihn hier einreihen.</p>`}`;
}
const queueSignature = () => [player.index, player.repeat, ...player.queue.map(e => e.k)].join();
function updateQueueSheet() {
  if (!queueSheet || queueSheet.sig === queueSignature()) return;
  if (!player.song) { queueSheet.close(); return; }
  queueSheet.sig = queueSignature();
  queueSheet.body.innerHTML = queueHtml();
  markPlaying();
  const list = $('#queue-list', queueSheet.body);
  if (list) makeSortable(list, queueSheet.body, (from, to) => player.move(player.index + 1 + from, player.index + 1 + to));
}
function openQueue() {
  queueSheet = openSheet({ title: 'Warteschlange', html: '', cls: 'full', onClose: () => { queueSheet = null; } });
  updateQueueSheet();
}

/* ================= Songs, Playlists, Favoriten ================= */

async function toggleFavorite(song) {
  await lib.setFavorite(song, !song.fav);
  toast(song.fav ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt');
  updatePlayer();
  render();
}

function songMenu(song) {
  const album = lib.albumOf(song);
  openMenu('Song', [
    { icon: 'heart', label: song.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen', run: guard(() => toggleFavorite(song)) },
    { icon: 'playNext', label: 'Als Nächstes spielen', run: () => { player.addNext([song.id]); toast('Spielt als Nächstes'); } },
    { icon: 'queue', label: 'Ans Ende der Warteschlange', run: () => { player.addLast([song.id]); toast('Zur Warteschlange hinzugefügt'); } },
    { icon: 'list', label: 'Zu Playlist hinzufügen', run: () => choosePlaylist([song.id]) },
    song.album && album && { icon: 'album', label: 'Album anzeigen', run: () => { closeAll(); go({ name: 'album', key: album.key }); } },
    song.artist && { icon: 'person', label: 'Künstler anzeigen', run: () => { closeAll(); go({ name: 'artist', key: lib.artistKey(song) }); } },
    { icon: 'trash', label: 'Song löschen', danger: true, run: guard(() => confirmDelete([song], `„${song.title}“ löschen?`)) },
  ], `<div class="menu-head">${img(song)}<div class="row-text"><span class="t">${esc(song.title)}</span>
    <span class="s">${esc(lib.artistName(song))}</span><span class="s">${esc(lib.albumName(song))}, ${time(song.duration)}, ${bytes(song.size)}</span></div></div>`);
}
function closeAll() { while (closeTopSheet()); closePlayer(); }

async function confirmDelete(songs, title) {
  const size = bytes(songs.reduce((n, s) => n + s.size, 0));
  const yes = await dialog({
    title, danger: true, ok: songs.length === 1 ? 'Löschen' : `${songCount(songs.length)} löschen`,
    text: `${songs.length === 1 ? 'Der Song verschwindet' : 'Die Songs verschwinden'} auch aus Playlists und Favoriten. Das gibt ${size} frei. Deine Originaldateien in der Dateien-App bleiben unberührt.`,
  });
  if (!yes) return;
  const ids = songs.map(s => s.id);
  await lib.deleteSongs(ids);
  player.forget(ids);
  render();
  toast(songs.length === 1 ? 'Song gelöscht' : `${songCount(songs.length)} gelöscht`);
}

function choosePlaylist(ids) {
  const all = [...lib.playlists.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  openMenu('Zu Playlist hinzufügen', [
    { icon: 'plus', label: 'Neue Playlist', run: guard(() => newPlaylist(ids)) },
    ...all.map(p => ({
      icon: 'list', label: p.name, note: songCount(p.songIds.length),
      run: guard(async () => {
        const n = await lib.addToPlaylist(p.id, ids);
        toast(n ? `${songCount(n)} zu „${p.name}“ hinzugefügt` : `Schon in „${p.name}“ enthalten`);
        render();
      }),
    })),
  ]);
}

async function newPlaylist(ids = []) {
  const name = await dialog({ title: 'Neue Playlist', input: '', ok: 'Erstellen' });
  if (!name) return;
  const pl = await lib.createPlaylist(name, ids);
  if (ids.length) { toast(`„${name}“ mit ${songCount(pl.songIds.length)} erstellt`); render(); } else go({ name: 'playlist', id: pl.id });
}

async function movePlaylistSong(id, from, to) {
  const pl = lib.playlists.get(id);
  const ids = lib.songsOf(pl.songIds).map(s => s.id);
  ids.splice(to, 0, ...ids.splice(from, 1));
  const saving = lib.savePlaylist({ ...pl, songIds: ids });
  await saving;
  render();
}

function pickSongs(id) {
  const pl = lib.playlists.get(id);
  if (!lib.songs.size) { toast('Importiere zuerst Musik.'); return; }
  const inside = new Set(pl.songIds);
  const all = lib.allSongs().filter(s => !inside.has(s.id)).sort((a, b) => lib.collator.compare(a.title, b.title));
  if (!all.length) { toast('Alle Songs sind schon in dieser Playlist.'); return; }
  const picked = new Set();
  const sheet = openSheet({
    title: 'Songs hinzufügen', cls: 'full',
    html: `<div class="search-box">${icon('search')}<input type="search" placeholder="Bibliothek durchsuchen" aria-label="Bibliothek durchsuchen" autocomplete="off" autocorrect="off" spellcheck="false"></div>
      <ul class="rows picks"></ul><div class="sheet-foot"><button class="btn btn-main wide" disabled></button></div>`,
  });
  const list = $('.picks', sheet.body);
  const done = $('.sheet-foot button', sheet.body);
  const draw = q => {
    const words = lib.normalize(q).split(/\s+/).filter(Boolean);
    const hits = all.filter(s => { const t = lib.normalize(`${s.title} ${s.artist} ${s.album}`); return words.every(w => t.includes(w)); });
    list.innerHTML = hits.length ? hits.map(s => `<li class="row"><button class="row-main" role="checkbox" aria-checked="${picked.has(s.id)}" data-pick="${s.id}">${img(s)}
      <span class="row-text"><span class="t">${esc(s.title)}</span><span class="s">${esc(lib.artistName(s))}</span></span><span class="tick">${icon('check')}</span></button></li>`).join('')
      : '<li class="quiet">Keine Treffer</li>';
  };
  const count = () => { done.disabled = !picked.size; done.textContent = picked.size ? `${songCount(picked.size)} hinzufügen` : 'Songs auswählen'; };
  $('input', sheet.body).addEventListener('input', e => draw(e.target.value));
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const s = b.dataset.pick;
    if (!picked.delete(s)) picked.add(s);
    b.setAttribute('aria-checked', picked.has(s));
    count();
  });
  done.addEventListener('click', guard(async () => {
    done.disabled = true;
    const n = await lib.addToPlaylist(id, [...picked]);
    sheet.close();
    render();
    toast(`${songCount(n)} hinzugefügt`);
  }));
  draw('');
  count();
}

function playlistMenu(id) {
  const pl = lib.playlists.get(id);
  const ids = lib.songsOf(pl.songIds).map(s => s.id);
  openMenu(pl.name, [
    ids.length && { icon: 'playNext', label: 'Als Nächstes spielen', run: () => { player.addNext(ids); toast('Spielt als Nächstes'); } },
    ids.length && { icon: 'queue', label: 'Ans Ende der Warteschlange', run: () => { player.addLast(ids); toast('Zur Warteschlange hinzugefügt'); } },
    { icon: 'pencil', label: 'Umbenennen', run: guard(async () => {
      const name = await dialog({ title: 'Playlist umbenennen', input: pl.name, ok: 'Speichern' });
      if (!name) return;
      await lib.savePlaylist({ ...lib.playlists.get(id), name });
      render();
    }) },
    { icon: 'trash', label: 'Playlist löschen', danger: true, run: guard(async () => {
      if (!await dialog({ title: `„${pl.name}“ löschen?`, text: 'Die Songs bleiben in deiner Bibliothek.', ok: 'Löschen', danger: true })) return;
      await lib.deletePlaylist(id);
      render('pop');
      toast('Playlist gelöscht');
    }) },
  ]);
}

function groupMenu(kind, key) {
  const g = (kind === 'album' ? lib.albums() : lib.artists()).get(key);
  const ids = g.songs.map(s => s.id);
  openMenu(g.name, [
    { icon: 'playNext', label: 'Als Nächstes spielen', run: () => { player.addNext(ids); toast('Spielt als Nächstes'); } },
    { icon: 'queue', label: 'Ans Ende der Warteschlange', run: () => { player.addLast(ids); toast('Zur Warteschlange hinzugefügt'); } },
    { icon: 'list', label: 'Zu Playlist hinzufügen', run: () => choosePlaylist(ids) },
    { icon: 'trash', label: kind === 'album' ? 'Album löschen' : 'Alle Songs löschen', danger: true, run: guard(() => confirmDelete(g.songs.slice(), `„${g.name}“ löschen?`)) },
  ]);
}

/* ================= Import und Backup ================= */

let importing = false;
let cancelImport = false;

async function runImport(files) {
  if (!files.length) return;
  if (importing) { toast('Es läuft schon ein Import. Warte, bis er fertig ist.'); return; }
  importing = true;
  cancelImport = false;
  $('#progress').hidden = false;
  document.body.classList.add('has-progress');
  try {
    // Bittet das System, die Musik nicht automatisch zu löschen.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const res = await lib.importFiles(files, {
      isCancelled: () => cancelImport,
      onProgress: (i, n, name) => {
        $('#progress-title').textContent = `Importiere ${i + 1} von ${n}`;
        $('#progress-file').textContent = name;
        $('#progress-bar').style.width = `${(i / n) * 100}%`;
      },
    });
    render();
    const dup = res.duplicates ? `${songCount(res.duplicates)} ${res.duplicates === 1 ? 'war' : 'waren'} schon da.` : '';
    if (res.failed.length) {
      const list = res.failed.slice(0, 30).map(f => `<li><strong>${esc(f.name)}</strong><span>${esc(f.reason)}</span></li>`).join('');
      dialog({
        title: res.full ? 'Speicher voll' : `${plural(res.failed.length, 'Datei wurde', 'Dateien wurden')} nicht importiert`,
        text: [`${songCount(res.added)} importiert.`, dup].filter(Boolean).join(' '),
        html: `<ul class="fail-list">${list}${res.failed.length > 30 ? `<li>und ${res.failed.length - 30} weitere</li>` : ''}</ul>`,
        ok: 'Verstanden', cancel: '',
      });
    } else toast([res.cancelled ? 'Import abgebrochen.' : '', `${songCount(res.added)} importiert.`, dup].filter(Boolean).join(' '));
  } finally {
    importing = false;
    $('#progress').hidden = true;
    document.body.classList.remove('has-progress');
  }
}

async function exportBackup() {
  const data = lib.createBackup();
  if (!data.favorites.length && !data.playlists.length) { toast('Es gibt noch keine Playlists oder Favoriten zum Sichern.'); return; }
  const name = `dubeats-backup-${new Date().toLocaleDateString('sv-SE')}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
  if (isIos && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      toast('Backup übergeben');
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // bewusst abgebrochen
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Backup gespeichert');
}

async function importBackup(file) {
  const r = await lib.restoreBackup(await file.text());
  updatePlayer();
  render();
  if (r.missing) {
    await dialog({
      title: 'Backup teilweise eingespielt', cancel: '', ok: 'Verstanden',
      text: `${plural(r.playlists, 'Playlist', 'Playlists')} und ${plural(r.favorites, 'neuer Favorit', 'neue Favoriten')} übernommen. ${plural(r.missing, 'Song fehlt', 'Songs fehlen')} in deiner Bibliothek. Importiere die fehlenden Dateien und spiele das Backup danach noch einmal ein.`,
    });
  } else toast(`Backup eingespielt: ${plural(r.playlists, 'Playlist', 'Playlists')}, ${plural(r.favorites, 'neuer Favorit', 'neue Favoriten')}`);
}

/* ================= Aktionen (data-a) ================= */

const actions = {
  tab: d => switchTab(d.id),
  back,
  settings: () => go({ name: 'settings' }),
  favorites: () => go({ name: 'favorites' }),
  album: d => go({ name: 'album', key: d.key }),
  artist: d => go({ name: 'artist', key: d.key }),
  playlist: d => go({ name: 'playlist', id: d.id }),
  section: d => { prefs.section = d.id; savePrefs(); view.scrollTop = 0; render(); },
  sort: () => {
    const sort = prefs.sort[prefs.section];
    openMenu('Sortieren nach', SORTS[prefs.section].map(o => ({
      label: o.label, checked: o.by === sort.by, note: o.by === sort.by ? (sort.desc ? o.down : o.up) : '',
      run: () => {
        prefs.sort[prefs.section] = o.by === sort.by ? { by: o.by, desc: !sort.desc } : { by: o.by, desc: Boolean(o.first) };
        savePrefs();
        render();
      },
    })), '<p class="quiet">Noch einmal auf den gewählten Eintrag tippen kehrt die Reihenfolge um.</p>');
  },
  clearSearch: () => { route().q = ''; if (route().mode !== 'local') onlineSearch(route(), 0); render(); $('#q').focus(); },

  searchMode: d => { const r = route(); r.mode = d.id; r.items = null; if (d.id !== 'local') onlineSearch(r, 0); render(); },
  howTo,
  retrySearch: () => { onlineSearch(route(), 0); render(); },
  onlineItem: d => openOnline({ name: 'online', id: d.id }),
  onlineArtist: d => openOnline({ name: 'onlineArtist', artist: d.id, mbid: d.mbid, archive: Boolean(d.archive) }),
  retryItem: () => { const r = route(); const p = loadItem(r); render(); return p; },
  preview: d => { const t = tracksByKey.get(d.key); if (t) preview(t); },
  favStation: d => toggleStation(tracksByKey.get(d.key)),
  genre: d => { const r = route(); r.q = r.q === d.id ? '' : d.id; onlineSearch(r, 0); render(); },
  saveTrack: d => saveTracks([route().data.tracks[d.i]]),
  saveAll: async () => {
    const { data } = route();
    const saved = savedSources();
    const open = data.tracks.filter(t => !saved.has(t.key) && !downloads.has(t.key));
    const size = open.reduce((n, t) => n + t.size, 0);
    if (await dialog({ title: `${songCount(open.length)} speichern?`, text: `${size ? `Das sind etwa ${bytes(size)}. ` : ''}Nutze am besten WLAN und lass die App dabei geöffnet.`, ok: 'Speichern' })) await saveTracks(open);
  },

  playRow: d => { const l = lists[d.list]; player.playList(l.ids, Number(d.i), { label: l.label }); },
  playAll: d => { const l = lists[d.list]; player.playList(l.ids, 0, { shuffle: false, label: l.label }); },
  shuffleAll: d => { const l = lists[d.list]; player.playList(l.ids, null, { shuffle: true, label: l.label }); },
  toggle: () => { if (live) preview(live); else player.toggle(); },
  next: () => { if (live) stopLive(); else player.next(); },
  prev: () => player.prev(),
  shuffle: () => { player.toggleShuffle(); toast(player.shuffle ? 'Zufallswiedergabe an' : 'Zufallswiedergabe aus'); },
  repeat: () => { player.cycleRepeat(); toast({ off: 'Wiederholen aus', all: 'Alle Songs wiederholen', one: 'Diesen Song wiederholen' }[player.repeat]); },
  openPlayer: () => { if (live) liveMenu(); else openPlayer(); }, closePlayer,
  favCurrent: () => player.song && toggleFavorite(player.song),
  currentMenu: () => player.song && songMenu(player.song),
  sleep: () => openMenu('Sleep-Timer', [
    ...[5, 15, 30, 45, 60, 90].map(m => ({ icon: 'moon', label: `${m} Minuten`, run: () => { player.setSleep(m); toast(`Musik stoppt in ${m} Minuten`); } })),
    !live && { icon: 'note', label: 'Am Ende dieses Songs', checked: Boolean(player.sleep && player.sleep.endOfSong), run: () => { player.setSleep('song'); toast('Musik stoppt nach diesem Song'); } },
    player.sleep && { icon: 'close', label: 'Timer ausschalten', note: sleepLeft(), danger: true, run: () => { player.setSleep(0); toast('Sleep-Timer aus'); } },
  ]),
  queue: openQueue,
  queuePlay: d => player.playAt(Number(d.i)),
  queueRemove: d => player.removeAt(Number(d.i)),
  clearQueue: () => player.clearUpcoming(),

  songMenu: d => { const s = lib.songs.get(d.id); if (s) songMenu(s); },
  groupMenu: d => groupMenu(d.kind, d.key),
  playlistMenu: d => playlistMenu(d.id),
  newPlaylist: () => newPlaylist(),
  pickSongs: d => pickSongs(d.id),
  editPlaylist: () => { route().edit = !route().edit; render(); },
  removeFromPlaylist: async d => {
    const pl = lib.playlists.get(route().id);
    const songIds = lib.songsOf(pl.songIds).map(s => s.id);
    songIds.splice(Number(d.i), 1);
    await lib.savePlaylist({ ...pl, songIds });
    render();
  },

  import: () => $('#pick-music').click(),
  cancelImport: () => { cancelImport = true; if (downloadAbort) downloadAbort.abort(); $('#progress-title').textContent = 'Wird abgebrochen …'; },
  exportBackup, importBackup: () => $('#pick-backup').click(),
  deleteAll: () => confirmDelete(lib.allSongs(), 'Alle Songs löschen?'),
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  // Bewusst ohne Umweg aufrufen: iOS erlaubt Ton und Dateiauswahl nur direkt beim Antippen.
  try {
    const p = actions[el.dataset.a](el.dataset);
    if (p && p.catch) p.catch(showError);
  } catch (err) { showError(err); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!closeTopSheet()) { if ($('#player').classList.contains('open')) closePlayer(); else back(); }
});
$('#pick-music').addEventListener('change', guard(async e => {
  const files = [...e.target.files];
  try { await runImport(files); } finally { e.target.value = ''; }
}));
$('#pick-backup').addEventListener('change', guard(async e => {
  const [file] = e.target.files;
  try { if (file) await importBackup(file); } finally { e.target.value = ''; }
}));

// Vom linken Rand wischen führt zurück
let edge = null;
view.addEventListener('touchstart', e => {
  const t = e.touches[0];
  edge = e.touches.length === 1 && t.clientX < 26 ? { x: t.clientX, y: t.clientY } : null;
}, { passive: true });
view.addEventListener('touchend', e => {
  if (!edge) return;
  const t = e.changedTouches[0];
  if (t.clientX - edge.x > 70 && Math.abs(t.clientY - edge.y) < 60) back();
  edge = null;
}, { passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveSession(true);
  else { updatePlayer(); refreshHome(); }
});
window.addEventListener('pagehide', () => saveSession(true));

/* ================= Offline-Betrieb und Updates ================= */

async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const hadWorker = Boolean(navigator.serviceWorker.controller);
    const reg = await navigator.serviceWorker.register('sw.js');
    const offer = worker => toast('Eine neue Version ist da.', {
      action: 'Aktualisieren', stay: true, run: () => worker.postMessage('aktualisieren'),
    });
    if (reg.waiting && hadWorker) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadWorker || reloading) return;
      reloading = true;
      location.reload();
    });
  } catch (err) {
    console.warn('Service Worker nicht verfügbar:', err);
  }
}

/* ================= Start ================= */

$('#tabs').innerHTML = TABS.map(t => `<button data-a="tab" data-id="${t.id}">${icon(t.icon)}<span>${t.label}</span></button>`).join('');
$('#mini-next').innerHTML = $('#p-next').innerHTML = icon('next');
$('#p-prev').innerHTML = icon('prev');
$('#p-down').innerHTML = icon('down');
$('#p-more').innerHTML = icon('more');
$('#p-shuffle').innerHTML = icon('shuffle');
$('#p-heart').innerHTML = icon('heart');
$('#p-queue').innerHTML = icon('queue') + '<span>Warteschlange</span>';
refreshLayers();

(async () => {
  try {
    await lib.load();
    const saved = await db.getSetting('prefs', null);
    if (saved) { prefs.section = saved.section; Object.assign(prefs.sort, saved.sort); }
    favStations = await db.getSetting('stations', []);
    player.restore(await db.getSetting('session', null));
    ready = true;
    render('fade');
    updatePlayer();
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="page">${empty('Dubeats kann nicht starten', esc(db.explainError(err)), '<button class="btn btn-main" id="retry">Neu laden</button>')}</div>`;
    $('#retry').onclick = () => location.reload();
  }
  registerWorker();
})();
