'use strict';

// Ориентир для смешанной серии — вес, который выдержан во всех рабочих подходах.
function progression(history, goal) {
  const work = history.map(sets => sets.filter(s => !s.warmup)).filter(sets => sets.length);
  const base = sets => Math.min(...sets.map(s => s.kg));
  const weight = work.length ? base(work[0]) : goal.kg;
  const passed = sets => sets && base(sets) === weight && sets.length >= goal.count &&
    sets.every(s => s.reps > goal.reps);
  const streak = passed(work[0]) ? (passed(work[1]) ? 2 : 1) : 0;
  const next = Math.round((weight + goal.step) * 100) / 100;
  return {weight, streak, next: streak === 2 && goal.step <= weight * .1 && next <= 500 ? next : null};
}

const REST_OPTIONS = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
const liveSession = () => L.sessions.find(x => x.live);
const clockText = seconds => (seconds >= 3600 ? Math.floor(seconds/3600) + ':' : '') +
  pad(Math.floor(seconds/60)%60) + ':' + pad(seconds%60);
const duration = x => clockText(Math.max(0, Math.floor(((x.ended || Date.now()) - x.started)/1000)));

function validGoal(g) {
  const between = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  const precise = v => Math.round(v * 100) / 100 === v;
  return g && between(g.kg, .01, 500) && between(g.step, .01, 50) && precise(g.kg) && precise(g.step) &&
    Number.isInteger(g.reps) && between(g.reps, 1, 99) && Number.isInteger(g.count) && between(g.count, 1, 20);
}
function preferences(data) {
  const goals = {};
  for (const [id, g] of Object.entries(data.goals || {})) {
    if (/^\d+$/.test(id) && BY_ID[id] && !isBW(BY_ID[id]) && validGoal(g))
      goals[id] = {kg:g.kg, reps:g.reps, step:g.step, count:g.count};
  }
  return {goals, rest: REST_OPTIONS.includes(data.rest) ? data.rest : 90};
}

function progressFor(id, before) {
  const goal = L.goals[id];
  if (!goal) return null;
  const history = historyOf(id, Infinity).filter(h => !h.s.live && (!before || byTime(h.s, before) < 0));
  return progression(history.map(h => h.sets), goal);
}

function goalLine(id, before) {
  if (isBW(BY_ID[id])) return '';
  const goal = L.goals[id];
  const edit = btn(goal ? 'Изменить' : 'Задать стартовый вес', {
    v:'ghost', size:'sm', ic:'pencil', attrs:`data-act="goal" data-id="${id}"`});
  if (!goal) return `<div class="km-goal">${edit}</div>`;
  const {weight, streak, next} = progressFor(id, before);
  const target = `${kg(weight)} кг · ${goal.count} × ${goal.reps}`;
  const text = next ? `Дважды с запасом. Если техника стабильна, можно попробовать ${kg(next)} кг.`
    : streak === 2 ? 'Дважды с запасом. Выбери меньший шаг прибавки.'
    : `Для прибавки — по ${goal.reps + 1} повт. · ${streak} из 2 тренировок`;
  return `<div class="km-goal"><div><b>${target}</b>${edit}</div>
    <div class="km-muted">${text}</div></div>`;
}

function showDialog(title, body) {
  $('#modal').innerHTML = `<div class="km-scrim"><div class="km-picker km-dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle">
    <div class="km-picker__titlebar"><h2 class="km-picker__title" id="dialogTitle">${esc(title)}</h2>
    ${btn('', {v:'ghost', ic:'close', attrs:'aria-label="Закрыть" data-act="close"'})}</div>
    ${body}</div></div>`;
  document.body.style.overflow = 'hidden';
  $('#modal button').focus({preventScroll:true});
}

