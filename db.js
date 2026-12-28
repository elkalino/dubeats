// Dubeats – Zugriff auf IndexedDB (lokale Datenbank im Browser)

// Interner Name aus der ersten Version. Nicht ändern, sonst sind importierte Songs nicht mehr auffindbar.
const DB_NAME = 'tonfalter';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(Object.assign(new Error('IndexedDB fehlt'), { name: 'NoDatabase' }));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('songs', { keyPath: 'id' });      // Titel, Künstler, Zähler …
      db.createObjectStore('files', { keyPath: 'id' });      // die eigentlichen Audiodaten
      db.createObjectStore('covers', { keyPath: 'id' });     // große Cover
      db.createObjectStore('thumbs', { keyPath: 'id' });     // kleine Cover und Farbe
      db.createObjectStore('playlists', { keyPath: 'id' });
      db.createObjectStore('settings', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // iOS trennt die Verbindung gelegentlich im Hintergrund. Dann beim nächsten Zugriff neu öffnen.
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => { dbPromise = null; reject(Object.assign(new Error('Blockiert'), { name: 'Blocked' })); };
  });
  return dbPromise;
}

/**
 * Führt fn in einer Transaktion aus. Gibt fn eine Anfrage (IDBRequest) zurück,
 * wird deren Ergebnis geliefert. Bei abgerissener Verbindung ein zweiter Versuch.
 */
export async function tx(stores, mode, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const t = db.transaction(stores, mode);
        let out;
        t.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : out);
        t.onabort = () => reject(t.error || Object.assign(new Error('Abgebrochen'), { name: 'AbortError' }));
        try {
          out = fn(t);
        } catch (err) {
          reject(err);
          try { t.abort(); } catch { /* schon beendet */ }
        }
      });
    } catch (err) {
      const lost = err && (err.name === 'InvalidStateError' || err.name === 'UnknownError');
      if (lost && attempt === 0) { dbPromise = null; continue; }
      throw err;
    }
  }
}

export const get = (store, id) => tx([store], 'readonly', t => t.objectStore(store).get(id));
export const getAll = store => tx([store], 'readonly', t => t.objectStore(store).getAll());
export const put = (store, value) => tx([store], 'readwrite', t => { t.objectStore(store).put(value); });
export const del = (store, id) => tx([store], 'readwrite', t => { t.objectStore(store).delete(id); });

export async function getSetting(id, fallback) {
  const rec = await get('settings', id);
  return rec ? rec.value : fallback;
}
export const setSetting = (id, value) => put('settings', { id, value });

/** Übersetzt technische Fehler in verständliche Sätze. */
export function explainError(err) {
  const name = err && err.name;
  switch (name) {
    case 'QuotaExceededError':
      return 'Der Speicherplatz reicht nicht aus. Lösche Songs in Dubeats oder schaffe Platz auf dem iPhone und versuche es erneut.';
    case 'NoDatabase':
    case 'SecurityError':
      return 'Der Browser erlaubt hier keinen lokalen Speicher. Schalte den privaten Modus aus und öffne Dubeats erneut.';
    case 'Blocked':
    case 'VersionError':
      return 'Dubeats ist noch in einem anderen Fenster geöffnet. Schließe es und starte die App neu.';
    case 'NotReadableError':
    case 'NotFoundError':
      return 'Die Datei ließ sich nicht lesen. Liegt sie in iCloud, lade sie zuerst in der Dateien-App herunter.';
    case 'UnknownError':
    case 'InvalidStateError':
    case 'AbortError':
      return 'Der lokale Speicher hat nicht geantwortet. Schließe die App vollständig und öffne sie erneut.';
    default:
      return (err && err.userMessage) || 'Etwas ist schiefgelaufen. Starte die App neu und versuche es noch einmal.';
  }
}
