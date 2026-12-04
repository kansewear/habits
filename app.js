'use strict';

/* ================== даты ================== */
const KEY = 'habit-tracker.v1'; // не менять: под этим ключом лежат данные на телефоне
const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const WD_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const MON = ['янв.', 'февр.', 'марта', 'апр.', 'мая', 'июня', 'июля', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => keyOf(new Date());
const toDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return keyOf(d); };
const dow = k => (toDate(k).getDay() + 6) % 7; // 0 = понедельник
const monday = k => addDays(k, -dow(k));
const weekOf = m => WD.map((_, i) => addDays(m, i));
const short = k => `${toDate(k).getDate()} ${MON[toDate(k).getMonth()]}`;

/* ================== данные ================== */
const TYPES = { check: 'Да / Нет', number: 'Число', time: 'Минуты' };
const TAGS = ['Утро', 'День', 'Вечер', 'Спорт', 'Здоровье', 'Учёба', 'Работа', 'Дом'];
const IDEAS = ['Зарядка', 'Чтение', 'Медитация', 'Прогулка', 'Без сладкого', 'Лечь до 23:30'];
const fresh = () => ({ version: 1, habits: [], log: {}, settings: { sound: true, lastBackup: null, installHintClosed: false, autoHide: false, autoNext: false, tapSound: false } });
const isDay = k => /^\d{4}-\d\d-\d\d$/.test(k) && k > '2000';
const valid = d => !!d && Array.isArray(d.habits) && !!d.log && typeof d.log === 'object' && d.habits.every(h => h && /^[\w-]+$/.test(h.id));
function normalize(d) {
  d.settings = Object.assign(fresh().settings, d.settings || {});
  d.habits.forEach((h, i) => {
    h.name = String(h.name || 'Привычка');
    h.type = TYPES[h.type] ? h.type : 'check';
    h.target = Math.max(0.1, Number(h.target) || 1);
    h.start = isDay(h.start) ? h.start : todayKey();
    h.tags = Array.isArray(h.tags) ? h.tags.map(String) : [];
    if (!Number.isFinite(h.order)) h.order = i;
  });
  return d;
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (valid(d)) return normalize(d); } catch (e) { /* нет данных */ }
  return fresh();
}
let db = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Не удалось сохранить данные'); } }
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const active = () => db.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order);
const byId = id => db.habits.find(h => h.id === id);
const entry = (k, h) => (db.log[k] && db.log[k][h.id]) || {};
const st = (k, h) => entry(k, h).s || null;
const unit = h => h.type === 'time' ? 'мин' : (h.unit || '');
const round = v => Math.round(v * 100) / 100;
function setEntry(k, h, patch) {
  const e = Object.assign({}, entry(k, h), patch);
  if (!e.s) delete e.s;
  if (!e.v) delete e.v;
  const row = db.log[k] || (db.log[k] = {});
  if (Object.keys(e).length) { row[h.id] = e; if (k < h.start) h.start = k; } else delete row[h.id];
  if (!Object.keys(row).length) delete db.log[k];
}

/* Текущая серия. Пропуск её не рвёт, «нет» рвёт. Последние 3 дня можно не успеть отметить. */
function chainOf(h) {
  const t = todayKey(), days = new Set(), grace = addDays(t, -3);
  let last = null;
  for (let d = t; d >= h.start; d = addDays(d, -1)) {
    const s = st(d, h);
    if (s === 'done') { days.add(d); last = last || d; }
    else if (s === 'skip' || (!s && !last && d > grace)) continue;
    else break;
  }
  return { len: days.size, days, last };
}
function bestOf(h) {
  let best = chainOf(h).len, run = 0;
  for (let d = h.start, t = todayKey(); d <= t; d = addDays(d, 1)) {
    const s = st(d, h);
    if (s === 'done') best = Math.max(best, ++run); else if (s !== 'skip') run = 0;
  }
  return best;
}
/* Доля выполненных. Пропуски не считаются, пустые прошедшие дни считаются невыполненными. */
function tally(hs, from, to) {
  const t = todayKey(); let done = 0, all = 0;
  hs.forEach(h => {
    for (let d = from < h.start ? h.start : from; d <= to && d <= t; d = addDays(d, 1)) {
      const s = st(d, h);
      if (s === 'skip' || (d === t && !s)) continue;
      all++; if (s === 'done') done++;
    }
  });
  return all ? done / all : null;
}
const pct = r => r == null ? '—' : Math.round(r * 100) + '%';

/* ================== звук: синтезируется на месте ==================
   Звучат только события серии: рост, круглая дата, обвал. Щелчки касаний включаются отдельно. */
const sfx = {
  ctx: null,
  wake() {
    if (!db.settings.sound) return null;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    if (!this.ctx) {
      try { navigator.audioSession.type = 'ambient'; } catch (e) { /* не прерывать музыку: есть не везде */ }
      this.ctx = new C();
    }
    if (this.ctx.state !== 'running') Promise.resolve(this.ctx.resume()).catch(() => {});
    return this.ctx;
  },
  play(notes, type = 'sine') {
    const c = this.wake(); if (!c) return;
    notes.forEach(([f, at, dur, vol, to]) => {
      const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.03);
    });
  },
  bell() { this.play([[523, 0, 1.1, .2], [587, .07, 1.05, .14], [2093, 0, .6, .07], [2349, .07, .55, .05]]); },
  party() { this.bell(); this.play([[784, .16, .9, .12], [1047, .28, 1, .12], [1568, .4, 1.2, .07]]); },
  tap() { if (db.settings.tapSound) this.play([[900, 0, .045, .05, 500]]); },
  // Песок: сотни коротких шумовых крупинок, которые редеют, и мягкий спуск нот
  crumble() {
    const c = this.wake(); if (!c) return;
    const sr = c.sampleRate, buf = c.createBuffer(1, Math.round(sr * 1.1), sr), x = buf.getChannelData(0);
    for (let k = 0; k < 620; k++) {
      const p = Math.random() ** 1.25, at = Math.floor(p * .95 * sr), len = Math.floor(sr * (.003 + Math.random() * .012)), a = (1 - p) ** .7 * (.25 + Math.random() * .75);
      for (let n = 0; n < len && at + n < x.length; n++) x[at + n] += (Math.random() * 2 - 1) * a * (1 - n / len) ** 2;
    }
    const t = c.currentTime, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + 1);
    g.gain.value = .55; src.connect(f); f.connect(g); g.connect(c.destination); src.start(t);
    this.play([[170, 0, .35, .13, 75], [392, .02, .28, .07, 370], [311, .12, .32, .07, 294], [233, .24, .45, .08, 208]]);
  },
};
/* Вибрация на Android. На iPhone её даёт только касание настоящего переключателя, он лежит поверх кнопки «Да». */
function haptic() { if (navigator.vibrate) navigator.vibrate(8); }
function toast(text) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  document.getElementById('toasts').append(el); setTimeout(() => el.remove(), 2600);
}