function editGoal(id) {
  const ex = BY_ID[id], last = prevOf(id, liveSession());
  const defaults = last?.sets.filter(s => !s.warmup).reduce((a,b) => a && a.kg >= b.kg ? a : b, null);
  const g = L.goals[id] || {kg:defaults?.kg || '', reps:defaults?.reps || 10, count:3, step:ex.e === 'dumbbell' ? 1 : stepOf(ex)};
  const field = (name,label) => `<label class="km-field"><span>${label}</span>
    <input required inputmode="${['kg','step'].includes(name) ? 'decimal' : 'numeric'}" name="${name}" value="${g[name] ? kg(g[name]) : ''}" autocomplete="off"></label>`;
  showDialog('Стартовые показатели', `<b>${esc(customTitles()[id] || cap(ex.n))}</b>
    <form class="km-goalform">
      ${field('kg','Стартовый вес, кг')}${field('step','Шаг прибавки, кг')}
      ${field('count','Рабочих подходов')}${field('reps','Повторов в подходе')}
      <p class="km-muted">После двух тренировок подряд с лишним повтором в каждом рабочем подходе появится подсказка. Разминку пропускаем. При разных весах прибавку считаем от самого лёгкого рабочего подхода. Шаг выше 10% не предлагаем.</p>
      <p role="alert" hidden></p>
      <button class="km-btn km-btn--primary km-btn--lg">Сохранить</button>
    </form>
    ${L.goals[id] ? btn('Убрать цель', {v:'danger', attrs:`data-act="ungoal" data-id="${id}"`}) : ''}`);
  $('.km-goalform').onsubmit = e => {
    e.preventDefault();
    const goal = Object.fromEntries([...new FormData(e.target)].map(([k,v]) => [k, Number(v.replace(',', '.'))]));
    if (!validGoal(goal)) {
      const error = e.target.querySelector('[role=alert]');
      error.hidden = false;
      error.textContent = 'Вес от 0,01 до 500 кг, шаг от 0,01 до 50 кг (до двух знаков после запятой), от 1 до 20 подходов и от 1 до 99 повторов.';
      return;
    }
    L.goals[id] = goal;
    closeModal();
    render();
  };
}

function showProgress() {
  const ids = new Set([...Object.keys(L.goals), ...P.days.flatMap(d => d.items.map(it => it.id)),
    ...L.sessions.flatMap(x => x.items.map(it => it.id))]);
  const titles = customTitles();
  const cards = [...ids].map(id => {
    const hist = historyOf(id,Infinity).filter(h => !h.s.live).slice(0,6);
    const goal = L.goals[id];
    const records = hist.map(h => `<li><span class="km-history__date">${fShort(h.s.date)}</span>
      <span class="km-prev">${setsText(h.sets, isBW(BY_ID[id]))}</span></li>`).join('');
    return `<article class="km-panel km-sescard">
      <b>${esc(titles[id] || cap(BY_ID[id].n))}</b>
      ${goal ? `<div class="km-prev">На старте · ${kg(goal.kg)} кг × ${goal.reps}</div>` : ''}
      ${records ? `<ul class="km-history">${records}</ul>` : '<div class="km-muted">Ещё нет записей</div>'}
      ${goalLine(id)}</article>`;
  });
  return cards.join('') || '<p>Добавь упражнения в программу или начни тренировку.</p>';
}

function restSelect() {
  return `<label class="km-rest-select">Отдых между подходами
    <select class="km-select" id="rest">${REST_OPTIONS.map(n =>
      `<option value="${n}" ${n === L.rest ? 'selected' : ''}>${n ? clockText(n) : 'Выкл.'}</option>`).join('')}</select></label>
    ${window.MuscleMap?.restStatus ? '<div id="restAlerts">' + restControl() + '</div>' : ''}`;
}

function restControl() {
  if (!L.rest) return '';
  const labels = {
    blocked:'Включить уведомления об отдыхе',
    disabled:'Включить сигнал таймера',
    inexact:'Разрешить точный таймер',
    quiet:'Проверить звук и вибрацию',
    ready:'Настроить звук и вибрацию'
  };
  const status = window.MuscleMap.restStatus();
  return btn(labels[status], {ic:'timer', size:'sm', block:true, v:status === 'ready' ? 'ghost' : 'secondary',
    attrs:'data-act="alerts"'}) +
    (status === 'inexact' ? '<p class="km-muted">При блокировке экрана сигнал может запоздать.</p>' : '');
}

