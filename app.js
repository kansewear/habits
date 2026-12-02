'use strict';

/* ================== constants ================== */
const KEY = 'habit-tracker.v1';
// Без красного и розового: красный занят под «не сделано».
const COLORS = ['#7c6cff', '#3ddc97', '#ffb020', '#38bdf8', '#c084fc', '#2dd4bf', '#a3e635', '#fb923c'];
const EMOJI = ['💪', '🏃', '🚶', '🧘', '📖', '✍️', '🧠', '🎯', '💧', '🥗', '🍎', '🍬', '🚭', '📵', '🛌', '☀️', '🦷', '🧹', '💊', '❄️', '🎸', '🇬🇧', '💰', '🙏'];
const SUGGEST = [
  { name: 'Зарядка', emoji: '💪' }, { name: 'Чтение', emoji: '📖' }, { name: 'Без сладкого', emoji: '🍬' },
  { name: 'Лечь до 23:30', emoji: '🛌' }, { name: 'Медитация', emoji: '🧘' }, { name: 'Прогулка', emoji: '🚶' },
];
const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365, 500, 730, 1000];
const TITLES = ['Новичок', 'Ученик', 'Упорный', 'Боец', 'Мастер', 'Чемпион', 'Легенда', 'Миф'];
const XP_DONE = 10, XP_PERFECT = 25;
const TYPES = { check: 'Да / Нет', number: 'Число', time: 'Время' };
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WD = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const WD_ACC = ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'];

/* ================== dates ================== */
const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => keyOf(new Date());
const toDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return keyOf(d); };
const dow = k => (toDate(k).getDay() + 6) % 7; // 0 = понедельник
function dayTitle(k) {
  const t = todayKey();
  if (k === t) return 'Сегодня';
  if (k === addDays(t, -1)) return 'Вчера';
  const d = toDate(k);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}
function daySub(k) { const d = toDate(k); return `${WD[dow(k)]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`; }
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;

/* ================== storage ================== */
function fresh() { return { version: 1, habits: [], log: {}, settings: { sound: true, lastBackup: null, installHintClosed: false } }; }
function valid(d) { return d && Array.isArray(d.habits) && d.log && typeof d.log === 'object'; }
function normalize(d) {
  const f = fresh();
  d.version = 1;
  d.settings = Object.assign(f.settings, d.settings || {});
  d.habits.forEach((h, i) => {
    h.type = TYPES[h.type] ? h.type : 'check';
    h.color = h.color || COLORS[i % COLORS.length];
    h.emoji = h.emoji || '✅';
    h.start = h.start || todayKey();
    if (h.order == null) h.order = i;
  });
  return d;
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const d = JSON.parse(raw); if (valid(d)) return normalize(d); }
  } catch (e) { /* пустое или битое хранилище */ }
  return fresh();
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('⚠️ Не удалось сохранить данные'); }
}
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ================== model ================== */
const active = () => db.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order);
const archived = () => db.habits.filter(h => h.archived);
const byId = id => db.habits.find(h => h.id === id);
const entry = (day, h) => db.log[day] && db.log[day][h.id];
const statusOf = (day, h) => { const e = entry(day, h); return (e && e.s) || null; };
const valueOf = (day, h) => { const e = entry(day, h); return (e && e.v) || 0; };
function setEntry(day, h, patch) {
  const e = Object.assign({}, (db.log[day] && db.log[day][h.id]) || {}, patch);
  if (!e.s) delete e.s;
  if (!e.v) delete e.v;
  if (Object.keys(e).length) {
    db.log[day] = db.log[day] || {};
    db.log[day][h.id] = e;
    if (day < h.start) h.start = day;
  } else if (db.log[day]) {
    delete db.log[day][h.id];
    if (!Object.keys(db.log[day]).length) delete db.log[day];
  }
}

/* Серия: подряд дни «сделано». «Пропуск» не рвёт и не добавляет.
   «Не сделано» и пустой прошедший день рвут. Пустое «сегодня» ещё не считается. */
