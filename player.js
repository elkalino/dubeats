// Dubeats – Wiedergabe, Warteschlange, Sleep-Timer und Sperrbildschirm
import { artworkDataUrl } from './covers.js';

/** Winzige stille WAV-Datei. Damit gibt iOS den Ton direkt beim Antippen frei. */
function silentWav() {
  const n = 800;
  const v = new DataView(new ArrayBuffer(44 + n));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  let bin = '';
  new Uint8Array(v.buffer).forEach(b => { bin += String.fromCharCode(b); });
  return 'data:audio/wav;base64,' + btoa(bin);
}
const SILENCE = silentWav();

function shuffled(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Player {
  /**
   * hooks: getSong(id), loadFile(id) -> Promise<Blob>, onChange(), onTime(),
   *        live(aktion) -> true, wenn gerade Radio oder eine Hörprobe läuft,
   *        onStarted(song), onCounted(song), onDuration(song, sek), onError(text), onSleep()
   */
  constructor(audio, hooks) {
    this.audio = audio;
    this.hooks = hooks;
    this.queue = [];       // [{ k: eindeutiger Schlüssel, id: Song-ID }]
    this.order = null;     // ursprüngliche Reihenfolge, solange Shuffle an ist
    this.index = -1;
    this.repeat = 'off';   // off | all | one
    this.label = '';
    this.wantPlay = false;
    this.loading = false;
    this.sleep = null;     // { until } oder { endOfSong: true }
    this.urls = new Map();
    this.pending = new Map();
    this.nextKey = 1;
    this.token = 0;
    this.unlocked = false;
    this.failures = 0;
    this._bindAudio();
    this._bindMediaSession();
    setInterval(() => this._checkSleep(), 1000);
  }

  get shuffle() { return this.order !== null; }
  get entry() { return this.queue[this.index] || null; }
  get song() { return this.entry ? this.hooks.getSong(this.entry.id) : null; }
  get duration() {
    const d = this.audio.duration;
    if (!this._isRealSource() || !Number.isFinite(d) || !d) return (this.song && this.song.duration) || 0;
    return d;
  }
  get position() {
    if (!this._isRealSource()) return this.startAt || 0;
    return this.startAt || this.audio.currentTime || 0;
  }
  _isRealSource() { return !this.loading && this.ready === true; }

  /* ----- Warteschlange ----- */

  _entry(id) { return { k: this.nextKey++, id }; }

  playList(ids, start = 0, { shuffle = this.shuffle, label = '' } = {}) {
    if (!ids.length) return;
    const entries = ids.map(id => this._entry(id));
    this.label = label;
    if (shuffle) {
      const first = start === null ? entries[Math.floor(Math.random() * entries.length)] : entries[start];
      this.order = entries;
      this.queue = [first, ...shuffled(entries.filter(e => e !== first))];
      this._load(0, true);
    } else {
      this.order = null;
      this.queue = entries;
      this._load(start || 0, true);
    }
  }

  playAt(index) { if (this.queue[index]) this._load(index, true); }

  addNext(ids) { this._insert(ids, this.index + 1); }
  addLast(ids) { this._insert(ids, this.queue.length); }
  _insert(ids, at) {
    const items = ids.map(id => this._entry(id));
    if (!this.queue.length) {
      this.queue = items;
      if (this.order) this.order = items.slice();
      this.label = 'Warteschlange';
      this._load(0, false);
      return;
    }
    if (this.order) {
      const pos = at >= this.queue.length ? this.order.length : this.order.indexOf(this.entry) + 1;
      this.order.splice(pos, 0, ...items);
    }
    this.queue.splice(at, 0, ...items);
    this._queueChanged();
  }

  move(from, to) {
    if (from === to || !this.queue[from]) return;
    const cur = this.entry;
    const [item] = this.queue.splice(from, 1);
    this.queue.splice(to, 0, item);
    this.index = this.queue.indexOf(cur);
    this._queueChanged();
  }

  removeAt(i) {
    const item = this.queue[i];
    if (!item || i === this.index) return;
    this.queue.splice(i, 1);
    if (this.order) this.order = this.order.filter(e => e !== item);
    if (i < this.index) this.index--;
    this._queueChanged();
  }

  clearUpcoming() {
    const gone = new Set(this.queue.splice(this.index + 1));
    if (this.order) this.order = this.order.filter(e => !gone.has(e));
    this._queueChanged();
  }

  /** Entfernt gelöschte Songs überall aus der Wiedergabe. */
  forget(ids) {
    const gone = new Set(ids);
    const cur = this.entry;
    const before = this.queue.slice(0, this.index).filter(e => !gone.has(e.id)).length;
    this.queue = this.queue.filter(e => !gone.has(e.id));
    if (this.order) this.order = this.order.filter(e => !gone.has(e.id));
    if (!cur) return;
    if (!this.queue.length) this.stop();
    else if (gone.has(cur.id)) this._load(before < this.queue.length ? before : 0, this.wantPlay && before < this.queue.length);
    else { this.index = before; this._queueChanged(); }
  }

  stop() {
    this.token++;
    this.queue = [];
    if (this.order) this.order = [];
    this.index = -1;
    this.wantPlay = false;
    this.loading = false;
    this.ready = false;
    this.startAt = 0;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this._trim();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
    }
    this.hooks.onChange();
  }

  toggleShuffle() {
    const cur = this.entry;
    if (this.order) {
      this.queue = this.order;
      this.order = null;
      this.index = this.queue.indexOf(cur);
    } else {
      this.order = this.queue.slice();
      if (cur) {
        this.queue = [cur, ...shuffled(this.queue.filter(e => e !== cur))];
        this.index = 0;
      }
    }
    this._queueChanged();
  }

  cycleRepeat() {
    this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat];
    this._queueChanged();
  }

  _queueChanged() { this._prefetch(); this.hooks.onChange(); }

  /* ----- Steuerung ----- */

  toggle() { if (this.wantPlay) this.pause(); else this.play(); }

  play() {
    if (!this.entry) return;
    this.wantPlay = true;
    if (this.loading) { this.hooks.onChange(); return; }
    if (!this.ready) { this._load(this.index, true, this.startAt || 0); return; }
    this._start();
  }

  pause() {
    this.wantPlay = false;
    this.audio.pause();
    this.hooks.onChange();
  }

  next() {
    if (!this.queue.length) return;
    if (this.index + 1 < this.queue.length) this._load(this.index + 1, true);
    else this._load(0, this.repeat !== 'off');
  }

  prev() {
    if (!this.queue.length) return;
    if (this.position > 3 || (this.index === 0 && this.repeat !== 'all')) { this.seek(0); return; }
    this._load(this.index > 0 ? this.index - 1 : this.queue.length - 1, true);
  }

  seek(sec) {
    const max = this.duration || 0;
    const t = Math.max(0, Math.min(sec, max ? max - 0.05 : sec));
    if (this._isRealSource() && this.audio.readyState >= 1) {
      this.startAt = 0;
      this.audio.currentTime = t;
    } else this.startAt = t;
    this.lastTime = t;
    this._positionState();
    this.hooks.onTime();
  }

  /** Welcher Song folgt automatisch? -1 bedeutet: danach ist Schluss. */
  _autoNext() {
    if (this.repeat === 'one') return this.index;
    if (this.index + 1 < this.queue.length) return this.index + 1;
    return this.repeat === 'all' && this.queue.length ? 0 : -1;
  }

  async _load(index, play, pos = 0) {
    const token = ++this.token;
    const e = this.queue[index];
    this.index = index;
    this.wantPlay = play;
    this.ready = false;
    this.startAt = pos;
    this.listened = 0;
    this.counted = false;
    this.lastTime = null;
    let url = this.urls.get(e.id);
    if (!url) {
      this.loading = true;
      // Beim allerersten Antippen sofort etwas (Stilles) abspielen, sonst blockiert iOS den Ton.
      if (play && !this.unlocked) {
        this.audio.src = SILENCE;
        this.audio.play().catch(() => {});
      }
      this._announce();
      this.hooks.onChange();
      try {
        url = await this._url(e.id);
      } catch (err) {
        if (token !== this.token) return;
        this.loading = false;
        this.wantPlay = false;
        this.audio.pause();
        this.hooks.onChange();
        this.hooks.onError(err);
        return;
      }
      if (token !== this.token) return;
      this.loading = false;
    }
    this.ready = true;
    this.audio.src = url;
    if (this.wantPlay) this._start();
    else this.audio.load();
    this._announce();
    this._prefetch();
    this.hooks.onChange();
  }

  _start() {
    this.unlocked = true;
    const token = this.token;
    this.audio.play().then(() => {
      if (token === this.token) this.failures = 0;
    }).catch(err => {
      if (token !== this.token || err.name === 'AbortError' || err.name === 'NotSupportedError') return; // behandelt „error“
      this.wantPlay = false;
      this.hooks.onChange();
      this.hooks.onError({ userMessage: 'iOS hat die Wiedergabe angehalten. Tippe noch einmal auf Abspielen.' });
    });
    this.hooks.onChange();
  }

  /* ----- Audiodaten vorhalten ----- */

  _url(id) {
    if (this.urls.has(id)) return Promise.resolve(this.urls.get(id));
    if (!this.pending.has(id)) {
      this.pending.set(id, this.hooks.loadFile(id).then(blob => {
        const url = URL.createObjectURL(blob);
        this.urls.set(id, url);
        return url;
      }).finally(() => this.pending.delete(id)));
    }
    return this.pending.get(id);
  }

  /**
   * Lädt den nächsten Song im Voraus. Nur so kann er bei gesperrtem iPhone
   * ohne Wartezeit starten; sonst würde iOS die App zwischen zwei Songs anhalten.
   */
  _prefetch() {
    const next = this.queue[this._autoNext()];
    if (!next) { this._trim(); return; }
    this._url(next.id).catch(() => {}).then(() => this._trim());
  }

  _trim() {
    const next = this.queue[this._autoNext()];
    const following = this.queue[this.index + 1];
    const keep = new Set([this.entry, next, following].filter(Boolean).map(e => e.id));
    for (const [id, url] of this.urls) {
      if (!keep.has(id)) { URL.revokeObjectURL(url); this.urls.delete(id); }
    }
  }

  /* ----- Ereignisse des Audio-Elements ----- */

  _bindAudio() {
    const a = this.audio;
    a.addEventListener('loadedmetadata', () => {
      if (!this._isRealSource()) return;
      if (this.startAt) { a.currentTime = this.startAt; this.startAt = 0; }
      if (Number.isFinite(a.duration) && this.song) this.hooks.onDuration(this.song, a.duration);
      this._positionState();
      this.hooks.onTime();
    });
    a.addEventListener('play', () => {
      if (!this._isRealSource()) return;
      this.wantPlay = true;
      this._playbackState();
      this.hooks.onChange();
    });
    a.addEventListener('playing', () => {
      if (!this._isRealSource()) return;
      this._positionState();
      if (this.startedToken !== this.token && this.song) {
        this.startedToken = this.token;
        this.hooks.onStarted(this.song);
      }
    });
    // Auch Anrufe oder gezogene Kopfhörer lösen „pause“ aus.
    a.addEventListener('pause', () => {
      if (!this._isRealSource() || a.ended || !a.paused) return;
      this.wantPlay = false;
      this._playbackState();
      this.hooks.onChange();
    });
    a.addEventListener('timeupdate', () => {
      if (!this._isRealSource()) return;
      const t = a.currentTime;
      const step = this.lastTime === null ? 0 : t - this.lastTime;
      this.lastTime = t;
      if (step > 0 && step < 5) this.listened += step;
      if (!this.counted && this.song && this.listened >= Math.min(30, (this.duration || 60) / 2)) {
        this.counted = true;
        this.hooks.onCounted(this.song);
      }
      this._checkSleep();
      this.hooks.onTime();
    });
    a.addEventListener('ended', () => { if (this._isRealSource()) this._ended(); });
    a.addEventListener('error', () => {
      if (!this._isRealSource() || !a.getAttribute('src')) return;
      const title = this.song ? this.song.title : 'Der Song';
      const go = this.wantPlay && ++this.failures < 3 && this.index + 1 < this.queue.length;
      this.wantPlay = false;
      this.ready = false;
      this.hooks.onError({ userMessage: `„${title}“ lässt sich nicht abspielen. Die Datei ist vermutlich beschädigt oder kopiergeschützt.` });
      if (go) this._load(this.index + 1, true);
      else this.hooks.onChange();
    });
  }

  _ended() {
    if (this.sleep && this.sleep.endOfSong) {
      this.sleep = null;
      const following = this.index + 1 < this.queue.length ? this.index + 1 : 0;
      this._load(this.repeat === 'one' ? this.index : following, false);
      this.hooks.onSleep();
      return;
    }
    const n = this._autoNext();
    if (n < 0) this._load(0, false);
    else this._load(n, true);
  }

  /* ----- Sleep-Timer ----- */

  setSleep(minutes) {
    if (minutes === 'song') this.sleep = { endOfSong: true };
    else this.sleep = minutes ? { until: Date.now() + minutes * 60000 } : null;
    this.hooks.onChange();
  }
  _checkSleep() {
    if (!this.sleep || !this.sleep.until) return;
    if (Date.now() < this.sleep.until) return;
    this.sleep = null;
    const was = this.wantPlay || this.hooks.live('stop');
    this.pause();
    if (was) this.hooks.onSleep();
  }

  /* ----- Sperrbildschirm und Kopfhörer ----- */

  _bindMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const set = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* nicht unterstützt */ } };
    // Läuft gerade Radio oder eine Hörprobe, steuern die Tasten diese Wiedergabe.
    const own = (action, fn) => () => { if (!this.hooks.live(action)) fn(); };
    set('play', own('play', () => this.play()));
    set('pause', own('pause', () => this.pause()));
    set('previoustrack', own('prev', () => this.prev()));
    set('nexttrack', own('next', () => this.next()));
    set('seekto', d => { if (Number.isFinite(d.seekTime) && !this.hooks.live('seek')) this.seek(d.seekTime); });
    // Absichtlich leer: Sonst zeigt iOS ±10-Sekunden-Tasten statt Vor/Zurück.
    set('seekbackward', null);
    set('seekforward', null);
  }

  async _announce() {
    const song = this.song;
    if (!song || !('mediaSession' in navigator) || !window.MediaMetadata) return;
    const base = { title: song.title, artist: song.artist || 'Unbekannter Künstler', album: song.album || '' };
    const show = src => {
      if (this.hooks.live()) return;
      navigator.mediaSession.metadata = new MediaMetadata(
        src ? { ...base, artwork: [{ src, sizes: '512x512', type: 'image/jpeg' }] } : base);
    };
    if (this.art && this.art.id === song.id) { show(this.art.src); return; }
    show(null);
    try {
      const src = await artworkDataUrl(song);
      if (this.song !== song) return;
      this.art = { id: song.id, src };
      show(src);
    } catch { /* ohne Bild weiter */ }
  }
  _playbackState() {
    if ('mediaSession' in navigator && !this.hooks.live()) navigator.mediaSession.playbackState = this.wantPlay ? 'playing' : 'paused';
  }
  _positionState() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || this.hooks.live()) return;
    const duration = this.duration;
    if (!duration) return;
    try {
      navigator.mediaSession.setPositionState({ duration, playbackRate: 1, position: Math.min(this.position, duration) });
    } catch { /* unkritisch */ }
  }

  /* ----- Zustand merken ----- */

  serialize() {
    return {
      queue: this.queue, order: this.order && this.order.map(e => e.k), index: this.index,
      repeat: this.repeat, label: this.label, position: this.position,
    };
  }
  restore(s) {
    if (!s || !Array.isArray(s.queue)) return;
    const cur = s.queue[s.index];
    this.repeat = s.repeat || 'off';
    this.label = s.label || '';
    this.queue = s.queue.filter(e => this.hooks.getSong(e.id));
    this.nextKey = Math.max(0, ...this.queue.map(e => e.k)) + 1;
    const byKey = new Map(this.queue.map(e => [e.k, e]));
    this.order = s.order ? s.order.map(k => byKey.get(k)).filter(Boolean) : null;
    if (!this.queue.length) return;
    const i = this.queue.indexOf(cur);
    this._load(Math.max(0, i), false, i >= 0 ? s.position || 0 : 0);
  }
}
