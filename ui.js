// Dubeats – Bausteine der Oberfläche: Symbole, Menüs, Dialoge, Hinweise, Sortieren

const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => MAP[c]);
export const $ = (sel, root = document) => root.querySelector(sel);

const PATHS = {
  home: '<path d="M4 11.2 12 4l8 7.2V19a1.5 1.5 0 0 1-1.5 1.5H15V15H9v5.5H5.500A1.500 1.500 0 0 1 4 19z"/>',
  search: '<circle cx="10.800" cy="10.800" r="6.300"/><path d="m15.600 15.600 4.900 4.900"/>',
  library: '<path d="M5 4.500v15M9.500 4.500v15M13.500 5.200l1.900-.5 4 14.500-1.900.5z"/>',
  play: '<path d="M7.500 4.800v14.400c0 .8.900 1.300 1.600.9l11-7.200c.6-.4.6-1.300 0-1.700l-11-7.200c-.7-.5-1.600 0-1.600.8z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 4.500h3a.8.8 0 0 1 .8.8v13.400a.8.8 0 0 1-.8.8H7a.8.8 0 0 1-.8-.8V5.300A.8.8 0 0 1 7 4.500zM14 4.500h3a.8.8 0 0 1 .8.8v13.400a.8.8 0 0 1-.8.8h-3a.8.8 0 0 1-.8-.8V5.300a.8.8 0 0 1 .8-.8z" fill="currentColor" stroke="none"/>',
  next: '<path d="M5 5.500v13c0 .7.800 1.100 1.400.7l9.600-6.500a.9.9 0 0 0 0-1.400L6.400 4.800C5.800 4.400 5 4.800 5 5.500z" fill="currentColor" stroke="none"/><path d="M18.700 5v14"/>',
  prev: '<path d="M19 5.500v13c0 .7-.8 1.100-1.400.7L8 12.700a.9.9 0 0 1 0-1.400l9.600-6.500c.6-.4 1.400 0 1.400.7z" fill="currentColor" stroke="none"/><path d="M5.300 5v14"/>',
  shuffle: '<path d="M3.500 7h3.200c1.300 0 2.500.6 3.300 1.700l4 6.600c.8 1.100 2 1.700 3.300 1.700h3.200M3.500 17h3.200c1.300 0 2.500-.6 3.300-1.700M14 8.700C14.800 7.600 16 7 17.300 7h3.200M18 4.500 20.500 7 18 9.500M18 14.500l2.500 2.500-2.500 2.500"/>',
  repeat: '<path d="M4 11.500V10a3 3 0 0 1 3-3h13M17.500 4.500 20 7l-2.500 2.500M20 12.500V14a3 3 0 0 1-3 3H4M6.500 19.500 4 17l2.500-2.500"/>',
  repeatOne: '<path d="M4 11.500V10a3 3 0 0 1 3-3h13M17.500 4.500 20 7l-2.500 2.500M20 12.500V14a3 3 0 0 1-3 3H4M6.500 19.500 4 17l2.500-2.500"/><path d="M11 10.800l1.300-.8v4.200" stroke-width="1.600"/>',
  heart: '<path d="M12 19.800S4 15.200 4 9.400C4 6.900 5.900 5 8.200 5c1.600 0 3 .8 3.800 2.200C12.800 5.800 14.200 5 15.800 5 18.100 5 20 6.900 20 9.400c0 5.800-8 10.400-8 10.400z"/>',
  more: '<circle cx="5.500" cy="12" r="1.700" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.700" fill="currentColor" stroke="none"/><circle cx="18.500" cy="12" r="1.700" fill="currentColor" stroke="none"/>',
  queue: '<path d="M4 6.500h16M4 11.500h16M4 16.500h9"/><path d="M16 14.800v4.900l4-2.450z" fill="currentColor"/>',
  moon: '<path d="M19.500 14.200A8 8 0 0 1 9.800 4.500a8 8 0 1 0 9.700 9.700z"/>',
  down: '<path d="m5.500 9 6.500 6.500L18.500 9"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevron: '<path d="m9.500 6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<path d="M4 7h9M17.500 7H20M4 17h2.500M11 17h9"/><circle cx="15.200" cy="7" r="2.300"/><circle cx="8.800" cy="17" r="2.300"/>',
  sort: '<path d="M7.500 5v14M4.500 16l3 3 3-3M16.500 19V5M13.500 8l3-3 3 3"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
  trash: '<path d="M5 7h14M9.500 7V4.800h5V7M7 7l.8 12.500h8.400L17 7M10.300 10.500v5.500M13.700 10.500v5.500"/>',
  minus: '<circle cx="12" cy="12" r="8.500"/><path d="M8.500 12h7"/>',
  pencil: '<path d="M5 19l.9-3.800L16.300 4.800l2.900 2.900L8.800 18.100z"/>',
  list: '<path d="M4 6.500h16M4 11.500h10M4 16.500h7M17.500 13v7M14 16.500h7"/>',
  album: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.300"/>',
  person: '<circle cx="12" cy="8.500" r="3.800"/><path d="M4.800 20c.7-3.800 3.500-5.800 7.200-5.800s6.500 2 7.200 5.800"/>',
  note: '<path d="M9.500 17.500V5.800l9-1.800v11.500"/><circle cx="7" cy="17.500" r="2.500"/><circle cx="16" cy="15.500" r="2.500"/>',
  upload: '<path d="M12 15V4.500M7.500 9 12 4.500 16.500 9M5 15v3.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V15"/>',
  download: '<path d="M12 4.500V15M7.500 10.500 12 15l4.500-4.500M5 15v3.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V15"/>',
  external: '<path d="M8 16 17.500 6.500M10 6.500h7.500V14"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  playNext: '<path d="M4 6.500h9M4 11.500h9M4 16.500h16"/><path d="M17 5v7l4.500-3.500z" fill="currentColor" stroke="none"/>',
};
export const icon = (name, cls = '') =>
  `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;

/** Note, deren Fähnchen Falterflügel sind – das Logo der App. */
export const logo = cls => `<svg class="${cls}" viewBox="20 12 90 94" aria-hidden="true" fill="currentColor"><ellipse cx="43" cy="88" rx="17" ry="13" transform="rotate(-20 43 88)"/><rect x="51" y="20" width="8" height="63" rx="4"/><path d="M63 50C63 32 74 19 95 17C102 16.500 105 21 104 28C102 45 90 56 68 56C64.500 56 63 54 63 50Z"/><path d="M63 66C63 62.500 65 61 68.500 61C82 61 91 66 91 74C91 82 84 87 77 85C68 82.500 63 75 63 66Z"/></svg>`;

/* ---------- Formatieren ---------- */

export function time(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
export function longTime(sec) {
  const min = Math.max(1, Math.round(sec / 60));
  return min < 60 ? `${min} Min.` : `${Math.floor(min / 60)} Std. ${min % 60} Min.`;
}
export function bytes(n) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < 4) { n /= 1000; i++; }
  return n.toLocaleString('de-DE', { maximumFractionDigits: i > 2 ? 1 : 0 }) + ' ' + units[i];
}
export const plural = (n, one, many) => `${n.toLocaleString('de-DE')} ${n === 1 ? one : many}`;
export const songCount = n => plural(n, 'Song', 'Songs');

/* ---------- Ebenen: nur die oberste ist bedienbar ---------- */

const sheets = [];
export function refreshLayers() {
  const player = $('#player');
  const open = player.classList.contains('open');
  const layers = [$('#app'), ...(open ? [player] : []), ...sheets.map(s => s.el)];
  if (!open) player.inert = true;
  layers.forEach((el, i) => { el.inert = i < layers.length - 1; });
}
export function closeTopSheet() {
  const top = sheets[sheets.length - 1];
  if (top) top.close();
  return Boolean(top);
}

/** Zieht ein Element nach unten zum Schließen. */
export function dragToClose(area, panel, onClose, ignore = '') {
  let startY = null, startX = 0, dy = 0, t0 = 0;
  area.addEventListener('touchstart', e => {
    startY = null;
    if (e.touches.length !== 1 || (ignore && e.target.closest(ignore))) return;
    startY = e.touches[0].clientY; startX = e.touches[0].clientX; dy = 0; t0 = Date.now();
  }, { passive: true });
  area.addEventListener('touchmove', e => {
    if (startY === null) return;
    const y = e.touches[0].clientY - startY;
    if (!dy && Math.abs(e.touches[0].clientX - startX) > Math.abs(y)) { startY = null; return; }
    dy = Math.max(0, y);
    panel.style.transition = 'none';
    panel.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const end = () => {
    if (startY === null) return;
    startY = null;
    panel.style.transition = '';
    panel.style.transform = '';
    if (dy > 110 || (dy > 40 && dy / (Date.now() - t0) > 0.6)) onClose();
  };
  area.addEventListener('touchend', end);
  area.addEventListener('touchcancel', end);
}

export function openSheet({ title, html, cls = '', head = '', onClose }) {
  const el = document.createElement('div');
  el.className = 'layer';
  el.innerHTML = `<div class="backdrop"></div>
    <section class="sheet ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
      <header class="sheet-head"><span class="grabber"></span><h2>${esc(title)}</h2>${head}
        <button class="icon-btn" data-close aria-label="Schließen">${icon('close')}</button></header>
      <div class="sheet-body">${html}</div>
    </section>`;
  const before = document.activeElement;
  let closed = false;
  const sheet = {
    el,
    body: $('.sheet-body', el),
    close() {
      if (closed) return;
      closed = true;
      sheets.splice(sheets.indexOf(sheet), 1);
      el.classList.remove('open');
      el.style.pointerEvents = 'none';
      refreshLayers();
      if (before && before.isConnected) before.focus({ preventScroll: true });
      setTimeout(() => el.remove(), 320);
      if (onClose) onClose();
    },
  };
  $('.backdrop', el).onclick = sheet.close;
  $('[data-close]', el).onclick = sheet.close;
  dragToClose($('.sheet-head', el), $('.sheet', el), sheet.close, 'button');
  document.body.append(el);
  sheets.push(sheet);
  refreshLayers();
  el.getBoundingClientRect(); // Startposition festlegen, damit die Bewegung sichtbar ist
  el.classList.add('open');
  $('.sheet', el).focus({ preventScroll: true });
  return sheet;
}

/** Menü mit Einträgen { icon, label, note, danger, checked, run }. */
export function openMenu(title, items, headHtml = '') {
  items = items.filter(Boolean);
  const sheet = openSheet({
    title,
    html: headHtml + '<ul class="menu">' + items.map((it, i) =>
      `<li><button data-m="${i}" class="${it.danger ? 'danger' : ''} ${it.checked ? 'checked' : ''}">
        ${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span>${it.note ? `<small>${esc(it.note)}</small>` : ''}
        ${it.checked ? icon('check', 'accent') : ''}</button></li>`).join('') + '</ul>',
  });
  sheet.body.addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    sheet.close();
    items[b.dataset.m].run();
  });
  return sheet;
}

/** Rückfrage oder Texteingabe. Liefert true bzw. den Text, bei Abbruch null. */
export function dialog({ title, text = '', html = '', ok = 'OK', cancel = 'Abbrechen', danger = false, input = null }) {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'layer';
    el.innerHTML = `<div class="backdrop"></div>
      <form class="dialog" role="alertdialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
        <h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${html}
        ${input !== null ? `<input type="text" name="v" maxlength="80" autocomplete="off" enterkeyhint="done" aria-label="${esc(title)}" value="${esc(input)}">` : ''}
        <div class="dialog-btns">${cancel ? `<button type="button" class="btn" data-no>${esc(cancel)}</button>` : ''}
        <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-main'}">${esc(ok)}</button></div>
      </form>`;
    const before = document.activeElement;
    const layer = { el, close: () => finish(null) };
    let done = false;
    function finish(value) {
      if (done) return;
      done = true;
      sheets.splice(sheets.indexOf(layer), 1);
      el.classList.remove('open');
      el.style.pointerEvents = 'none';
      refreshLayers();
      if (before && before.isConnected) before.focus({ preventScroll: true });
      setTimeout(() => el.remove(), 260);
      resolve(value);
    }
    document.body.append(el);
    sheets.push(layer);
    refreshLayers();
    const field = $('input', el);
    $('form', el).onsubmit = e => {
      e.preventDefault();
      if (!field) { finish(true); return; }
      const v = field.value.trim();
      if (v) finish(v); else field.focus();
    };
    if (cancel) { $('[data-no]', el).onclick = () => finish(null); }
    $('.backdrop', el).onclick = () => finish(null);
    el.getBoundingClientRect();
    el.classList.add('open');
    if (field) { field.focus(); field.select(); } else $('[type=submit]', el).focus({ preventScroll: true });
  });
}

/* ---------- Kurze Hinweise ---------- */

let toastTimer = 0;
export function toast(text, { action, run, error = false, stay = false } = {}) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(text)}</span>` + (action ? `<button>${esc(action)}</button>` : '');
  el.className = 'show' + (error ? ' error' : '');
  if (action) $('button', el).onclick = () => { el.className = ''; run(); };
  if (!stay) toastTimer = setTimeout(() => { el.className = ''; }, error ? 6500 : 3200);
}