function streaks(h) {
  const t = todayKey();
  let cur = 0, d = statusOf(t, h) == null ? addDays(t, -1) : t;
  while (d >= h.start) {
    const s = statusOf(d, h);
    if (s === 'done') cur++;
    else if (s !== 'skip') break;
    d = addDays(d, -1);
  }
  let best = 0, run = 0;
  for (let x = h.start; x <= t; x = addDays(x, 1)) {
    const s = statusOf(x, h);
    if (s === 'done') { run++; if (run > best) best = run; }
    else if (s === 'skip' || (x === t && s == null)) { /* не влияет */ }
    else run = 0;
  }
  return { cur, best };
}
/* Выполнение: сделано / (дни без пропусков). Пустые прошедшие дни считаются невыполненными. */
function tally(h, from, to) {
  const t = todayKey();
  let done = 0, den = 0, skip = 0, fail = 0;
  for (let x = from < h.start ? h.start : from; x <= to && x <= t; x = addDays(x, 1)) {
    const s = statusOf(x, h);
    if (s === 'skip') { skip++; continue; }
    if (x === t && s == null) continue;
    den++;
    if (s === 'done') done++; else fail++;
  }
  return { done, den, skip, fail };
}
function rateAll(from, to) {
  let done = 0, den = 0;
  active().forEach(h => { const r = tally(h, from, to); done += r.done; den += r.den; });
  return den ? done / den : null;
}
function isPerfect(day) {
  const hs = db.habits.filter(h => !h.archived && h.start <= day);
  if (!hs.length) return false;
  let anyDone = false;
  for (const h of hs) {
    const s = statusOf(day, h);
    if (s === 'done') anyDone = true;
    else if (s !== 'skip') return false;
  }
  return anyDone;
}
function xpTotal() {
  let xp = 0;
  for (const day in db.log) {
    for (const id in db.log[day]) if (db.log[day][id].s === 'done') xp += XP_DONE;
    if (isPerfect(day)) xp += XP_PERFECT;
  }
  return xp;
}
function levelOf(xp) {
  let lvl = 1, need = 100;
  while (xp >= need) { xp -= need; lvl++; need = 100 + 50 * (lvl - 1); }
  return { lvl, into: xp, need, title: TITLES[Math.min(TITLES.length - 1, Math.floor((lvl - 1) / 3))] };
}
function perfectInRange(from, to) { let n = 0; for (let x = from; x <= to; x = addDays(x, 1)) if (isPerfect(x)) n++; return n; }
function perfectStreak() {
  const t = todayKey();
  let n = 0, d = isPerfect(t) ? t : addDays(t, -1);
  while (isPerfect(d)) { n++; d = addDays(d, -1); }
  return n;
}
function unitText(h) { return h.type === 'time' ? 'мин' : (h.unit || ''); }
function stepOf(h) { return h.type === 'time' ? 5 : (h.step || 1); }

/* ================== sound & fx ================== */
const sfx = {
  ctx: null,
  get() {
    if (!db.settings.sound) return null;
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; this.ctx = new C(); }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(freq, at, dur, vol, type = 'sine') {
    const c = this.get(); if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  },
  ding() { this.tone(1318.5, 0, 1.1, 0.22); this.tone(2637, 0, 0.45, 0.06); this.tone(1975.5, 0.06, 0.9, 0.1); },
  soft() { this.tone(640, 0, 0.16, 0.07, 'triangle'); },
  thud() { this.tone(196, 0, 0.28, 0.16, 'triangle'); this.tone(147, 0.07, 0.32, 0.12, 'triangle'); },
  tick() { this.tone(980, 0, 0.12, 0.08); },
  fanfare() { [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.tone(f, i * 0.09, 0.8, 0.13)); },
};
const buzz = ms => { if (navigator.vibrate) navigator.vibrate(ms); };

function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = text;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 3100);
}
function floatXP(anchor, text) {
  if (!anchor) return;
  const r = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'xp'; el.textContent = text;
  el.style.left = (r.left + r.width / 2) + 'px'; el.style.top = (r.top + r.height / 2) + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}
function confetti(amount = 140) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.getElementById('confetti'), ctx = cv.getContext('2d');
  const dpr = devicePixelRatio || 1;
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const cols = [...COLORS, '#ffc63d', '#ffffff'];
  const ps = Array.from({ length: amount }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 13 - 4,
    w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
    c: cols[(Math.random() * cols.length) | 0],
  }));
  const t0 = performance.now();
  (function frame(t) {
    const k = (t - t0) / 1900;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ps.forEach(p => {
      p.vy += 0.38; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    });
    if (k < 1) requestAnimationFrame(frame); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(t0);
}

/* ================== actions ================== */
const ui = { tab: 'today', day: null, showMarked: true, statsMonth: null };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const curDay = () => ui.day || todayKey();

/* Любое изменение отметки проходит через change(): считаем награды «до» и «после». */
function change(h, day, mutate, anchor) {
  const before = { lvl: levelOf(xpTotal()).lvl, best: streaks(h).best, perfect: isPerfect(day), s: statusOf(day, h) };
  mutate();
  save();
  const s = statusOf(day, h);
  if (s === before.s) return;
  if (s === 'done') {
    sfx.ding(); buzz(12); floatXP(anchor, `+${XP_DONE} XP`);
    const st = streaks(h);
    if (MILESTONES.includes(st.cur)) setTimeout(() => { toast(`🔥 ${days(st.cur)} подряд — ${h.name}!`); confetti(90); }, 250);
    else if (st.cur > before.best && before.best >= 3) setTimeout(() => toast(`🏆 Новый рекорд: ${days(st.cur)} — ${h.name}`), 250);
  } else if (s === 'skip') { sfx.soft(); buzz(6); }
  else if (s === 'fail') { sfx.thud(); buzz([10, 40, 10]); }
  if (isPerfect(day) && !before.perfect) setTimeout(() => { confetti(); sfx.fanfare(); toast(`✨ Идеальный день! +${XP_PERFECT} XP`); }, 380);
  const lv = levelOf(xpTotal());
  if (lv.lvl > before.lvl) setTimeout(() => { toast(`⭐ Уровень ${lv.lvl} · ${lv.title}`); confetti(80); }, 1100);
}
function setStatus(h, day, s, anchor) {
  change(h, day, () => setEntry(day, h, { s: statusOf(day, h) === s ? null : s }), anchor);
}
function setValue(h, day, v, anchor) {
  v = Math.max(0, Math.round(v * 100) / 100);
  const prev = statusOf(day, h);
  const s = v >= (h.target || 1) ? 'done' : (prev === 'skip' || prev === 'fail' ? prev : null);
  change(h, day, () => setEntry(day, h, { v, s }), anchor);
}
function leaveThen(card, fn) {
  if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) { fn(); return; }
  card.style.height = card.offsetHeight + 'px';
  card.offsetHeight; // reflow
  card.classList.add('leaving');
  card.style.height = '0px';
  setTimeout(fn, 330);
}

