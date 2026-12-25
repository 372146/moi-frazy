
'use strict';
const KEY = 'moi-frazy-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const APP_V = '1.1';
const blank = () => ({cards: [], days: [], newLog: {}, log: {}, settings: {newPerDay: 10, defaultMode: 'auto', theme: 'auto'}, lastBackup: null});
let db = load();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.cards)) { const b = blank(); return Object.assign(b, d, {settings: Object.assign(b.settings, d.settings || {})}); }
  } catch (e) {}
  return blank();
}
function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
const pad = n => String(n).padStart(2, '0');
const fmt = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => fmt(new Date());
function addDays(s, n) { const [y, m, d] = s.split('-').map(Number); return fmt(new Date(y, m - 1, d + n)); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function norm(s) {
  return s.toLowerCase().replace(/[\u2019\u2018`]/g, "'").replace(/[^a-z0-9'\s\u0400-\u04ff-]/g, ' ').replace(/\s+/g, ' ').trim();
}
function coreIndex(c) { return c.core ? c.en.toLowerCase().indexOf(c.core.toLowerCase()) : -1; }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function tags() { return [...new Set(db.cards.map(c => c.tag).filter(Boolean))].sort(); }

/* ---------- Навигация ---------- */
const TABS = ['review', 'library', 'progress', 'more'];
document.querySelectorAll('nav button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
function showTab(t) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  TABS.forEach(id => $('#' + id).hidden = id !== t);
  fillTagSelects();
  if (t === 'review') startSession();
  if (t === 'library') { closeForm(); renderList(); }
  if (t === 'progress') renderProgress();
  if (t === 'more') renderMore();
  window.scrollTo(0, 0);
}
function fillTagSelects() {
  const opts = '<option value="">Все метки</option>' + tags().map(t => '<option>' + esc(t) + '</option>').join('');
  for (const id of ['#tagSel', '#listTag']) { const el = $(id), v = el.value; el.innerHTML = opts; el.value = tags().includes(v) ? v : ''; }
  $('#tagList').innerHTML = tags().map(t => '<option value="' + esc(t) + '">').join('');
}

/* ---------- Повторение ---------- */
let S = {queue: [], cur: null, mode: null, ok: false, checked: false, retried: new Set(), placed: [], pool: []};
$('#tagSel').onchange = startSession;
$('#modeSel').onchange = () => { if (S.cur && !S.checked) { S.mode = pickMode(S.cur); renderCard(); } };

function streak() {
  let n = 0, d = today();
  if (!db.days.includes(d)) d = addDays(d, -1);
  while (db.days.includes(d)) { n++; d = addDays(d, -1); }
  return n;
}
function startSession() {
  const t = today(), tag = $('#tagSel').value, ok = c => !tag || c.tag === tag;
  const due = db.cards.filter(c => c.seen && c.due <= t && ok(c)).sort((a, b) => a.due < b.due ? -1 : 1);
  const left = Math.max(0, db.settings.newPerDay - (db.newLog[t] || 0));
  const nw = db.cards.filter(c => !c.seen && ok(c)).slice(0, left);
  S.queue = [...due, ...nw].map(c => c.id);
  S.retried = new Set();
  next();
}
function next() {
  S.cur = null;
  while (S.queue.length && !S.cur) { const id = S.queue.shift(); S.cur = db.cards.find(c => c.id === id) || null; }
  if (S.cur) { S.mode = pickMode(S.cur); S.checked = false; S.placed = []; S.pool = []; }
  renderCard();
}
function modesFor(c) {
  const m = ['recall'];
  if (coreIndex(c) >= 0) m.push('cloze');
  if (c.en.trim().split(/\s+/).length >= 3) m.push('build');
  return m;
}
function pickMode(c) {
  const av = modesFor(c), sel = $('#modeSel').value;
  if (sel !== 'auto' && av.includes(sel)) return sel;
  if (sel !== 'auto') return 'recall';
  return av[Math.floor(Math.random() * av.length)];
}
function renderStats() {
  const left = S.queue.length + (S.cur ? 1 : 0);
  $('#stats').textContent = 'Осталось: ' + left + ' · Серия: ' + streak() + ' дн. · Всего: ' + db.cards.length;
}
function renderCard() {
  renderStats();
  const el = $('#card'), c = S.cur;
  if (!c) {
    const t = today();
    const later = db.cards.filter(x => x.seen && x.due > t).map(x => x.due).sort()[0];
    el.innerHTML = db.cards.length === 0
      ? '<div class="empty">Фраз пока нет.<br>Откройте «Библиотеку» и нажмите «＋ Добавить фразу».</div>'
      : '<div class="empty">На сегодня всё. 🎉<br>' + (later ? 'Следующее повторение: ' + esc(later) : '') + '</div>';
    return;
  }
  let h = '<div class="card">' + (c.tag ? '<span class="tagpill">' + esc(c.tag) + '</span>' : '');
  if (S.mode === 'cloze') {
    const i = coreIndex(c), w = Math.max(3, c.core.length);
    h += '<div class="prompt">' + esc(c.en.slice(0, i)) + '<span class="blank" style="min-width:' + Math.min(w, 20) + 'ch">&nbsp;</span>' + esc(c.en.slice(i + c.core.length)) + '</div>';
    h += '<div class="hint">' + esc(c.ru) + '</div>';
    h += '<input id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Что пропущено?">';
  } else if (S.mode === 'recall') {
    h += '<div class="prompt">' + esc(c.ru) + '</div>';
    h += '<input id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Напишите по-английски">';
  } else {
    h += '<div class="prompt">' + esc(c.ru) + '</div><div class="slot chips" id="slot"></div><div class="chips" id="pool"></div>';
    if (!S.pool.length) S.pool = shuffle(c.en.trim().split(/\s+/).map((w, i) => ({w, i})));
  }
  h += '<div id="act" class="row" style="margin-top:12px"><button class="primary" id="btnCheck">Проверить</button><button class="ghost" id="btnShow">Не помню</button></div>';
  h += '<div id="res"></div></div>';
  el.innerHTML = h;
  if (S.mode === 'build') renderBuild();
  const a = $('#ans'); if (a) { a.focus(); a.onkeydown = e => { if (e.key === 'Enter') onEnter(); }; }
  $('#btnCheck').onclick = check;
  $('#btnShow').onclick = () => reveal(false);
}
function onEnter() {
  if (!S.checked) check();
  else if (S.ok) gradeCard(4); else gradeCard(0);
}
function renderBuild() {
  const slot = $('#slot'), pool = $('#pool'); if (!slot) return;
  slot.innerHTML = S.placed.map((p, k) => '<button data-k="' + k + '">' + esc(p.w) + '</button>').join('');
  pool.innerHTML = S.pool.filter(p => !S.placed.includes(p)).map(p => '<button data-i="' + p.i + '">' + esc(p.w) + '</button>').join('');
  if (S.checked) return;
  slot.querySelectorAll('button').forEach(b => b.onclick = () => { S.placed.splice(+b.dataset.k, 1); renderBuild(); });
  pool.querySelectorAll('button').forEach(b => b.onclick = () => { S.placed.push(S.pool.find(p => p.i === +b.dataset.i)); renderBuild(); });
}
function check() {
  const c = S.cur; let ok;
  if (S.mode === 'build') {
    const got = S.placed.map(p => norm(p.w)).join(' '), want = c.en.trim().split(/\s+/).map(norm).join(' ');
    if (!S.placed.length) return;
    ok = got === want;
  } else {
    const v = $('#ans').value; if (!v.trim()) return;
    ok = norm(v) === norm(S.mode === 'cloze' ? c.core : c.en);
  }
  reveal(ok);
}
function highlight(c) {
  const i = coreIndex(c);
  return i < 0 ? esc(c.en) : esc(c.en.slice(0, i)) + '<mark>' + esc(c.en.slice(i, i + c.core.length)) + '</mark>' + esc(c.en.slice(i + c.core.length));
}
function reveal(ok) {
  S.checked = true; S.ok = ok;
  const c = S.cur, a = $('#ans'); if (a) a.disabled = true;
  if (S.mode === 'build') renderBuild();
  $('#act').innerHTML = '';
  let h = '<div class="res ' + (ok ? 'ok' : 'no') + '"><strong>' + (ok ? 'Верно ✓' : 'Правильный ответ:') + '</strong><div class="prompt" style="font-size:19px">' + highlight(c) + '</div>';
  if (c.note) h += '<div class="small">' + esc(c.note) + '</div>';
  h += '</div><div class="grades" id="grades"></div>';
  $('#res').innerHTML = h;
  renderGrades();
}
function renderGrades() {
  const g = $('#grades');
  if (S.ok) {
    g.innerHTML = '<button data-q="3">Трудно</button><button data-q="4" class="good">Хорошо</button><button data-q="5">Легко</button>';
  } else {
    g.innerHTML = '<button data-q="0" class="bad">Дальше</button>' + (S.mode !== 'build' && $('#ans') && $('#ans').value.trim() ? '<button id="btnForce">Засчитать (опечатка)</button>' : '');
    const f = $('#btnForce'); if (f) f.onclick = () => { S.ok = true; $('#res .res').className = 'res ok'; renderGrades(); };
  }
  g.querySelectorAll('[data-q]').forEach(b => b.onclick = () => gradeCard(+b.dataset.q));
}
function gradeCard(q) {
  const c = S.cur, t = today();
  if (!c) return;
  if (!c.seen) { c.seen = true; db.newLog[t] = (db.newLog[t] || 0) + 1; }
  if (q === 0) {
    c.reps = 0; c.lapses = (c.lapses || 0) + 1; c.ease = Math.max(1.3, c.ease - 0.2); c.interval = 1; c.due = addDays(t, 1);
    if (!S.retried.has(c.id)) { S.retried.add(c.id); S.queue.push(c.id); }
  } else {
    c.ease = Math.max(1.3, c.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    c.reps++;
    let i = c.reps === 1 ? (q === 5 ? 3 : 1) : c.reps === 2 ? 6 : Math.round(c.interval * c.ease);
    if (q === 3 && c.reps > 2) i = Math.max(c.interval + 1, Math.round(c.interval * 1.2));
    if (q === 5 && c.reps > 2) i = Math.round(i * 1.3);
    c.interval = i; c.due = addDays(t, i);
  }
  if (!db.days.includes(t)) db.days.push(t);
  db.log[t] = (db.log[t] || 0) + 1;
  save(); next();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !$('#review').hidden && S.cur && S.mode === 'build' && document.activeElement === document.body) onEnter();
});

/* ---------- Добавление и правка ---------- */
let editId = null;
function resetForm() {
  editId = null; ['#fEn', '#fCore', '#fRu', '#fNote', '#fTag'].forEach(s => $(s).value = '');
  $('#formTitle').textContent = 'Новая фраза'; $('#btnDone').textContent = 'Готово'; setMsg('');
}
function openForm(id) {
  $('#libView').hidden = true; $('#add').hidden = false; resetForm();
  const c = id && db.cards.find(x => x.id === id);
  if (c) {
    editId = id; $('#fEn').value = c.en; $('#fCore').value = c.core || ''; $('#fRu').value = c.ru; $('#fNote').value = c.note || ''; $('#fTag').value = c.tag || '';
    $('#formTitle').textContent = 'Правка фразы'; $('#btnDone').textContent = 'Отмена';
  }
  window.scrollTo(0, 0); $('#fEn').focus();
}
function closeForm() { $('#add').hidden = true; $('#libView').hidden = false; editId = null; }
function setMsg(t, ok) { const m = $('#formMsg'); m.textContent = t; m.className = 'msg' + (ok ? ' ok' : ''); }
$('#btnNew').onclick = () => openForm();
$('#btnDone').onclick = () => { closeForm(); renderList(); };
$('#btnSel').onclick = () => {
  const t = $('#fEn'), s = t.value.slice(t.selectionStart, t.selectionEnd).trim();
  if (!s) { setMsg('Сначала выделите часть текста в поле выше.'); return; }
  $('#fCore').value = s; setMsg('');
};
$('#btnSave').onclick = () => {
  const en = $('#fEn').value.trim().replace(/\s+/g, ' '), ru = $('#fRu').value.trim(), core = $('#fCore').value.trim();
  if (!en || !ru) { setMsg('Заполните английский текст и перевод.'); return; }
  if (core && !en.toLowerCase().includes(core.toLowerCase())) { setMsg('Скрываемая часть должна встречаться в английском тексте.'); return; }
  const f = {en, ru, core, note: $('#fNote').value.trim(), tag: $('#fTag').value.trim()};
  if (editId) { Object.assign(db.cards.find(c => c.id === editId), f); }
  else {
    if (db.cards.some(c => norm(c.en) === norm(en))) { setMsg('Такая фраза уже есть.'); return; }
    db.cards.push(Object.assign({id: uid(), created: today(), seen: false, due: null, reps: 0, interval: 0, ease: 2.5, lapses: 0}, f));
  }
  save(); fillTagSelects();
  if (editId) { closeForm(); renderList(); return; }
  resetForm(); setMsg('Сохранено. Можно добавить следующую.', true); $('#fEn').focus();
};

/* Необязательная подсказка перевода (встроенный переводчик Chrome) */
if ('Translator' in self) $('#btnTr').hidden = false;
$('#btnTr').onclick = async () => {
  const en = $('#fEn').value.trim(); if (!en) { setMsg('Сначала введите английский текст.'); return; }
  try {
    const opt = {sourceLanguage: 'en', targetLanguage: 'ru'};
    if ((await Translator.availability(opt)) === 'unavailable') { setMsg('На этом устройстве автоперевод недоступен. Введите перевод вручную.'); return; }
    setMsg('Перевожу… (при первом запуске загружается языковой пакет)', true);
    const tr = await Translator.create(opt);
    $('#fRu').value = await tr.translate(en);
    setMsg('Проверьте перевод: машинный вариант может быть неточным.', true);
  } catch (e) { setMsg('Не удалось получить подсказку. Введите перевод вручную.'); }
};

/* ---------- Список ---------- */
$('#q').oninput = renderList; $('#listTag').onchange = renderList;
function renderList() {
  const q = $('#q').value.trim().toLowerCase(), tag = $('#listTag').value, t = today();
  const items = db.cards.filter(c => (!tag || c.tag === tag) && (!q || (c.en + ' ' + c.ru + ' ' + (c.note || '')).toLowerCase().includes(q))).slice().reverse();
  $('#items').innerHTML = items.length ? items.map(c => {
    const st = !c.seen ? 'новая' : c.due <= t ? 'пора повторять' : 'повтор: ' + c.due;
    return '<div class="item"><div class="en">' + highlight(c) + '</div><div>' + esc(c.ru) + '</div><div class="meta">' + (c.tag ? esc(c.tag) + ' · ' : '') + st + '</div>' +
      '<div class="act"><button data-e="' + c.id + '">Править</button><button data-d="' + c.id + '">Удалить</button></div></div>';
  }).join('') : '<div class="empty">' + (db.cards.length ? 'Ничего не найдено.' : 'Здесь появятся ваши фразы.<br>Нажмите «＋ Добавить фразу».') + '</div>';
  $('#items').querySelectorAll('[data-e]').forEach(b => b.onclick = () => openForm(b.dataset.e));
  $('#items').querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    if (confirm('Удалить эту фразу?')) { db.cards = db.cards.filter(c => c.id !== b.dataset.d); save(); fillTagSelects(); renderList(); }
  });
}

/* ---------- Прогресс ---------- */
function renderProgress() {
  const t = today(), cards = db.cards;
  const nw = cards.filter(c => !c.seen).length;
  const mature = cards.filter(c => c.seen && c.interval >= 21).length;
  const learn = cards.filter(c => c.seen && c.interval < 21).length;
  const days = [...db.days].sort(); let best = 0, run = 0, prev = null;
  for (const x of days) { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  let week = 0; for (let i = 0; i < 7; i++) week += db.log[addDays(t, -i)] || 0;
  let cal = ''; for (let i = 27; i >= 0; i--) { const x = addDays(t, -i); cal += '<div class="day' + (db.days.includes(x) ? ' on' : '') + (i === 0 ? ' today' : '') + '">' + Number(x.slice(8)) + '</div>'; }
  const wd = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], fc = [];
  for (let i = 0; i < 7; i++) { const x = addDays(t, i); fc.push(cards.filter(c => c.seen && (i === 0 ? c.due <= x : c.due === x)).length); }
  const mx = Math.max(1, ...fc);
  const bars = fc.map((n, i) => { const [y, m, dd] = addDays(t, i).split('-').map(Number); return '<div><span>' + n + '</span><div class="b" style="height:' + Math.round(n / mx * 80) + 'px"></div>' + (i === 0 ? 'сег' : wd[new Date(y, m - 1, dd).getDay()]) + '</div>'; }).join('');
  const hard = cards.filter(c => c.lapses > 0).sort((a, b) => b.lapses - a.lapses).slice(0, 5)
    .map(c => '<div class="hard"><span>' + highlight(c) + '</span><span class="small">ошибок: ' + c.lapses + '</span></div>').join('') || '<p class="small">Пока нет. Ошибки появятся здесь.</p>';
  const tile = (n, l) => '<div class="tile"><b>' + n + '</b><span>' + l + '</span></div>';
  $('#progBody').innerHTML =
    '<h2>Прогресс</h2><div class="tiles">' + tile(streak(), 'дней подряд') + tile(best, 'лучшая серия') + tile(db.days.length, 'дней занятий') +
    tile(db.log[t] || 0, 'ответов сегодня') + tile(week, 'за 7 дней') + tile(cards.length, 'всего фраз') + '</div>' +
    '<h3>Фразы по стадиям</h3><div class="tiles">' + tile(nw, 'новые') + tile(learn, 'в изучении') + tile(mature, 'выучены') + '</div>' +
    '<h3>Последние 4 недели</h3><div class="cal">' + cal + '</div>' +
    '<h3>Повторения на ближайшие дни</h3><div class="fc">' + bars + '</div>' +
    '<h3>Чаще всего ошибки</h3>' + hard +
    '<p class="small">«Выучена» значит, что интервал до следующего повтора не меньше 21 дня.</p>';
}

/* ---------- Ещё ---------- */
function applyTheme() { const t = db.settings.theme; if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
function renderMore() {
  $('#newPerDay').value = db.settings.newPerDay; $('#defMode').value = db.settings.defaultMode; $('#themeSel').value = db.settings.theme;
  $('#backupInfo').textContent = db.lastBackup ? 'Последняя копия: ' + db.lastBackup : 'Копия данных ещё не сохранялась.';
  $('#ver').textContent = 'Мои фразы, версия ' + APP_V;
}
$('#newPerDay').onchange = e => { db.settings.newPerDay = Math.max(0, Math.min(100, parseInt(e.target.value) || 0)); save(); };
$('#defMode').onchange = e => { db.settings.defaultMode = e.target.value; save(); $('#modeSel').value = e.target.value; };
$('#themeSel').onchange = e => { db.settings.theme = e.target.value; save(); applyTheme(); };
$('#btnCopyMsg').onclick = async () => {
  const txt = 'Привет, Кельвин! Пишу из приложения «Мои фразы», версия ' + APP_V + '.\nФраз: ' + db.cards.length + ', серия: ' + streak() + ' дн.\nУстройство: ' + navigator.userAgent.slice(0, 90) + '\n\nМой комментарий:\n' + ($('#fbText').value.trim() || '(напишу в чате)');
  const out = $('#fbOut'); out.value = txt; out.hidden = false;
  try { await navigator.clipboard.writeText(txt); $('#fbMsg').textContent = 'Сообщение скопировано. Вставьте его в чат с Кельвином.'; }
  catch (e) { out.select(); $('#fbMsg').textContent = 'Выделите текст ниже, скопируйте его и вставьте в чат с Кельвином.'; }
};

/* ---------- Копия данных ---------- */
$('#btnExport').onclick = () => {
  db.lastBackup = today(); save();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], {type: 'application/json'}));
  a.download = 'moi-frazy-' + today() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); renderMore();
};
$('#btnImport').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || !Array.isArray(d.cards)) throw 0;
      if (!confirm('Заменить текущие данные копией (' + d.cards.length + ' фраз)?')) return;
      const b = blank(); db = Object.assign(b, d, {settings: Object.assign(b.settings, d.settings || {})});
      save(); fillTagSelects(); renderMore(); applyTheme();
    } catch (x) { alert('Файл не похож на копию данных этого приложения.'); }
  };
  r.readAsText(f); e.target.value = '';
};

/* ---------- Запуск ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
applyTheme(); $('#modeSel').value = db.settings.defaultMode; fillTagSelects(); startSession();