/* ================== журнал ================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'), plus: svg('<path d="M12 4v16M4 12h16"/>'),
  ok: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  erase: svg('<path d="M9 19l-5-5 9-9 7 7-7 7zM8.5 9.5l7 7M9 19h11"/>'),
  skip: svg('<path d="M4 14a8 8 0 0 1 14-4M19 4.5v6h-6"/><circle cx="12" cy="18" r="1"/>'),
  broom: svg('<path d="M20 4l-8 8M9 9l6 6-3 5-8-8zM8 16l-2 1"/>'), grip: svg('<path d="M4 8h16M4 12h16M4 16h16"/>'),
};
// panel: {id, day, sticky}; swept — отмеченные привычки, убранные из списка
const ui = { tab: 'journal', week: monday(todayKey()), panel: null, filter: 'today', tag: null, swept: new Set(), bar: [0, 0] };
const filterDay = () => ui.filter === 'today' ? todayKey() : ui.filter === 'yesterday' ? addDays(todayKey(), -1) : null;
const due = (h, d) => !st(d, h) && h.start <= d;
const tagged = () => active().filter(h => !ui.tag || h.tags.includes(ui.tag));
const shown = () => { const d = filterDay(); return tagged().filter(h => !d || due(h, d) || (st(d, h) && !ui.swept.has(h.id))); };
const sweepMarked = () => { const d = filterDay(); if (d) tagged().forEach(h => st(d, h) && ui.swept.add(h.id)); };

const STATE = { done: 'сделано', fail: 'не сделано', skip: 'пропуск' };
function cellClass(h, d, ch) {
  const link = h.chain !== false && ch.len >= 3 && ch.days.has(d);
  return `cell ${st(d, h) || ''}${link ? ' link' : ''}${link && ch.last === d ? ' last' : ''}${d > todayKey() ? ' future' : ''}`;
}
function rowHTML(h) {
  const ch = chainOf(h);
  return `<section class="row" data-row="${h.id}"><div class="row-head"><strong>${esc(h.name)}</strong>
    ${h.type !== 'check' ? `<span class="goal">${h.target} ${esc(unit(h))}</span>` : ''}<span class="chain${h.chain !== false && ch.len >= 3 ? ' on' : ''}"></span></div>
    <div class="cells">${weekOf(ui.week).map(d => `<button data-a="cell" data-id="${h.id}" data-d="${d}" class="${cellClass(h, d, ch)}"><span></span></button>`).join('')}</div>
    <div class="drawer"><div></div></div></section>`;
}
function renderJournal() {
  const hs = active(), t = todayKey();
  if (ui.tag && !hs.some(h => h.tags.includes(ui.tag))) ui.tag = null; // метку убрали у последней привычки
  const rows = shown();
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const lb = db.settings.lastBackup;
  const stale = hs.length && (lb ? lb <= addDays(t, -7) : Object.keys(db.log).length >= 5);
  let banner = '';
  if (ios && !app && !db.settings.installHintClosed) banner = `<div class="banner"><p>Чтобы поставить приложение: «Поделиться» → «На экран Домой». Отмечай уже в нём.</p><button class="btn soft" data-a="hidehint">Скрыть</button></div>`;
  else if (stale) banner = `<div class="banner"><p>Пора сохранить копию данных</p><button class="btn" data-a="export">Сохранить</button></div>`;
  const body = rows.length ? rows.map(rowHTML).join('')
    : hs.length ? `<div class="empty"><svg class="tick" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28"/><path d="M20 33l8 8 16-17"/></svg><h2>Здесь всё отмечено</h2><p>Осталось только отдыхать.</p><button class="btn soft" data-a="showall">Показать все привычки</button></div>`
    : `<div class="empty"><h2>Пока нет привычек</h2><p>Добавь первую и отмечай её каждый день.</p><button class="btn" data-a="new">Новая привычка</button></div>`;
  view.innerHTML = `<header class="top"><button class="round" data-a="manage" aria-label="Список привычек">${I.menu}</button>
    <div><label class="date"><span></span><input type="date" max="${t}" aria-label="Выбрать дату"></label><div class="wbar" role="img"><i class="g" style="width:${ui.bar[0]}%"></i><i class="r" style="width:${ui.bar[1]}%"></i></div></div>
    <button class="round" data-a="new" aria-label="Новая привычка">${I.plus}</button></header>
    <div id="slide"><div class="week">${weekOf(ui.week).map((d, i) => `<button data-a="day" data-d="${d}" class="${i > 4 ? 'we' : ''}${d === t ? ' today' : ''}" ${d > t ? 'disabled' : ''}><small>${WD[i]}</small><b>${toDate(d).getDate()}</b></button>`).join('')}</div>
    <div class="filters"></div>${banner}<div id="rows">${body}</div></div>`;
  if (ui.panel && !rows.some(h => h.id === ui.panel.id)) ui.panel = null;
  refresh();
}
/* Меняет классы на месте, чтобы цвета и точки переходили плавно. */
function refresh() {
  if (ui.tab !== 'journal') return;
  const t = todayKey(), p = ui.panel, week = weekOf(ui.week);
  $('.date span').textContent = (p ? (p.day === t ? 'Сегодня' : p.day === addDays(t, -1) ? 'Вчера' : `${WD_FULL[dow(p.day)]}, ${short(p.day)} ${p.day.slice(0, 4)}`)
    : ui.week === monday(t) ? 'Эта неделя' : `${short(week[0])} – ${short(week[6])}`) + ' ▾';
  $$('.week button').forEach(b => b.classList.toggle('sel', !!p && b.dataset.d === p.day));
  let g = 0, r = 0, all = 0;
  tagged().forEach(h => week.forEach(d => { const s = st(d, h); if (d > t || d < h.start || s === 'skip') return; all++; if (s === 'done') g++; if (s === 'fail') r++; }));
  ui.bar = [g, r].map(x => all ? x / all * 100 : 0);
  $('.wbar .g').style.width = ui.bar[0] + '%';
  $('.wbar .r').style.width = ui.bar[1] + '%';
  $('.wbar').setAttribute('aria-label', `За неделю сделано ${g} из ${all}`);

  const tags = [...new Set(active().flatMap(h => h.tags))];
  const left = d => tagged().filter(h => due(h, d)).length;
  const y = left(addDays(t, -1)), fd = filterDay();
  const broom = fd && shown().some(h => st(fd, h));
  const html = active().length ? `<div class="tags">${tags.map(x => `<button class="tag ${x === ui.tag ? 'on' : ''}" data-a="tag" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    ${y || ui.filter === 'yesterday' ? `<button class="pill ${ui.filter === 'yesterday' ? 'on' : ''}" data-a="filter" data-v="yesterday">${y}<small>Вчера</small></button>` : ''}
    <button class="pill ${ui.filter === 'today' ? 'on' : ''}" data-a="filter" data-v="today">${left(t)}<small>Сегодня</small></button>
    ${broom ? `<button class="pill broom" data-a="sweep" aria-label="Убрать отмеченные">${I.broom}</button>` : ''}` : '';
  const f = $('.filters');
  if (f.dataset.h !== html) {
    const x = $('.tags') ? $('.tags').scrollLeft : 0;
    f.innerHTML = html; f.dataset.h = html;
    if ($('.tags')) $('.tags').scrollLeft = x;
  }

  $$('[data-row]').forEach(row => {
    const h = byId(row.dataset.row), ch = chainOf(h), badge = $('.chain', row), on = h.chain !== false && ch.len >= 3;
    badge.classList.toggle('on', on); if (on) badge.textContent = ch.len; badge.setAttribute('aria-hidden', !on);
    $$('.cell', row).forEach(c => {
      const d = c.dataset.d, v = entry(d, h).v;
      c.className = cellClass(h, d, ch);
      c.firstChild.textContent = v && !c.classList.contains('link') ? v : '';
      c.setAttribute('aria-label', `${h.name}, ${short(d)}: ${STATE[st(d, h)] || 'не отмечено'}`);
    });
    drawPanel(row, h);
  });
}
const key = (s, cls, icon, label) => `<button class="key ${cls}" data-a="mark" data-s="${s}"><span>${icon}</span>${label}</button>`;
function drawPanel(row, h) {
  const dr = $('.drawer', row), p = ui.panel, open = !!p && p.id === h.id;
  if (open && !$('.keys', dr)) {
    dr.firstChild.innerHTML = `<div class="keys"><div class="ptr"><i></i></div>
      ${h.type !== 'check' ? `<div class="amount"><button data-a="step" data-n="-1" aria-label="Меньше">−</button><label><input inputmode="decimal" data-amount aria-label="Сколько сделано">из ${h.target} ${esc(unit(h))}</label><button data-a="step" data-n="1" aria-label="Больше">+</button></div>` : ''}
      <div class="kgrid">${key('', 'erase', I.erase, 'Стереть')}<div class="key yes"><input class="touch" type="checkbox" switch data-a="mark" data-s="done" aria-label="Да"><span>${I.ok}</span>Да</div>${key('fail', 'no', I.x, 'Нет')}${key('skip', '', I.skip, 'Пропуск')}</div></div>`;
    dr.offsetHeight; // запускает анимацию раскрытия
  }
  dr.classList.toggle('open', open); dr.inert = !open;
  if (!open) return;
  $('.ptr', dr).classList.toggle('dark', p.sticky);
  $('.ptr i', dr).style.transform = `translateX(${dow(p.day) * 100}%)`;
  const a = $('[data-amount]', dr);
  if (a) a.value = entry(p.day, h).v || 0;
}
/* Новая панель закрывается после отметки. Если перейти в ней на другой день, остаётся открытой. */
function openPanel(id, day) {
  if (day > todayKey()) return;
  const p = ui.panel;
  if (p && p.id === id && p.day === day) return closed();
  ui.panel = { id, day, sticky: !!p && p.id === id };
  refresh(); reveal();
}
/* Панель нижней привычки не должна прятаться под меню. */
function reveal() {
  setTimeout(() => {
    const row = ui.panel && $(`[data-row="${ui.panel.id}"]`); if (!row) return;
    const over = $('.cells', row).getBoundingClientRect().bottom + $('.keys', row).offsetHeight + 24 - $('.tabbar').getBoundingClientRect().top;
    if (over > 0) scrollBy({ top: over, behavior: calm() ? 'auto' : 'smooth' });
  }, 310);
}
function closed() { ui.panel = null; refresh(); if (db.settings.autoHide) setTimeout(sweep, 450); }
const BIG = n => n % 50 === 0 || [7, 14, 21, 30, 365].includes(n);
function change(k, h, patch) {
  const was = st(k, h), a = chainOf(h);
  setEntry(k, h, patch); save();
  const s = st(k, h), b = chainOf(h), on = h.chain !== false;
  if (s === was) return;
  haptic();
  const row = ui.tab === 'journal' ? $(`[data-row="${h.id}"]`) : null, cell = row && $(`.cell[data-d="${k}"]`, row);
  if (cell) move(cell, [{ transform: 'scale(1)' }, { transform: 'scale(.86)' }, { transform: 'scale(1)' }], { duration: 260 });
  if (on && s === 'done' && b.len >= 3 && b.len > a.len) {
    if (BIG(b.len)) sfx.party(); else sfx.bell();
    if (row) requestAnimationFrame(() => grow(row, b.len));
  } else if (on && s === 'fail' && a.len >= 3 && b.len < a.len) {
    sfx.crumble();
    if (!row) return;
    grains([...$$('.cell', row).filter(c => a.days.has(c.dataset.d) && !b.days.has(c.dataset.d)), $('.chain', row)], false);
    move($('.cells', row), [0, -4, 4, -3, 2, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 340 });
  }
}
const markPatch = (k, h, s) => s === 'done' && h.type !== 'check' ? { s, v: Math.max(entry(k, h).v || 0, h.target) } : s ? { s } : { s, v: 0 };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function move(el, frames, opt) { if (!calm() && el.animate) return el.animate(frames, { easing: 'ease-out', ...opt }); }
/* По серии пробегает волна, затем подпрыгивает счётчик. */
function grow(row, len) {
  const dots = $$('.cell.link', row), badge = $('.chain', row);
  dots.forEach((c, i) => move(c, [{ transform: 'scale(1)' }, { transform: 'scale(2.1)' }, { transform: 'scale(1)' }], { duration: 300, delay: i * 60, pseudoElement: '::after' }));
  move(badge, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 380, delay: dots.length * 60 });
  if (BIG(len)) setTimeout(() => grains([badge, ...dots], true), dots.length * 60);
}
/* Крупинки: сыплются вниз при обвале, взлетают на круглой дате. */
function grains(els, up) {
  if (calm()) return;
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), q = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.className = 'grains'; cv.width = W * q; cv.height = H * q; g.scale(q, q); document.body.append(cv);
  const col = up ? ['#5cc46c', '#1c8a43', '#f5b82e'] : ['#5cc46c', '#4aa95a', '#2d7f3d'];
  const ps = els.flatMap(e => {
    const r = e.getBoundingClientRect();
    return r.width ? Array.from({ length: up ? 16 : 34 }, () => ({
      x: r.left + Math.random() * r.width, y: r.top + Math.random() * r.height, at: up ? 0 : Math.random() * 260,
      vx: (Math.random() - .5) * (up ? 260 : 50), vy: up ? -120 - Math.random() * 260 : Math.random() * 30, z: 1.2 + Math.random() * 2, c: col[Math.random() * 3 | 0],
    })) : [];
  });
  const t0 = performance.now(), life = 1050;
  requestAnimationFrame(function frame(now) {
    const ms = now - t0; g.clearRect(0, 0, W, H);
    if (ms > life) return cv.remove();
    ps.forEach(p => {
      const t = Math.max(0, ms - p.at) / 1000; if (!t) return;
      g.globalAlpha = Math.max(0, 1 - ms / life); g.fillStyle = p.c;
      g.beginPath(); g.arc(p.x + p.vx * t, p.y + p.vy * t + 380 * t * t, p.z, 0, 7); g.fill();
    });
    requestAnimationFrame(frame);
  });
}
function setAmount(v) {
  const p = ui.panel, h = byId(p.id), s = st(p.day, h);
  v = Math.max(0, round(v) || 0);
  change(p.day, h, { v, s: v >= h.target ? 'done' : s === 'done' ? null : s });
  refresh();
}
function sweep() {
  const d = filterDay();
  if (!d || ui.tab !== 'journal' || ui.panel) return;
  const gone = shown().filter(h => st(d, h)).map(h => $(`[data-row="${h.id}"]`)).filter(Boolean);
  if (!gone.length) return;
  gone.forEach(r => { r.style.height = r.offsetHeight + 'px'; r.offsetHeight; r.classList.add('gone'); r.style.height = 0; });
  sweepMarked();
  setTimeout(() => { if (ui.tab === 'journal') renderJournal(); }, 330);
}
function goWeek(n, from = 0) {
  const w = addDays(ui.week, n * 7), el = $('#slide');
  if (w > monday(todayKey())) return back(el, from);
  ui.panel = null; el.style.transform = '';
  const swap = () => {
    if (ui.tab !== 'journal') return;
    ui.week = w; renderJournal();
    move($('#slide'), [{ transform: `translateX(${n * 60}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.3,.7,.2,1)' });
  };
  move(el, [{ transform: `translateX(${from}px)`, opacity: 1 }, { transform: `translateX(${-n * 70}%)`, opacity: 0 }], { duration: 150, easing: 'ease-in', fill: 'forwards' });
  setTimeout(swap, calm() ? 0 : 150);
}
function back(el, from) { el.style.transform = ''; move(el, [{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3,1.4,.5,1)' }); }

/* ================== статистика и настройки ================== */
function renderStats() {
  const hs = active(), t = todayKey();
  if (!hs.length) { view.innerHTML = '<div class="page"><h1>Статистика</h1><div class="empty">Появится после первых отметок.</div></div>'; return; }
  const now = tally(hs, addDays(t, -29), t), prev = tally(hs, addDays(t, -59), addDays(t, -30));
  const diff = now == null || prev == null ? null : Math.round((now - prev) * 100);
  const wd = WD.map((_, i) => {
    let done = 0, all = 0;
    hs.forEach(h => {
      for (let d = addDays(monday(t), i - 77); d <= t; d = addDays(d, 7)) {
        const s = st(d, h);
        if (d < h.start || s === 'skip' || (d === t && !s)) continue;
        all++; if (s === 'done') done++;
      }
    });
    return all >= 3 ? done / all : null;
  });
  const known = wd.filter(x => x != null), low = Math.min(...known);
  const weak = known.length > 3 && Math.max(...known) - low >= .1 ? WD[wd.indexOf(low)] : null;
  view.innerHTML = `<div class="page"><h1>Статистика</h1><div class="tiles">
    <div><b>${pct(now)}</b>выполнено за 30 дней</div>
    <div><b>${diff == null ? '—' : (diff > 0 ? '+' : '') + diff}</b>п.п. к прошлым 30 дням</div>
    <div><b>${Math.max(...hs.map(h => chainOf(h).len))}</b>самая длинная серия сейчас</div></div>
    <h2>По дням недели, 12 недель</h2>${wd.map((r, i) => `<div class="meter"><span>${WD[i]}</span><i><i style="width:${(r || 0) * 100}%"></i></i><b>${pct(r)}</b></div>`).join('')}
    <p class="note">${weak ? `Самый слабый день: ${weak}.` : 'Слабый день пока не выделяется.'}</p>
    <h2>Привычки и текущие серии</h2>${hs.map(h => `<button class="stat" data-a="detail" data-id="${h.id}"><strong><span>${esc(h.name)}</span><span>${chainOf(h).len}</span></strong><p>Лучшая серия ${bestOf(h)} · за 30 дней ${pct(tally([h], addDays(t, -29), t))}</p></button>`).join('')}</div>`;
}
function renderSetup() {
  const s = db.settings;
  const sw = (k, name, sub) => `<button class="line" data-a="toggle" data-k="${k}" role="switch" aria-checked="${!!s[k]}"><span>${name}<small>${sub}</small></span><i class="switch ${s[k] ? 'on' : ''}"></i></button>`;
  view.innerHTML = `<div class="page"><h1>Настройки</h1><div class="group">${sw('sound', 'Звуки серии', 'Не слышны в беззвучном режиме')}${sw('tapSound', 'Щелчки при касании', 'Тихие, работают вместе со звуками серии')}${sw('autoNext', 'Сразу к следующей привычке', 'После отметки откроется следующая неотмеченная')}${sw('autoHide', 'Сразу убирать отмеченные', 'Иначе их убирает кнопка с метлой')}</div>
    <h2>Копия данных</h2><div class="group"><button class="line" data-a="export"><span>Сохранить копию<small>${s.lastBackup ? 'Последняя: ' + short(s.lastBackup) : 'Ещё не делалась'}</small></span></button>
    <button class="line" data-a="import"><span>Восстановить из копии<small>Заменит текущие данные</small></span></button></div>
    <p class="note">Отметки хранятся только на этом телефоне. Если удалить иконку, они удалятся вместе с ней.</p></div>`;
}
function render() {
  $$('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  ({ journal: renderJournal, stats: renderStats, setup: renderSetup })[ui.tab]();
}

/* ================== листы ================== */
const stack = [];
const cur = () => stack[stack.length - 1].data;
function redraw() { const s = stack[stack.length - 1]; if (s) s.el.firstChild.innerHTML = s.draw(s.data); }
function push(draw, data) {
  const el = document.createElement('div');
  el.className = 'layer'; el.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"></div>';
  $('#sheets').append(el); stack.push({ el, draw, data }); redraw(); document.body.classList.add('lock');
}
function pop() {
  const s = stack.pop(); if (!s) return;
  s.el.classList.add('bye'); s.el.firstChild.style.transform = ''; document.body.classList.toggle('lock', !!stack.length); setTimeout(() => s.el.remove(), 300);
  redraw(); render();
}
const seg = (a, opts, now) => `<div class="seg">${opts.map(([v, l]) => `<button data-a="${a}" data-v="${v}" class="${v === now ? 'on' : ''}">${l}</button>`).join('')}</div>`;

function manageSheet(d) {
  const list = d.arch ? db.habits.filter(h => h.archived) : active();
  return `<div class="bar"><button class="round ok" data-a="close" aria-label="Готово">${I.ok}</button>${seg('arch', [['', 'Активные'], ['1', 'Архив']], d.arch)}<button class="round" data-a="new" aria-label="Новая привычка">${I.plus}</button></div>
    <h2>Привычки</h2><div class="group">${list.map(h => d.arch
      ? `<div class="item"><span class="name" style="padding-left:16px">${esc(h.name)}</span><button class="btn soft" data-a="restore" data-id="${h.id}">Вернуть</button><button class="btn soft" data-a="purge" data-id="${h.id}">Удалить</button></div>`
      : `<div class="item" data-id="${h.id}"><button class="del" data-a="archive" data-id="${h.id}" aria-label="Убрать в архив"><i></i></button><button class="name" data-a="edit" data-id="${h.id}">${esc(h.name)}<small>${esc([TYPES[h.type], ...h.tags].join(' · '))}</small></button><span class="grip" data-grip>${I.grip}</span></div>`).join('')}</div>
    ${list.length ? '' : '<p class="note">Здесь пусто.</p>'}${d.arch ? '' : '<p class="note">Красная кнопка убирает привычку в архив. История сохраняется.</p>'}`;
}
function formSheet(d) {
  const f = (k, label, ph, extra = '') => `<div class="field"><label for="f-${k}">${label}</label><input class="r" id="f-${k}" data-f="${k}" value="${esc(d[k] || '')}" placeholder="${ph}" maxlength="20" autocomplete="off" ${extra}></div>`;
  return `<div class="bar"><button class="round" data-a="close" aria-label="Закрыть">${I.x}</button><span>${d.id ? 'Привычка' : 'Новая привычка'}</span><button class="round ok" data-a="saveform" aria-label="Сохранить">${I.ok}</button></div>
    <div class="group"><div class="field"><input data-f="name" value="${esc(d.name)}" placeholder="Название" maxlength="60" autocomplete="off" aria-label="Название"><button data-a="ideas">Идеи</button></div>
    ${d.ideas ? `<div class="wrap">${IDEAS.map(x => `<button class="tag" data-a="idea" data-v="${x}">${x}</button>`).join('')}</div>` : ''}</div>
    <h2>Как отмечать</h2><div class="group">${seg('type', Object.entries(TYPES), d.type)}
    ${d.type !== 'check' ? f('target', 'Цель на день', '', 'inputmode="decimal"') : ''}${d.type === 'number' ? f('unit', 'Единица', 'стаканов') : ''}</div>
    <h2>Метки</h2><div class="group wrap">${[...new Set([...TAGS, ...db.habits.flatMap(h => h.tags), ...d.tags])].map(x => `<button class="tag ${d.tags.includes(x) ? 'on' : ''}" data-a="ftag" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <p class="note">По меткам можно фильтровать журнал.</p>
    <div class="group"><button class="line" data-a="fchain" role="switch" aria-checked="${d.chain !== false}"><span>Серии</span><i class="switch ${d.chain !== false ? 'on' : ''}"></i></button></div>
    <p class="note">Серия видна с 3 зелёных дней подряд. Пропуск её не прерывает. Если не отмечать 3 дня, она скроется, пока не заполнишь их.</p>
    <h2>Описание</h2><div class="group"><textarea data-f="note" maxlength="500" aria-label="Описание">${esc(d.note || '')}</textarea></div>`;
}
function detailSheet(d) {
  const h = byId(d.id), t = todayKey(), [y, m] = d.month.split('-').map(Number), first = d.month + '-01';
  const mark = { done: '✓', fail: '✕', skip: '–' };
  const cells = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
    const k = `${d.month}-${pad(i + 1)}`, s = st(k, h);
    return `<button class="${s || ''}" data-a="cal" data-d="${k}" ${k > t ? 'disabled' : ''}>${i + 1}<small>${mark[s] || ''}</small></button>`;
  }).join('');
  return `<div class="bar"><button class="round" data-a="close" aria-label="Закрыть">${I.x}</button><span>${esc(h.name)}</span></div>
    <div class="tiles"><div style="background:#fff"><b>${chainOf(h).len}</b>серия сейчас</div><div style="background:#fff"><b>${bestOf(h)}</b>лучшая серия</div><div style="background:#fff"><b>${pct(tally([h], h.start, t))}</b>за всё время</div></div>
    <div class="cal-h"><button class="round" data-a="month" data-n="-1" aria-label="Прошлый месяц">‹</button><strong>${MONTHS[m - 1]} ${y}</strong><button class="round" data-a="month" data-n="1" aria-label="Следующий месяц">›</button></div>
    <div class="cal">${WD.map(w => `<span>${w}</span>`).join('')}${'<span></span>'.repeat(dow(first))}${cells}</div>
    <p class="note">✓ сделано, ✕ не сделано, – пропуск. Нажимай на день, чтобы поменять отметку.</p>${h.note ? `<h2>Описание</h2><p class="note">${esc(h.note)}</p>` : ''}`;
}

/* ================== копия данных ================== */
async function exportData() {
  const name = `privychki-${todayKey()}.json`;
  const file = new File([JSON.stringify({ app: 'habit-tracker', data: db })], name, { type: 'application/json' });
  if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Не удалось сохранить копию'); return; }
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  db.settings.lastBackup = todayKey(); save(); render(); toast('Копия сохранена');
}
async function importData(file) {
  let d;
  try { d = JSON.parse(await file.text()); d = d.data || d; } catch (e) { d = null; }
  if (!valid(d)) return toast('Это не копия привычек');
  if (!confirm(`Восстановить копию? Привычек: ${d.habits.length}. Текущие данные заменятся.`)) return;
  db = normalize(d); db.settings.starter = true; save(); ui.swept.clear(); sweepMarked(); render(); toast('Данные восстановлены');
}

/* ================== действия ================== */
const A = {
  tab(e) { ui.tab = e.dataset.tab; ui.panel = null; if (ui.tab === 'journal') ui.week = monday(todayKey()); render(); scrollTo(0, 0); },
  cell(e) { openPanel(e.dataset.id, e.dataset.d); },
  day(e) {
    const d = e.dataset.d, p = ui.panel;
    if (p) return openPanel(p.id, d);
    const h = shown().find(x => !st(d, x)) || shown()[0];
    if (h) openPanel(h.id, d);
  },
  mark(e) {
    const p = ui.panel; if (!p) return;
    const h = byId(p.id);
    change(p.day, h, markPatch(p.day, h, e.dataset.s || null));
    if (p.sticky) return refresh();
    const list = shown(), i = list.indexOf(h);
    const next = db.settings.autoNext && e.dataset.s && [...list.slice(i + 1), ...list.slice(0, i)].find(x => due(x, p.day));
    if (!next) return closed();
    ui.panel = { id: next.id, day: p.day, sticky: false }; refresh(); reveal();
  },
  step(e) { const p = ui.panel, h = byId(p.id); setAmount((entry(p.day, h).v || 0) + e.dataset.n * (h.type === 'time' ? 5 : 1)); },
  filter(e) { ui.filter = ui.filter === e.dataset.v ? null : e.dataset.v; ui.panel = null; ui.swept.clear(); sweepMarked(); renderJournal(); },
  showall() { ui.filter = null; renderJournal(); },
  tag(e) { ui.tag = ui.tag === e.dataset.v ? null : e.dataset.v; ui.panel = null; renderJournal(); },
  sweep() { ui.panel = null; refresh(); sweep(); },
  hidehint() { db.settings.installHintClosed = true; save(); render(); },
  toggle(e) { const k = e.dataset.k; db.settings[k] = !db.settings[k]; save(); render(); if (k === 'sound') sfx.bell(); haptic(); },
  export: exportData,
  import() { $('#import-file').click(); },
  close: pop,
  manage() { push(manageSheet, { arch: '' }); },
  arch(e) { cur().arch = e.dataset.v; redraw(); },
  archive(e) { byId(e.dataset.id).archived = true; save(); redraw(); toast('Убрано в архив'); },
  restore(e) { byId(e.dataset.id).archived = false; save(); redraw(); },
  purge(e) {
    const h = byId(e.dataset.id);
    if (!confirm(`Удалить «${h.name}» вместе с историей? Отменить нельзя.`)) return;
    db.habits = db.habits.filter(x => x !== h);
    Object.keys(db.log).forEach(k => { delete db.log[k][h.id]; if (!Object.keys(db.log[k]).length) delete db.log[k]; });
    save(); redraw();
  },
  new() { push(formSheet, { name: '', type: 'check', target: 1, unit: '', tags: ui.tag ? [ui.tag] : [], note: '' }); },
  edit(e) { const h = byId(e.dataset.id); push(formSheet, { ...h, tags: [...h.tags] }); },
  ideas() { cur().ideas = !cur().ideas; redraw(); },
  idea(e) { Object.assign(cur(), { name: e.dataset.v, ideas: false }); redraw(); },
  type(e) { const d = cur(); if (d.type !== e.dataset.v) { d.type = e.dataset.v; d.target = { check: 1, number: 8, time: 20 }[d.type]; } redraw(); },
  ftag(e) { const d = cur(), v = e.dataset.v; d.tags = d.tags.includes(v) ? d.tags.filter(x => x !== v) : [...d.tags, v]; redraw(); },
  fchain() { const d = cur(); d.chain = d.chain === false; redraw(); },
  saveform() {
    const d = cur(), name = d.name.trim();
    if (!name) return toast('Напиши название');
    const v = {
      name, type: d.type, unit: (d.unit || '').trim(), tags: d.tags, chain: d.chain !== false, note: d.note || '',
      target: d.type === 'check' ? 1 : Math.max(0.1, parseFloat(String(d.target).replace(',', '.')) || 1),
    };
    if (d.id) Object.assign(byId(d.id), v);
    else db.habits.push({ id: uid(), ...v, start: todayKey(), order: Math.max(-1, ...db.habits.map(h => h.order)) + 1 });
    save(); pop();
  },
  detail(e) { push(detailSheet, { id: e.dataset.id, month: todayKey().slice(0, 7) }); },
  month(e) {
    const d = cur(), [y, m] = d.month.split('-').map(Number), n = keyOf(new Date(y, m - 1 + +e.dataset.n, 1)).slice(0, 7);
    if (n <= todayKey().slice(0, 7)) { d.month = n; redraw(); }
  },
  cal(e) {
    const h = byId(cur().id), k = e.dataset.d, o = [null, 'done', 'skip', 'fail']; // «нет» последним, чтобы не рушить серию по пути к пропуску
    change(k, h, markPatch(k, h, o[(o.indexOf(st(k, h)) + 1) % 4])); redraw();
  },
};
let swiped = false;
document.addEventListener('click', e => {
  if (swiped) { swiped = false; e.preventDefault(); return; }
  // iOS не снимает фокус с поля при нажатии кнопки: сохраняем число до смены дня
  const f = document.activeElement;
  if (f && 'amount' in f.dataset && e.target !== f) f.blur();
  if (e.target.classList.contains('layer')) return pop();
  const el = e.target.closest('[data-a]');
  if (el) { sfx.wake(); sfx.tap(); }
  // переключатель сначала щёлкает сам, потом панель закрывается
  if (el && el.classList.contains('touch')) return void setTimeout(() => A.mark(el));
  if (el && !el.disabled && A[el.dataset.a]) A[el.dataset.a](el);
});
document.addEventListener('input', e => { const k = e.target.dataset.f; if (k) cur()[k] = e.target.value; });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.type === 'date' && isDay(t.value) && t.value <= todayKey()) {
    const v = t.value; ui.week = monday(v); ui.panel = null; renderJournal();
    if (shown()[0]) openPanel(shown()[0].id, v);
  }
  if ('amount' in t.dataset && ui.panel) setAmount(parseFloat(t.value.replace(',', '.')));
  if (t.id === 'import-file') { if (t.files[0]) importData(t.files[0]); t.value = ''; }
});
document.addEventListener('focusin', e => { if ('amount' in e.target.dataset) e.target.value = e.target.value === '0' ? '' : e.target.value; });
document.addEventListener('focusout', e => { if ('amount' in e.target.dataset && !e.target.value) e.target.value = 0; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') pop(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });

/* смахивание недель: страница едет за пальцем */
let sw = null;
view.addEventListener('touchstart', e => {
  swiped = false;
  sw = ui.tab === 'journal' && e.touches.length === 1 && !e.target.closest('.tags, input') ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, on: null } : null;
}, { passive: true });
view.addEventListener('touchmove', e => {
  if (!sw || sw.on === false) return;
  const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
  if (sw.on === null) { if (Math.hypot(dx, dy) < 10) return; sw.on = Math.abs(dx) > Math.abs(dy) * 1.4; if (!sw.on) return; }
  sw.dx = dx < 0 && ui.week === monday(todayKey()) ? dx / 5 : dx; // вперёд от текущей недели некуда
  $('#slide').style.transform = `translateX(${sw.dx}px)`;
}, { passive: true });
const endSwipe = ok => {
  const s = sw; sw = null;
  if (!s || !s.on) return;
  swiped = true; setTimeout(() => { swiped = false; }, 350);
  if (ok && Math.abs(s.dx) > 60) goWeek(s.dx > 0 ? -1 : 1, s.dx); else back($('#slide'), s.dx);
};
view.addEventListener('touchend', () => endSwipe(true), { passive: true });
view.addEventListener('touchcancel', () => endSwipe(false), { passive: true });

/* лист закрывается смахиванием вниз; форму так не закрываем, чтобы не потерять ввод */
let pull = null;
const sheets = $('#sheets');
sheets.addEventListener('touchstart', e => {
  const el = e.target.closest('.sheet'), top = stack[stack.length - 1];
  pull = el && top && top.draw !== formSheet && el.scrollTop <= 0 && !e.target.closest('[data-grip]') ? { el, y: e.touches[0].clientY, dy: 0 } : null;
}, { passive: true });
sheets.addEventListener('touchmove', e => {
  if (!pull) return;
  pull.dy = pull.el.scrollTop > 0 ? 0 : Math.max(0, e.touches[0].clientY - pull.y);
  pull.el.style.transform = pull.dy > 6 ? `translateY(${pull.dy}px)` : '';
}, { passive: true });
['touchend', 'touchcancel'].forEach(t => sheets.addEventListener(t, () => {
  const p = pull; pull = null;
  if (!p || p.dy <= 6) return;
  if (t === 'touchend' && p.dy > 110) return pop();
  p.el.style.transform = ''; move(p.el, [{ transform: `translateY(${p.dy}px)` }, { transform: 'none' }], { duration: 220 });
}, { passive: true }));

/* перетаскивание порядка */
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest('[data-grip]'); if (!grip) return;
  const item = grip.parentElement, box = item.parentElement;
  let y0 = e.clientY;
  item.classList.add('drag');
  const drag = ev => {
    const dy = ev.clientY - y0, n = item.nextElementSibling, p = item.previousElementSibling;
    if (n && dy > n.offsetHeight / 2) { y0 += n.offsetHeight; n.after(item); }
    else if (p && dy < -p.offsetHeight / 2) { y0 -= p.offsetHeight; p.before(item); }
    item.style.transform = `translateY(${ev.clientY - y0}px)`;
  };
  const end = () => {
    ['pointerup', 'pointercancel'].forEach(x => document.removeEventListener(x, end));
    document.removeEventListener('pointermove', drag);
    item.classList.remove('drag'); item.style.transform = '';
    $$('.item[data-id]', box).forEach((x, i) => { byId(x.dataset.id).order = i; });
    save();
  };
  document.addEventListener('pointermove', drag);
  ['pointerup', 'pointercancel'].forEach(x => document.addEventListener(x, end));
});

/* журнал: зажать ряд и перетащить */
let held = null;
view.addEventListener('touchstart', e => {
  drop();
  const row = e.target.closest('.row-head, .cells') && e.target.closest('[data-row]');
  if (!row || e.touches.length > 1 || $$('[data-row]').length < 2) return;
  const { clientX: x, clientY: y } = e.touches[0];
  held = { row, x, y, y0: y, on: false, timer: setTimeout(lift, 350) };
}, { passive: true });
function lift() {
  held.on = true; sw = null;
  held.row.classList.add('lift'); haptic(); edge();
}
function follow() {
  const { row } = held;
  const swap = (x, down) => {
    const size = row.offsetHeight;
    held.y0 += down ? x.offsetHeight : -x.offsetHeight;
    // двигаем соседа: ряд под пальцем остаётся на месте, и iPhone не теряет касание
    if (down) row.before(x); else row.after(x);
    move(x, [{ transform: `translateY(${down ? size : -size}px)` }, { transform: 'none' }], { duration: 200 });
  };
  for (;;) {
    const dy = held.y - held.y0, n = row.nextElementSibling, p = row.previousElementSibling;
    if (n && dy > n.offsetHeight / 2) swap(n, true);
    else if (p && dy < -p.offsetHeight / 2) swap(p, false);
    else break;
  }
  row.style.transform = `translateY(${held.y - held.y0}px)`;
}
/* у края экрана список прокручивается сам */
function edge() {
  if (!held || !held.on) return;
  const step = held.y < 110 ? -7 : held.y > innerHeight - 130 ? 7 : 0;
  if (step) { const was = scrollY; scrollBy(0, step); held.y0 -= scrollY - was; follow(); }
  requestAnimationFrame(edge);
}
function drop() {
  const d = held; held = null;
  if (!d) return;
  clearTimeout(d.timer);
  if (!d.on) return;
  swiped = true; setTimeout(() => { swiped = false; }, 350);
  const from = d.row.style.transform || 'none';
  d.row.classList.remove('lift'); d.row.style.transform = '';
  if (!d.row.isConnected) return;
  move(d.row, [{ transform: from }, { transform: 'none' }], { duration: 200 });
  // скрытые сейчас привычки остаются на своих местах
  const ids = $$('[data-row]').map(x => x.dataset.row), queue = ids.map(byId);
  active().map(h => ids.includes(h.id) ? queue.shift() : h).forEach((h, i) => { h.order = i; });
  save();
}
view.addEventListener('touchmove', e => {
  if (!held) return;
  const { clientX: x, clientY: y } = e.touches[0];
  if (!held.on) { if (Math.hypot(x - held.x, y - held.y) > 8) drop(); return; }
  if (e.cancelable) e.preventDefault();
  held.y = y; follow();
}, { passive: false });
['touchend', 'touchcancel'].forEach(t => view.addEventListener(t, drop));

/* новый день и обновления */
let seen = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { if (sfx.ctx) { sfx.ctx.close(); sfx.ctx = null; } return; } // после сворачивания iOS глушит старый звук
  if (todayKey() !== seen) {
    seen = todayKey();
    Object.assign(ui, { week: monday(seen), panel: null, filter: 'today' });
    ui.swept.clear(); sweepMarked();
    if (!stack.length) render();
  }
  if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  let once = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had && !once && !stack.length && !ui.panel) { once = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}
/* Стартовые привычки: добавляются один раз, удалённые не возвращаются */
if (!db.settings.starter) {
  const have = db.habits.map(h => h.name.trim().toLowerCase());
  ['Подъём по первому будильнику', 'Медитация', 'Аффирмации', 'Чтение книги', 'Разминка ног', 'Планирование дня вечером']
    .filter(name => !have.includes(name.toLowerCase()))
    .forEach(name => db.habits.push({ id: uid(), name, type: 'check', target: 1, start: todayKey(), tags: [], order: Math.max(-1, ...db.habits.map(h => h.order)) + 1 }));
  db.settings.starter = true; save();
}
sweepMarked();
render();