/* ================== render: today ================== */
const view = () => document.getElementById('view');
const RING_LEN = 2 * Math.PI * 34;

function levelBar() {
  const lv = levelOf(xpTotal());
  return `<div class="level">
    <div class="level-badge">${lv.lvl}</div>
    <div class="level-info">
      <div class="level-row"><span>${lv.title}</span><span>${lv.into} / ${lv.need} XP</span></div>
      <div class="bar"><i style="width:${(lv.into / lv.need * 100).toFixed(1)}%"></i></div>
    </div></div>`;
}
function chainDots(h, day) {
  let out = '';
  // новые дни первыми + row-reverse в CSS: на узком экране обрезаются самые старые точки
  for (let i = 1; i <= 7; i++) {
    const d = addDays(day, -i);
    const s = d >= h.start ? statusOf(d, h) : null;
    out += `<i class="${s || ''}"></i>`;
  }
  return `<span class="chain" aria-hidden="true">${out}</span>`;
}
function streakLabel(h) {
  const { cur } = streaks(h);
  return cur ? `<span class="streak">🔥 ${cur}</span>` : `<span class="streak zero">🔥 0</span>`;
}
function pendingCard(h, day) {
  const v = valueOf(day, h);
  const isNum = h.type !== 'check';
  const extra = isNum ? `<div class="numline"><div class="progress-mini"><i style="width:${Math.min(100, v / (h.target || 1) * 100)}%"></i></div><span>${v}/${h.target} ${esc(unitText(h))}</span></div>` : '';
  const numTxt = '';
  const main = isNum
    ? `<button class="act main" data-a="plus" data-id="${h.id}" aria-label="Добавить ${stepOf(h)}">+</button>`
    : `<button class="act main" data-a="done" data-id="${h.id}" aria-label="Сделано">✓</button>`;
  const side = isNum
    ? `<button class="act" data-a="more" data-id="${h.id}" aria-label="Ещё">•••</button>`
    : `<button class="act" data-a="skip" data-id="${h.id}" aria-label="Пропустить">⏭</button>
       <button class="act fail" data-a="fail" data-id="${h.id}" aria-label="Не сделано">✕</button>`;
  return `<div class="card" style="--c:${h.color}" data-card="${h.id}">
    <div class="emoji">${esc(h.emoji)}</div>
    <div class="info"><div class="name">${esc(h.name)}</div>
      <div class="meta">${streakLabel(h)}${chainDots(h, day)}<span>${numTxt}</span></div>${extra}</div>
    <div class="acts">${side}${main}</div></div>`;
}
const PILL = { done: '✓ Сделано', skip: '⏭ Пропуск', fail: '✕ Не сделано' };
function markedCard(h, day) {
  const s = statusOf(day, h);
  const v = h.type !== 'check' ? ` · ${valueOf(day, h)}/${h.target} ${esc(unitText(h))}` : '';
  return `<button class="card" style="--c:${h.color}" data-a="change" data-id="${h.id}">
    <div class="emoji">${esc(h.emoji)}</div>
    <div class="info" style="text-align:left"><div class="name">${esc(h.name)}</div>
      <div class="meta">${streakLabel(h)}<span>${v}</span></div></div>
    <span class="pill ${s}">${PILL[s]}</span></button>`;
}