/* ---------- Umsortieren per Griff ---------- */

/** list: Element mit gleich hohen Zeilen [data-sort]. scroller: scrollender Bereich. */
export function makeSortable(list, scroller, onMove) {
  const rowsOf = () => [...list.querySelectorAll('[data-sort]')];

  list.addEventListener('pointerdown', e => {
    const grip = e.target.closest('.grip');
    if (!grip || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const row = grip.closest('[data-sort]');
    const rows = rowsOf();
    const from = rows.indexOf(row);
    const height = row.offsetHeight;
    const startY = e.clientY;
    const startScroll = scroller.scrollTop;
    let y = startY, to = from, raf = 0;
    grip.setPointerCapture(e.pointerId);
    row.classList.add('dragging');
    list.classList.add('sorting');

    const place = () => {
      const dy = y - startY + scroller.scrollTop - startScroll;
      const clamped = Math.max(-from * height, Math.min((rows.length - 1 - from) * height, dy));
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(clamped / height)));
      row.style.transform = `translateY(${clamped}px)`;
      rows.forEach((r, i) => {
        if (r === row) return;
        const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const loop = () => { // am Rand automatisch weiterscrollen
      const box = scroller.getBoundingClientRect();
      if (y < box.top + 90) scroller.scrollTop -= 8;
      else if (y > box.bottom - 90) scroller.scrollTop += 8;
      place();
      raf = requestAnimationFrame(loop);
    };
    const move = ev => { y = ev.clientY; };
    const end = ev => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      if (ev.type === 'pointerup') { y = ev.clientY; place(); } else to = from;
      list.classList.remove('sorting');
      row.classList.remove('dragging');
      rows.forEach(r => { r.style.transform = ''; });
      if (to !== from) onMove(from, to);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    raf = requestAnimationFrame(loop);
  });

  // Bedienung ohne Ziehen: Griff fokussieren, dann Pfeiltasten
  list.addEventListener('keydown', e => {
    const grip = e.target.closest('.grip');
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!grip || !step) return;
    e.preventDefault();
    const rows = rowsOf();
    const from = rows.indexOf(grip.closest('[data-sort]'));
    const to = from + step;
    if (to < 0 || to >= rows.length) return;
    onMove(from, to);
    const next = rowsOf()[to];
    if (next) $('.grip', next).focus();
  });
}

/* ---------- Zeitleiste ---------- */

export function makeSlider(el, { onInput, onCommit }) {
  let active = false;
  const at = x => {
    const r = $('.track', el).getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.left) / r.width));
  };
  el.addEventListener('pointerdown', e => {
    active = true;
    el.setPointerCapture(e.pointerId);
    el.classList.add('active');
    onInput(at(e.clientX));
  });
  el.addEventListener('pointermove', e => { if (active) onInput(at(e.clientX)); });
  el.addEventListener('pointerup', e => {
    if (!active) return;
    active = false;
    el.classList.remove('active');
    onCommit(at(e.clientX));
  });
  el.addEventListener('pointercancel', () => { active = false; el.classList.remove('active'); });
  return { get active() { return active; } };
}