window.updateRestStatus = () => {
  if ($('#restAlerts')) $('#restAlerts').innerHTML = restControl();
};

window.resumeWorkout = () => {
  const active = liveSession();
  if (!active) return;
  closeModal();
  openSes(active.id);
  window.scrollTo(0,0);
};
function chooseWorkout() {
  const options = P.days.map((d,i) => !d.items.length ? '' :
    `<button class="km-choice" data-act="begin" data-d="${i}"><strong>${esc(d.name)}</strong>
     <span>${nEx(d.items.length)} · ${esc([...new Set(d.items.map(it => RU[mainMuscle(BY_ID[it.id])]))].filter(Boolean).slice(0,3).join(', '))}</span>
     ${icon('chevron-right')}</button>`).join('');
  showDialog('Выбери комплекс', restSelect() + options +
    btn('Без программы', {ic:'plus',attrs:'data-act="begin" data-d="free"'}));
}

let reviewedSession;
function stale(x) {
  return x.live && Date.now() - x.started > 4 * 3600000 && isoOf(new Date(x.started)) !== today();
}
function reviewOldSession() {
  const x = liveSession();
  if (!x || !stale(x) || reviewedSession === x.id || $('#modal').firstChild) return;
  openSes(x.id);
  editDuration(x);
}
function editDuration(x) {
  const end = x.live ? x.lastSet : x.ended;
  const minutes = end && x.started && end >= x.started ? Math.max(1,Math.round((end - x.started)/60000)) : '';
  const count = sesStats(x).n;
  showDialog(x.live ? 'Завершить прошлую тренировку?' : 'Длительность', `
    <b>${esc(x.name)} · ${fShort(x.date)}</b>
    <p class="km-muted">${x.live ? (count ? (end ? 'Подставили время до последнего подхода. Можно исправить.' : 'Укажи, сколько длилась тренировка.') : 'В этой тренировке пока нет подходов.') : 'Укажи время вместе с перерывами.'}</p>
    <form id="durationForm" class="km-stack">
      ${count ? `<label class="km-field"><span>Минуты</span>
      <input type="number" inputmode="numeric" min="1" max="10080" required value="${minutes}"></label>` : ''}
      <button class="km-btn km-btn--primary km-btn--lg">${!count ? 'Удалить пустую запись' : x.live ? 'Завершить и сохранить' : 'Сохранить'}</button>
    </form>${x.live ? btn('Продолжить тренировку',{attrs:'data-act="close"'}) : ''}`);
  reviewedSession = x.id;
  $('#durationForm').onsubmit = e => {
    e.preventDefault();
    const ms = Number($('#durationForm input')?.value || 0) * 60000;
    closeModal();
    if (!x.started) x.started = dateOf(x.date).getTime();
    if (x.live) finishWorkout(x.started + ms);
    else { x.ended = x.started + ms; render(); }
  };
}

function finishWorkout(end) {
  const x = curSes(), st = sesStats(x);
  if (!x.live) return;
  if (!end && stale(x) && st.n) return editDuration(x);
  if (!end && !confirm(st.n ? 'Завершить тренировку и сохранить в дневнике?' : 'Отменить тренировку без подходов?')) return;
  x.live = false;
  x.ended = end || Date.now();
  delete x.until;
  leaveSes();
  hiM = null;
  render();
  window.scrollTo(0,0);
  if (!st.n) return;
  const suggestions = x.items.map(it => {
    const next = progressFor(it.id)?.next;
    return next ? `<p class="km-muted">${esc(titleOf(it,BY_ID[it.id]))} · можно попробовать <b>${kg(next)} кг</b> при уверенной технике.</p>` : '';
  }).join('');
  showDialog('Тренировка записана', `<b>${esc(x.name)}</b>
    <div class="km-row km-summary-stats">${stat(duration(x),'время')}${stat(st.n,plural(st.n,['подход','подхода','подходов']))}${st.ton ? stat(fton(st.ton),'кг поднято') : ''}</div>
    ${suggestions}
    ${backupReminder()}
    ${x.day == null ? btn('Сохранить как комплекс',{ic:'plus',attrs:`data-act="template" data-id="${x.id}"`}) : ''}
    ${btn('К дневнику',{v:'primary',attrs:'data-act="close"'})}`);
}