function renderToday() {
  const day = curDay(), t = todayKey(), hs = active();
  const pending = hs.filter(h => !statusOf(day, h));
  const marked = hs.filter(h => statusOf(day, h));
  const n = { done: 0, skip: 0, fail: 0 };
  marked.forEach(h => n[statusOf(day, h)]++);
  let html = levelBar();

  html += `<div class="dayhead"><div><h1>${dayTitle(day)}</h1><div class="sub">${daySub(day)}</div></div>
    <div class="daynav">
      <button class="icon-btn" data-a="prevday" aria-label="Предыдущий день">‹</button>
      <button class="icon-btn" data-a="nextday" aria-label="Следующий день" ${day >= t ? 'disabled' : ''}>›</button>
    </div></div>`;

  if (day !== t) html += `<div class="banner past"><div class="txt"><b>Отмечаешь прошедший день</b>Можно поправить, если забыл.</div><button class="btn sm" data-a="today">К сегодня</button></div>`;

  if (isIOS() && !isStandalone() && !db.settings.installHintClosed) {
    html += `<div class="banner"><div class="txt"><b>Установи на экран «Домой»</b>Safari → «Поделиться» ⬆︎ → «На экран Домой». Отмечай уже в установленном приложении: у Safari отдельное хранилище.</div><button class="icon-btn" data-a="hidehint" aria-label="Скрыть">✕</button></div>`;
  }
  if (needsBackup()) {
    html += `<div class="banner warn"><div class="txt"><b>Сделай копию данных</b>Данные живут только на этом телефоне. Копия — одно касание.</div><button class="btn sm" data-a="export">Копия</button></div>`;
  }

  if (!hs.length) {
    html += `<div class="empty"><div class="big">🌱</div><h2>Начнём с пары привычек</h2>
      <p>Нажми на готовую или создай свою. Потом их можно поменять.</p>
      <div class="suggest">${SUGGEST.map((s, i) => `<button data-a="suggest" data-i="${i}">${s.emoji} ${s.name}</button>`).join('')}</div>
      <button class="btn primary" data-a="new">＋ Своя привычка</button></div>`;
    view().innerHTML = html; return;
  }

  const frac = marked.length / hs.length;
  const perfect = isPerfect(day);
  const headline = pending.length === 0
    ? (perfect ? 'Идеальный день!' : 'Всё отмечено')
    : `Осталось ${pending.length} из ${hs.length}`;
  html += `<div class="hero">
    <div class="ring"><svg viewBox="0 0 84 84"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3ddc97"/><stop offset="1" stop-color="#7c6cff"/></linearGradient></defs>
      <circle class="track" cx="42" cy="42" r="34"/><circle class="fill" cx="42" cy="42" r="34" stroke-dasharray="${RING_LEN}" stroke-dashoffset="${RING_LEN * (1 - frac)}"/></svg>
      <div class="num">${marked.length}/${hs.length}</div></div>
    <div><h2>${headline}</h2>
      <div class="chips">${n.done ? `<span class="chip done">✓ ${n.done}</span>` : ''}${n.skip ? `<span class="chip skip">⏭ ${n.skip}</span>` : ''}${n.fail ? `<span class="chip fail">✕ ${n.fail}</span>` : ''}${!marked.length ? '<span class="chip">Отметь первую — дзынь!</span>' : ''}</div>
    </div></div>`;

  if (pending.length) {
    html += `<div class="section-title">Осталось</div><div class="list">${pending.map(h => pendingCard(h, day)).join('')}</div>`;
  } else {
    html += `<div class="alldone" style="margin-top:14px"><div class="big">${perfect ? '🏆' : '🎉'}</div>
      <h2>${perfect ? 'Все привычки закрыты' : 'День отмечен'}</h2>
      <p>${perfect ? `+${XP_PERFECT} XP за идеальный день. ` : ''}${perfectStreak() > 1 ? `Идеальных дней подряд: ${perfectStreak()}.` : 'Завтра продолжим цепочку.'}</p></div>`;
  }
  if (marked.length) {
    html += `<div class="section-title">Отмечено · ${marked.length}<button data-a="togglemarked">${ui.showMarked ? 'Свернуть' : 'Показать'}</button></div>`;
    if (ui.showMarked) html += `<div class="list marked">${marked.map(h => markedCard(h, day)).join('')}</div>`;
  }
  view().innerHTML = html;
}

/* ================== render: stats ================== */
function trendHTML(now, prev) {
  if (now == null || prev == null) return '<div class="t flat">нет сравнения</div>';
  const d = Math.round((now - prev) * 100);
  if (d === 0) return '<div class="t flat">= как раньше</div>';
  return `<div class="t ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}% к прошлым 30</div>`;
}
const pct = r => r == null ? '—' : Math.round(r * 100) + '%';

function heatmap(h) {
  const t = todayKey();
  const start = addDays(t, -dow(t) - 7 * 11); // понедельник 12 недель назад
  let cells = '';
  for (let i = 0; i < 84; i++) {
    const d = addDays(start, i);
    const cls = d > t ? 'future' : (d >= h.start ? (statusOf(d, h) || '') : '');
    cells += `<i class="${cls}${d === t ? ' today' : ''}"></i>`;
  }
  return `<div class="heat" aria-label="Последние 12 недель">${cells}</div>`;
}

function renderStats() {
  const hs = active(), t = todayKey();
  let html = `<h1 class="screen-title">Статистика</h1>`;
  if (!hs.length) { html += `<div class="empty"><div class="big">📊</div><h2>Пока пусто</h2><p>Добавь привычки и отметь несколько дней — здесь появятся серии и проценты.</p></div>`; view().innerHTML = html; return; }

  const from30 = addDays(t, -29), prevFrom = addDays(t, -59), prevTo = addDays(t, -30);
  const r30 = rateAll(from30, t), rPrev = rateAll(prevFrom, prevTo);
  const perfect30 = perfectInRange(from30, t);
  let totalDone = 0;
  for (const d in db.log) for (const id in db.log[d]) if (db.log[d][id].s === 'done') totalDone++;

  html += `<div class="tiles">
    <div class="tile"><div class="v">${pct(r30)}</div><div class="l">выполнение за 30 дней</div>${trendHTML(r30, rPrev)}</div>
    <div class="tile"><div class="v">${perfect30}</div><div class="l">идеальных дней из 30</div><div class="t flat">подряд: ${perfectStreak()}</div></div>
    <div class="tile"><div class="v">${totalDone}</div><div class="l">всего отметок ✓</div><div class="t flat">${levelOf(xpTotal()).title}</div></div>
  </div>`;

  // слабый день недели за 12 недель
  const wd = Array.from({ length: 7 }, () => ({ done: 0, den: 0 }));
  for (let x = addDays(t, -83); x <= t; x = addDays(x, 1)) {
    hs.forEach(h => {
      if (x < h.start) return;
      const s = statusOf(x, h);
      if (s === 'skip' || (x === t && s == null)) return;
      wd[dow(x)].den++; if (s === 'done') wd[dow(x)].done++;
    });
  }
  const rates = wd.map(w => w.den >= 3 ? w.done / w.den : null);
  const known = rates.filter(r => r != null);
  let weak = -1;
  if (known.length >= 4) { const min = Math.min(...known); if (Math.max(...known) - min >= 0.1) weak = rates.indexOf(min); }
  html += `<div class="section-title">По дням недели · 12 недель</div><div class="panel">
    <div class="wdbars">${rates.map((r, i) => `<div class="wdbar ${r == null ? 'na' : ''} ${i === weak ? 'weak' : ''}">
      <span class="p">${r == null ? '' : Math.round(r * 100) + '%'}</span>
      <div class="col" style="height:${r == null ? 4 : Math.max(4, r * 80)}px"></div><span class="d">${WD[i]}</span></div>`).join('')}</div>
    <p>${weak >= 0 ? `Чаще всего срываешься в <b>${WD_ACC[weak]}</b>. Подстрахуй этот день заранее.` : known.length >= 4 ? 'Дни недели ровные — слабого места нет.' : 'Нужно ещё пару недель отметок, чтобы увидеть слабый день.'}</p></div>`;

  html += `<div class="section-title">Привычки · нажми для календаря</div><div class="list">`;
  hs.forEach(h => {
    const st = streaks(h), r = tally(h, from30, t);
    html += `<button class="hcard" style="--c:${h.color}" data-a="detail" data-id="${h.id}">
      <div class="hcard-top"><div class="emoji">${esc(h.emoji)}</div><div class="name">${esc(h.name)}</div><span>›</span></div>
      <div class="hstats"><div><b>🔥 ${st.cur}</b><span>серия сейчас</span></div><div><b>🏆 ${st.best}</b><span>лучшая серия</span></div><div><b>${pct(r.den ? r.done / r.den : null)}</b><span>за 30 дней</span></div></div>
      ${heatmap(h)}</button>`;
  });
  html += `</div><div class="legend"><span style="--b:var(--accent)">сделано</span><span style="--b:var(--skip)">пропуск</span><span style="--b:var(--fail)">не сделано</span><span style="--b:rgba(255,255,255,.1)">не отмечено</span></div>`;
  view().innerHTML = html;
}

/* ================== render: habits ================== */
function typeLine(h) {
  if (h.type === 'check') return TYPES.check;
  return `${TYPES[h.type]} · цель ${h.target} ${unitText(h)}`;
}
function renderHabits() {
  const hs = active(), ar = archived();
  let html = `<h1 class="screen-title">Привычки</h1>`;
  html += `<button class="btn primary block" data-a="new">＋ Новая привычка</button>`;
  if (hs.length) {
    html += `<div class="section-title">Активные · ${hs.length}</div><div class="list">`;
    hs.forEach((h, i) => {
      html += `<div class="row" style="--c:${h.color}"><div class="emoji" style="background:color-mix(in srgb, ${h.color} 22%, transparent)">${esc(h.emoji)}</div>
        <div class="info"><div class="name">${esc(h.name)}</div><div class="type">${typeLine(h)}</div></div>
        <button class="icon-btn" data-a="up" data-id="${h.id}" aria-label="Выше" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" data-a="down" data-id="${h.id}" aria-label="Ниже" ${i === hs.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-btn" data-a="edit" data-id="${h.id}" aria-label="Изменить">✎</button></div>`;
    });
    html += `</div>`;
  }
  if (ar.length) {
    html += `<div class="section-title">Архив · ${ar.length}</div><div class="list">`;
    ar.forEach(h => {
      html += `<div class="row"><div class="emoji" style="background:var(--surface-2)">${esc(h.emoji)}</div>
        <div class="info"><div class="name">${esc(h.name)}</div><div class="type">История сохранена</div></div>
        <button class="btn sm" data-a="restore" data-id="${h.id}">Вернуть</button>
        <button class="icon-btn" data-a="purge" data-id="${h.id}" aria-label="Удалить навсегда">🗑</button></div>`;
    });
    html += `</div>`;
  }
  const lb = db.settings.lastBackup;
  html += `<div class="section-title">Настройки и копия</div><div class="list settings">
    <div class="row"><div class="info"><div class="name">Звук «дзынь»</div><div class="type">На iPhone не слышно в беззвучном режиме</div></div>
      <button class="switch ${db.settings.sound ? 'on' : ''}" data-a="sound" role="switch" aria-checked="${db.settings.sound}" aria-label="Звук"></button></div>
    <div class="row"><div class="info"><div class="name">Сохранить копию</div><div class="type">${lb ? 'Последняя: ' + daySub(lb) : 'Ещё не делалась'}</div></div>
      <button class="btn sm" data-a="export">Экспорт</button></div>
    <div class="row"><div class="info"><div class="name">Восстановить из копии</div><div class="type">Заменит текущие данные</div></div>
      <button class="btn sm" data-a="import">Импорт</button></div>
  </div>
  <p class="note">Данные хранятся только на этом устройстве, без аккаунта и интернета. Раз в неделю сохраняй копию в «Файлы» — если телефон потеряется или приложение удалится, из неё всё восстановится.</p>`;
  view().innerHTML = html;
}