function saveTemplate(id) {
  const x = sesById(id);
  if (!x || x.day != null) return;
  showDialog('Новый комплекс', `<form id="templateForm" class="km-stack">
    <label class="km-field"><span>Название комплекса</span>
      <input name="name" required maxlength="60" value="Тренировка ${P.days.length + 1}"></label>
    <button class="km-btn km-btn--primary km-btn--lg">Добавить в программу</button>
  </form>`);
  $('#templateForm').onsubmit = e => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim() || 'Тренировка ' + (P.days.length + 1);
    x.day = P.days.length;
    x.name = name;
    P.days.push({name, items:x.items.map(({id,title,note}) => ({id,title,note}))});
    closeModal();
    render();
  };
}

let ticker;
let nativeDeadline;
function renderWorkoutBar() {
  clearInterval(ticker);
  const x = liveSession(), host = $('#workoutBar');
  const deadline = x?.until || 0;
  if (window.MuscleMap?.setRest && nativeDeadline !== deadline) {
    // Never re-arm a timer that expired while the WebView was suspended.
    if (!deadline || deadline > Date.now()) window.MuscleMap.setRest(deadline);
    nativeDeadline = deadline;
  }
  host.hidden = !x;
  if (!x) { host.innerHTML = ''; return; }
  const editing = x.id === cur;
  host.innerHTML = `<div class="km-live">
    <span class="km-live-time">${icon('timer')}<b id="elapsed"></b></span>
    ${editing ? btn('Завершить',{v:'primary',ic:'check',attrs:'data-act="finish"'}) :
      btn('Продолжить',{v:'primary',ic:'play',attrs:`data-act="ses" data-id="${x.id}"`})}</div>
    ${x.until ? `<div class="km-live km-rest"><strong id="remaining" role="timer"></strong>
      ${btn('+15 с',{size:'sm',attrs:'data-act="extend"'})}
      ${btn('Пропустить',{size:'sm',v:'ghost',attrs:'data-act="skip"'})}</div>` : ''}`;
  function tick() {
    $('#elapsed').textContent = duration(x);
    if (!x.until) return;
    const left = Math.ceil((x.until - Date.now())/1000);
    if (left > 0) { $('#remaining').textContent = 'Отдых ' + clockText(left); return; }
    if (window.MuscleMap?.restElapsed) window.MuscleMap.restElapsed(x.until);
    else if (Date.now() - x.until < 5000) navigator.vibrate?.([180,80,180]);
    delete x.until;
    save();
    $('.km-rest').innerHTML = '<strong role="status">Отдых закончен</strong>' +
      btn('Закрыть', {v:'ghost',size:'sm',attrs:'data-act="skip"'});
  }
  tick();
  ticker = setInterval(tick, 500);
}

// Локальная миниатюра на основе той же геометрии, что и у большой карты.
const thumbCache = new Map();
function muscleThumb(ex) {
  const m = ex && mainMuscle(ex);
  if (!m || (!BODY.front[m] && !BODY.back[m])) return PUBLIC_THUMB;
  const dark = document.documentElement.dataset.theme === 'dark';
  const key = m + dark;
  if (!thumbCache.has(key)) {
    const side = BODY.front[m] ? 'front' : 'back';
    const paths = Object.entries(BODY[side]).map(([id,path]) =>
      `<path fill="${m === id ? (dark ? '#62edc1' : '#087957') : (dark ? '#42545d' : '#c1cdc4')}" d="${path}"/>`).join('');
    const crop = ['quads','calves','hamstrings','glutes','adductors'].includes(m) ? '0 230 200 245' : '0 16 200 265';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${crop}">
      <path fill="${dark ? '#28393f' : '#e1e9e3'}" d="${BODY.outline}"/><g>${paths}</g><g transform="${BODY.mirror}">${paths}</g></svg>`;
    thumbCache.set(key, 'data:image/svg+xml,' + encodeURIComponent(svg));
  }
  return thumbCache.get(key);
}