/* ================== sheets ================== */
const sheetWrap = () => document.getElementById('sheet');
let sheetState = null;
function openSheet(html, state) {
  const el = sheetWrap().querySelector('.sheet');
  const keep = !sheetWrap().hidden && sheetState && state && sheetState.kind === state.kind ? el.scrollTop : 0;
  sheetState = state || null;
  el.innerHTML = html;
  sheetWrap().hidden = false;
  el.scrollTop = keep;
}
function closeSheet() { sheetWrap().hidden = true; sheetState = null; render(); }

function editSheet(h) {
  const isNew = !h;
  const d = h ? { ...h } : { id: null, name: '', emoji: EMOJI[0], color: COLORS[db.habits.length % COLORS.length], type: 'check', target: 1, unit: '', step: 1 };
  if (d.type === 'time' && !h) d.target = 20;
  sheetState = { kind: 'edit', d };
  drawEdit(isNew);
}
function drawEdit(isNew) {
  const d = sheetState.d;
  const html = `<h3>${isNew ? 'Новая привычка' : 'Изменить привычку'}</h3>
    <div class="field"><label for="f-name">Название</label><input id="f-name" class="input" maxlength="40" value="${esc(d.name)}" placeholder="Например, зарядка" autocomplete="off"></div>
    <div class="field"><label>Иконка</label><div class="emoji-grid">${EMOJI.map(e => `<button data-a="pick-emoji" data-v="${e}" class="${e === d.emoji ? 'on' : ''}">${e}</button>`).join('')}</div>
      <input id="f-emoji" class="input" style="margin-top:8px" maxlength="8" placeholder="или свой эмодзи" value="${EMOJI.includes(d.emoji) ? '' : esc(d.emoji)}"></div>
    <div class="field"><label>Цвет</label><div class="colors">${COLORS.map(c => `<button data-a="pick-color" data-v="${c}" style="--b:${c}" class="${c === d.color ? 'on' : ''}" aria-label="Цвет"></button>`).join('')}</div></div>
    <div class="field"><label>Как отмечать</label><div class="seg">${Object.keys(TYPES).map(k => `<button data-a="pick-type" data-v="${k}" class="${k === d.type ? 'on' : ''}">${TYPES[k]}</button>`).join('')}</div></div>
    ${d.type === 'number' ? `<div class="field two"><div><label for="f-target">Цель в день</label><input id="f-target" class="input" type="number" inputmode="decimal" min="1" value="${d.target}"></div>
      <div><label for="f-unit">Единица</label><input id="f-unit" class="input" maxlength="12" placeholder="стаканов" value="${esc(d.unit || '')}"></div></div>` : ''}
    ${d.type === 'time' ? `<div class="field"><label for="f-target">Цель в день, минут</label><input id="f-target" class="input" type="number" inputmode="numeric" min="1" value="${d.target}"></div>` : ''}
    <div class="sheet-actions">
      <button class="btn primary block" data-a="save-habit">${isNew ? 'Добавить' : 'Сохранить'}</button>
      ${!isNew ? `<button class="btn block danger" data-a="archive" data-id="${d.id}">Убрать в архив</button>` : ''}
      <button class="btn block" data-a="close">Отмена</button></div>`;
  openSheet(html, sheetState);
  if (isNew) setTimeout(() => { const i = document.getElementById('f-name'); if (i && innerWidth > 700) i.focus(); }, 50);
}
function readEditFields() {
  const d = sheetState.d;
  const n = document.getElementById('f-name'); if (n) d.name = n.value.trim();
  const e = document.getElementById('f-emoji');
  if (e && e.value.trim()) d.emoji = firstGrapheme(e.value.trim());
  const t = document.getElementById('f-target'); if (t) d.target = Math.max(1, parseFloat(t.value) || 1);
  const u = document.getElementById('f-unit'); if (u) d.unit = u.value.trim();
}
function firstGrapheme(s) {
  if (window.Intl && Intl.Segmenter) { const it = new Intl.Segmenter('ru', { granularity: 'grapheme' }).segment(s)[Symbol.iterator]().next(); return it.value ? it.value.segment : s; }
  return Array.from(s)[0];
}
function saveHabit() {
  readEditFields();
  const d = sheetState.d;
  if (!d.name) { toast('Напиши название'); return; }
  if (d.type === 'check') d.target = 1;
  if (d.id) {
    const h = byId(d.id);
    Object.assign(h, { name: d.name, emoji: d.emoji, color: d.color, type: d.type, target: d.target, unit: d.unit });
    toast('Сохранено');
  } else {
    const h = { id: uid(), name: d.name, emoji: d.emoji, color: d.color, type: d.type, target: d.target, unit: d.unit, start: todayKey(), order: db.habits.length ? Math.max(...db.habits.map(x => x.order)) + 1 : 0 };
    db.habits.push(h);
    sfx.tick(); toast(`${h.emoji} Привычка добавлена`);
  }
  save(); closeSheet();
}

function changeSheet(h) {
  const day = curDay(), s = statusOf(day, h);
  let html = `<h3><span class="emoji" style="--c:${h.color};width:38px;height:38px;font-size:20px;background:color-mix(in srgb, ${h.color} 22%, transparent)">${esc(h.emoji)}</span>${esc(h.name)}</h3>`;
  if (h.type !== 'check') {
    const v = valueOf(day, h);
    html += `<div class="stepper"><button class="icon-btn" data-a="minus" data-id="${h.id}" aria-label="Меньше">−</button>
      <div class="val">${v}<small>из ${h.target} ${esc(unitText(h))}</small></div>
      <button class="icon-btn" data-a="plus" data-id="${h.id}" aria-label="Больше">+</button></div>`;
  }
  html += `<div class="choice">
    ${h.type === 'check' ? `<button data-a="set" data-s="done" data-id="${h.id}" class="${s === 'done' ? 'cur' : ''}"><span class="dot" style="background:${h.color}">✓</span>Сделано</button>` : ''}
    <button data-a="set" data-s="skip" data-id="${h.id}" class="${s === 'skip' ? 'cur' : ''}"><span class="dot" style="background:var(--skip);color:#fff">⏭</span>Пропустить — серия не сбивается</button>
    <button data-a="set" data-s="fail" data-id="${h.id}" class="${s === 'fail' ? 'cur' : ''}"><span class="dot" style="background:var(--fail);color:#fff">✕</span>Не сделано — серия сбивается</button>
    ${s || valueOf(day, h) ? `<button data-a="set" data-s="clear" data-id="${h.id}"><span class="dot" style="background:var(--surface-3);color:#fff">↺</span>Снять отметку</button>` : ''}
  </div><div class="sheet-actions" style="margin-top:12px"><button class="btn block" data-a="close">Готово</button></div>`;
  openSheet(html, { kind: 'change', id: h.id });
}

function detailSheet(h, month) {
  const t = todayKey();
  month = month || t.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const dim = new Date(y, m, 0).getDate();
  const st = streaks(h), all = tally(h, h.start, t), r30 = tally(h, addDays(t, -29), t);
  let cal = WD.map(w => `<div class="wd">${w}</div>`).join('');
  for (let i = 0; i < dow(first); i++) cal += '<div class="pad"></div>';
  for (let d = 1; d <= dim; d++) {
    const k = `${month}-${pad(d)}`;
    const s = statusOf(k, h);
    cal += `<button class="${s || ''}${k === t ? ' today' : ''}" data-a="calday" data-id="${h.id}" data-k="${k}" ${k > t ? 'disabled' : ''}>${d}</button>`;
  }
  const prevM = keyOf(new Date(y, m - 2, 1)).slice(0, 7), nextM = keyOf(new Date(y, m, 1)).slice(0, 7);
  const html = `<h3><span class="emoji" style="width:38px;height:38px;font-size:20px;background:color-mix(in srgb, ${h.color} 22%, transparent)">${esc(h.emoji)}</span>${esc(h.name)}</h3>
    <div class="hstats"><div><b>🔥 ${st.cur}</b><span>серия сейчас</span></div><div><b>🏆 ${st.best}</b><span>лучшая серия</span></div><div><b>${pct(r30.den ? r30.done / r30.den : null)}</b><span>за 30 дней</span></div>
      <div><b>${all.done}</b><span>всего сделано</span></div><div><b>${all.skip}</b><span>пропусков</span></div><div><b>${pct(all.den ? all.done / all.den : null)}</b><span>за всё время</span></div></div>
    <div class="cal-head"><button class="icon-btn" data-a="calmonth" data-id="${h.id}" data-m="${prevM}" aria-label="Прошлый месяц">‹</button>
      <b>${MONTHS[m - 1]} ${y}</b>
      <button class="icon-btn" data-a="calmonth" data-id="${h.id}" data-m="${nextM}" aria-label="Следующий месяц" ${nextM > t.slice(0, 7) ? 'disabled' : ''}>›</button></div>
    <div class="cal" style="--c:${h.color}">${cal}</div>
    <p class="note">Нажми на день, чтобы поменять отметку: сделано → пропуск → не сделано → пусто.</p>
    <div class="sheet-actions" style="margin-top:12px"><button class="btn block" data-a="close">Закрыть</button></div>`;
  openSheet(html, { kind: 'detail', id: h.id, month });
}

/* ================== backup ================== */
function needsBackup() {
  if (!db.habits.length) return false;
  const daysLogged = Object.keys(db.log).length;
  const lb = db.settings.lastBackup;
  if (!lb) return daysLogged >= 5;
  return lb <= addDays(todayKey(), -7);
}
async function exportData() {
  const name = `privychki-${todayKey()}.json`;
  const text = JSON.stringify({ app: 'habit-tracker', exportedAt: new Date().toISOString(), data: db }, null, 1);
  const blob = new Blob([text], { type: 'application/json' });
  const done = () => { db.settings.lastBackup = todayKey(); save(); toast('💾 Копия сохранена'); render(); };
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: 'Копия привычек' });
      done(); return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  done();
}
function importData(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const parsed = JSON.parse(fr.result);
      const d = parsed && parsed.data ? parsed.data : parsed;
      if (!valid(d)) throw new Error('bad');
      const n = d.habits.length, k = Object.keys(d.log).length;
      if (!confirm(`Восстановить копию: ${n} привыч., ${k} дн. с отметками? Текущие данные заменятся.`)) return;
      db = normalize(d); save(); toast('✅ Данные восстановлены'); render();
    } catch (e) { toast('⚠️ Это не похоже на копию привычек'); }
  };
  fr.readAsText(file);
}

/* ================== env ================== */
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* ================== events ================== */
function render() {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  if (ui.tab === 'today') renderToday();
  else if (ui.tab === 'stats') renderStats();
  else renderHabits();
}
const H = {
  tab(el) { ui.tab = el.dataset.tab; if (ui.tab === 'today') ui.day = null; render(); scrollTo(0, 0); },
  prevday() { ui.day = addDays(curDay(), -1); render(); },
  nextday() { const n = addDays(curDay(), 1); ui.day = n >= todayKey() ? null : n; render(); },
  today() { ui.day = null; render(); },
  togglemarked() { ui.showMarked = !ui.showMarked; render(); },
  hidehint() { db.settings.installHintClosed = true; save(); render(); },
  done(el) { act(el, 'done'); },
  skip(el) { act(el, 'skip'); },
  fail(el) { act(el, 'fail'); },
  plus(el) {
    const h = byId(el.dataset.id), day = curDay();
    const wasDone = statusOf(day, h) === 'done';
    setValue(h, day, valueOf(day, h) + stepOf(h), el);
    if (statusOf(day, h) !== 'done') sfx.tick();
    if (sheetState && sheetState.kind === 'change') { changeSheet(h); return; }
    if (!wasDone && statusOf(day, h) === 'done') { el.classList.add('pop'); leaveThen(el.closest('.card'), render); }
    else render();
  },
  minus(el) { const h = byId(el.dataset.id), day = curDay(); setValue(h, day, valueOf(day, h) - stepOf(h), el); changeSheet(h); },
  more(el) { changeSheet(byId(el.dataset.id)); },
  change(el) { changeSheet(byId(el.dataset.id)); },
  set(el) {
    const h = byId(el.dataset.id), day = curDay(), s = el.dataset.s;
    if (s === 'clear') change(h, day, () => setEntry(day, h, { s: null, v: 0 }));
    else change(h, day, () => setEntry(day, h, { s }), el);
    closeSheet();
  },
  detail(el) { detailSheet(byId(el.dataset.id)); },
  calmonth(el) { detailSheet(byId(el.dataset.id), el.dataset.m); },
  calday(el) {
    const h = byId(el.dataset.id), k = el.dataset.k;
    const order = [null, 'done', 'skip', 'fail'];
    const next = order[(order.indexOf(statusOf(k, h)) + 1) % order.length];
    change(h, k, () => setEntry(k, h, { s: next }), el);
    detailSheet(h, sheetState.month);
  },
  suggest(el) {
    const s = SUGGEST[+el.dataset.i];
    db.habits.push({ id: uid(), name: s.name, emoji: s.emoji, color: COLORS[db.habits.length % COLORS.length], type: 'check', target: 1, unit: '', start: todayKey(), order: db.habits.length });
    save(); sfx.tick(); toast(`${s.emoji} Добавлено. Можно добавить ещё`);
    render();
  },
  new() { editSheet(null); },
  edit(el) { editSheet(byId(el.dataset.id)); },
  'pick-emoji'(el) { readEditFields(); sheetState.d.emoji = el.dataset.v; const f = document.getElementById('f-emoji'); if (f) f.value = ''; drawEdit(!sheetState.d.id); },
  'pick-color'(el) { readEditFields(); sheetState.d.color = el.dataset.v; drawEdit(!sheetState.d.id); },
  'pick-type'(el) {
    readEditFields(); const d = sheetState.d; const prev = d.type; d.type = el.dataset.v;
    if (prev !== d.type) d.target = d.type === 'time' ? 20 : d.type === 'number' ? Math.max(2, d.target) : 1;
    drawEdit(!d.id);
  },
  'save-habit'() { saveHabit(); },
  archive(el) { const h = byId(el.dataset.id); h.archived = true; save(); toast(`${h.emoji} Убрано в архив`); closeSheet(); },
  restore(el) { const h = byId(el.dataset.id); h.archived = false; save(); render(); },
  purge(el) {
    const h = byId(el.dataset.id);
    if (!confirm(`Удалить «${h.name}» навсегда вместе с историей? Это не отменить.`)) return;
    db.habits = db.habits.filter(x => x.id !== h.id);
    for (const d in db.log) { delete db.log[d][h.id]; if (!Object.keys(db.log[d]).length) delete db.log[d]; }
    save(); render();
  },
  up(el) { move(el.dataset.id, -1); },
  down(el) { move(el.dataset.id, 1); },
  sound() { db.settings.sound = !db.settings.sound; save(); if (db.settings.sound) sfx.ding(); render(); },
  export() { exportData(); },
  import() { document.getElementById('import-file').click(); },
  close() { closeSheet(); },
};
function act(el, s) {
  const h = byId(el.dataset.id), day = curDay();
  const card = el.closest('.card');
  if (s === 'done') el.classList.add('pop');
  setStatus(h, day, s, el);
  leaveThen(card, render);
}
function move(id, dir) {
  const hs = active(), i = hs.findIndex(h => h.id === id), j = i + dir;
  if (j < 0 || j >= hs.length) return;
  hs.forEach((h, k) => (h.order = k));
  [hs[i].order, hs[j].order] = [hs[j].order, hs[i].order];
  save(); render();
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = H[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !sheetWrap().hidden) closeSheet();
  if (e.key === 'Enter' && sheetState && sheetState.kind === 'edit' && e.target.tagName === 'INPUT') saveHabit();
});
document.getElementById('import-file').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) importData(f);
  e.target.value = '';
});
// новый день, пока приложение было свёрнуто
let lastSeen = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayKey() !== lastSeen) { lastSeen = todayKey(); ui.day = null; render(); }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
render();
