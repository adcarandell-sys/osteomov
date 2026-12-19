import { EXERCISES, flexionGuard } from './exercises.js';
import { SOURCES } from './sources.js';
import { Voice, numero } from './voice.js';
import { loadLandmarker, startCamera, stopCamera, runLoop, drawSkeleton } from './pose.js';
import { Sustain } from './geom.js';
import { PLAN_DAYS, PHASES, SESSIONS, REST_SECONDS, phaseForWeek, weekOfPlan, todaySession, buildSteps,
  ymd, parseYmd, fechaLarga, sessionForDate, nextSessionDate, dayStatus, MESES } from './plan.js';

const $ = sel => document.querySelector(sel);
const view = $('#view');
const voice = new Voice();
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};
voice.enabled = store.get('voice', true);
voice.rate = store.get('rate', 0.95);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function sourceList(keys) {
  return `<ul class="sources">${keys.map(k => {
    const s = SOURCES[k];
    return `<li><a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a><br><small>${esc(s.detail)}</small></li>`;
  }).join('')}</ul>`;
}

// ------------------------------------------------------------------ Pantallas
function exCards(list) {
  return `<ul class="cards">${list.map(e => `
    <li><a class="card" href="#/ex/${e.id}">
      <span class="tag">${esc(e.goal)}${e.dumbbells ? ' · 3 kg' : ''}</span>
      <strong>${esc(e.name)}</strong>
      <span>${esc(e.short)}</span>
      <span class="meta">Cámara ${e.view === 'lateral' ? 'de lado' : 'de frente'}</span>
    </a></li>`).join('')}</ul>`;
}

// Lista concreta de ejercicios de una sesión con su dosis para la semana actual.
function sessionLines(key, week) {
  const ph = phaseForWeek(week);
  return SESSIONS[key].blocks.map(b => {
    const e = EXERCISES.find(x => x.id === b.ex);
    const sets = b.fixed?.sets ?? ph.sets;
    const target = b.fixed?.target ?? b.repsOverride ?? ph.reps;
    const dose = e.unit === 'reps' ? `${sets} × ${target} repeticiones${b.perSide ? ' por lado' : ''}` : `${target} veces × ${e.holdSeconds} s`;
    return { e, b, dose };
  });
}

function linesHtml(key, week) {
  return `<ol class="today-list">${sessionLines(key, week).map(({ e, b, dose }) => `
    <li><a href="#/ex/${e.id}"><strong>${esc(e.name)}</strong></a>${e.dumbbells ? ' <span class="pill db">3 kg</span>' : ''}<br>
    <span>${esc(dose)}</span> · <small>${esc(b.role)}</small></li>`).join('')}</ol>`;
}

const workouts = () => store.get('workouts', []);

// Sesiones programadas de esta semana (hasta ayer) que no se hicieron.
function missedThisWeek(now = new Date()) {
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const out = [];
  for (let d = new Date(monday); ymd(d) < ymd(now); d.setDate(d.getDate() + 1)) {
    const st = dayStatus(ymd(d), workouts(), planStart(), now);
    if (st.status === 'missed' || st.status === 'partial') out.push({ date: new Date(d), session: st.sched, status: st.status });
  }
  return out;
}

function todayPanel() {
  const now = new Date();
  const week = weekOfPlan(planStart());
  const key = todaySession(now);
  const st = dayStatus(ymd(now), workouts(), planStart(), now);
  const next = nextSessionDate(now);
  if (key) {
    const done = st.status === 'done';
    return `
      <section class="today ${done ? 'is-done' : ''}">
        <p class="today-date">Hoy, ${esc(fechaLarga(now))} · semana ${week}</p>
        <h2>${done ? '✓ Sesión de hoy completada' : 'Hoy te toca'}</h2>
        <p class="today-session">${esc(SESSIONS[key].title)}</p>
        ${linesHtml(key, week)}
        <button class="${done ? '' : 'primary'} big" id="start-today">${done ? 'Repetir la sesión' : st.status === 'partial' ? 'Continuar / repetir la sesión' : 'Empezar la sesión de hoy'}</button>
        ${done && next ? `<p class="note">Próxima: ${esc(fechaLarga(next.date))}, ${esc(SESSIONS[next.session].title)}.</p>` : ''}
      </section>`;
  }
  const missed = missedThisWeek(now);
  return `
    <section class="today rest-day">
      <p class="today-date">Hoy, ${esc(fechaLarga(now))}</p>
      <h2>🌿 Hoy es día de descanso</h2>
      <p>Hoy no tocan mancuernas. Los músculos y los huesos también se adaptan en los días de descanso.</p>
      ${next ? `<p><strong>Próxima sesión:</strong> ${esc(fechaLarga(next.date))}<br>${esc(SESSIONS[next.session].title)}</p>` : ''}
      ${missed.length ? `<div class="missed"><p><strong>Te quedó pendiente esta semana:</strong></p>
        ${missed.map(m => `<button data-recover="${m.session}/${ymd(m.date)}">Recuperar la sesión ${m.session} del ${esc(fechaLarga(m.date))}</button>`).join('')}</div>` : ''}
      <p class="note">Opcional hoy (las guías recomiendan practicar el equilibrio a diario):</p>
      <p class="opt"><a class="button" href="#/ex/one-leg-stand">Equilibrio sobre una pierna</a> <a class="button" href="#/ex/posture">Postura erguida</a></p>
    </section>`;
}

function renderHome() {
  view.innerHTML = `
    ${todayPanel()}
    <p class="links"><a href="#/calendar">📅 Ver calendario</a> · <a href="#/plan">🗓️ Ver plan semanal</a></p>
    <details class="library"><summary>Todos los ejercicios</summary>
      <h3>Sin material</h3>
      ${exCards(EXERCISES.filter(e => !e.dumbbells))}
      <h3>Con mancuernas (3 kg)</h3>
      ${exCards(EXERCISES.filter(e => e.dumbbells))}
    </details>
    <p class="note">Las guías recomiendan combinar ejercicios de fuerza, de impacto, de equilibrio y de postura, y evitar posturas con mucha flexión de la columna.</p>
  `;
  $('#start-today')?.addEventListener('click', () => { voice.unlock(); location.hash = `#/workout/${todaySession()}/${ymd(new Date())}`; });
  view.querySelectorAll('[data-recover]').forEach(b => b.onclick = () => { voice.unlock(); location.hash = `#/workout/${b.dataset.recover}`; });
}

// ------------------------------------------------------------------ Calendario
const STATUS = {
  done: { icon: '✓', label: 'Hecha' },
  partial: { icon: '◐', label: 'A medias' },
  missed: { icon: '✗', label: 'No hecha' },
  today: { icon: '●', label: 'Hoy toca' },
  planned: { icon: '', label: 'Programada' },
  rest: { icon: '', label: 'Descanso' },
  extra: { icon: '+', label: 'Extra' },
  none: { icon: '', label: 'Antes del plan' },
};

function renderCalendar(ym, selected) {
  const now = new Date();
  const [y, m] = (ym || ymd(now).slice(0, 7)).split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const ws = workouts(), start = planStart();
  const prev = ymd(new Date(y, m - 2, 1)).slice(0, 7), next = ymd(new Date(y, m, 1)).slice(0, 7);
  let sched = 0, done = 0;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="cal-cell empty"></div>');
  for (let d = 1; d <= days; d++) {
    const ds = ymd(new Date(y, m - 1, d));
    const st = dayStatus(ds, ws, start, now);
    if (st.sched && ds <= ymd(now) && st.status !== 'none') { sched++; if (st.status === 'done') done++; }
    cells.push(`<button class="cal-cell st-${st.status} ${ds === ymd(now) ? 'is-today' : ''} ${ds === selected ? 'is-sel' : ''}" data-day="${ds}">
      <span class="num">${d}</span><span class="ses">${st.sched ?? ''}</span><span class="ico">${STATUS[st.status].icon}</span></button>`);
  }
  const pct = sched ? Math.round(100 * done / sched) : null;
  view.innerHTML = `
    <h2>Calendario</h2>
    <div class="cal-head">
      <a class="button" href="#/calendar/${prev}" aria-label="Mes anterior">‹</a>
      <strong>${MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)} ${y}</strong>
      <a class="button" href="#/calendar/${next}" aria-label="Mes siguiente">›</a>
    </div>
    <div class="cal-grid">
      ${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => `<div class="cal-dow">${d}</div>`).join('')}
      ${cells.join('')}
    </div>
    <ul class="legend">
      ${['done', 'partial', 'missed', 'today', 'planned', 'rest', 'extra'].map(k => `<li><span class="cal-dot st-${k}">${STATUS[k].icon}</span>${STATUS[k].label}</li>`).join('')}
    </ul>
    <p class="cal-stats">${pct === null ? 'Este mes aún no hay sesiones programadas hasta hoy.' : `Este mes: <strong>${done} de ${sched}</strong> sesiones hechas hasta hoy (${pct} %).`}</p>
    <div id="day-detail"></div>
  `;
  view.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { location.hash = `#/calendar/${y}-${String(m).padStart(2, '0')}/${b.dataset.day}`; });
  if (selected) showDay(selected);
}

function showDay(ds) {
  const now = new Date();
  const st = dayStatus(ds, workouts(), planStart(), now);
  const d = parseYmd(ds);
  const exName = id => EXERCISES.find(e => e.id === id)?.name ?? id;
  const week = weekOfPlan(planStart(), d);
  let html = `<section class="day-card"><h3>${esc(fechaLarga(d))}</h3>
    <p><span class="cal-dot st-${st.status}">${STATUS[st.status].icon}</span> ${STATUS[st.status].label}${st.sched ? ` · ${esc(SESSIONS[st.sched].title)}` : ''}</p>`;
  if (st.ws.length) {
    for (const w of st.ws) {
      const bySets = {};
      (w.sets || []).filter(s => !s.skipped).forEach(s => { bySets[s.ex] = (bySets[s.ex] || 0) + 1; });
      const recovered = ymd(w.start) !== ds ? ` (recuperada el ${esc(fechaLarga(w.start))})` : '';
      html += `<p class="note">Sesión ${w.session}${recovered} · ${w.completed ? 'completada' : 'sin terminar'}</p>
        <ul>${Object.entries(bySets).map(([ex, n]) => `<li>${esc(exName(ex))}: ${n} serie${n > 1 ? 's' : ''}</li>`).join('') || '<li>Ninguna serie registrada</li>'}</ul>`;
    }
  } else if (st.sched && st.status !== 'none') {
    html += `<p class="note">Ejercicios de ese día:</p>${linesHtml(st.sched, week)}`;
  }
  if (st.status === 'missed' || st.status === 'partial' || st.status === 'today') {
    html += `<button class="primary big" id="do-day">${st.status === 'today' ? 'Empezar la sesión' : 'Hacerla ahora (recuperar)'}</button>`;
  }
  html += '</section>';
  $('#day-detail').innerHTML = html;
  $('#do-day')?.addEventListener('click', () => { voice.unlock(); location.hash = `#/workout/${st.sched}/${ds}`; });
}

// Aviso diario (una vez al día, al abrir la app).
function dailyNotice() {
  const today = ymd(new Date());
  if (!store.get('consent', false) || store.get('noticeShown', '') === today) return;
  store.set('noticeShown', today);
  const key = todaySession();
  const d = $('#daily');
  const next = nextSessionDate();
  d.querySelector('.content').innerHTML = key
    ? `<h2>Hoy te toca: Sesión ${key}</h2><p>${esc(SESSIONS[key].title)}</p>${linesHtml(key, weekOfPlan(planStart()))}`
    : `<h2>🌿 Hoy es día de descanso</h2><p>Próxima sesión: ${next ? `${esc(fechaLarga(next.date))}, ${esc(SESSIONS[next.session].title)}` : ''}.</p>`;
  d.showModal();
  d.querySelector('button').onclick = () => d.close();
}

// ------------------------------------------------------------------ Plan semanal
function planStart() {
  let s = store.get('planStart', null);
  if (!s) { s = new Date().toISOString(); store.set('planStart', s); }
  return s;
}

function renderPlan() {
  const week = weekOfPlan(planStart());
  const ph = phaseForWeek(week);
  const today = todaySession();
  const exName = id => EXERCISES.find(e => e.id === id)?.name ?? id;
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const dateOf = d => { const x = new Date(monday); x.setDate(monday.getDate() + ((d.dow + 6) % 7)); return x; };
  const stOf = d => dayStatus(ymd(dateOf(d)), workouts(), planStart());
  const blockRow = b => {
    const sets = b.fixed?.sets ?? ph.sets;
    const target = b.fixed?.target ?? b.repsOverride ?? ph.reps;
    const e = EXERCISES.find(x => x.id === b.ex);
    const unit = e.unit === 'reps' ? 'rep.' : `× ${e.holdSeconds} s`;
    return `<tr><td><a href="#/ex/${b.ex}">${esc(exName(b.ex))}</a><br><small>${esc(b.role)}</small></td><td>${sets} × ${target} ${unit}${b.perSide ? '<br><small>por lado</small>' : ''}</td></tr>`;
  };
  view.innerHTML = `
    <h2>Plan semanal</h2>
    <div class="phase">
      <strong>Semana ${week} · Fase «${esc(ph.name)}»</strong>
      <p>${esc(ph.note)}</p>
    </div>
    <ul class="week">
      ${PLAN_DAYS.map(d => `<li class="${d.dow === new Date().getDay() ? 'today' : ''}">
        <span>${d.name} ${dateOf(d).getDate()}</span><strong>Sesión ${d.session}</strong><em class="st-txt st-${stOf(d).status}">${STATUS[stOf(d).status].icon} ${STATUS[stOf(d).status].label}</em></li>`).join('')}
    </ul>
    <p class="note">Miércoles, sábado y domingo: descanso de mancuernas. Si te apetece, esos días puedes hacer sólo «Equilibrio» y «Postura erguida» (las guías recomiendan practicar el equilibrio a diario).</p>
    ${['A', 'B'].map(k => `
      <section class="session-card">
        <h3>${esc(SESSIONS[k].title)}</h3>
        <table class="plan">${SESSIONS[k].blocks.map(blockRow).join('')}</table>
        <button class="${today === k ? 'primary' : ''} big" data-go="${k}/${ymd(new Date())}">${today === k ? 'Empezar la sesión de hoy' : `Hacer la sesión ${k}`}</button>
      </section>`).join('')}
    <details><summary>Cómo progresa el plan</summary>
      <table class="plan">${PHASES.map(p => `<tr><td>Semanas ${p.from}${p.to === Infinity ? ' en adelante' : `–${p.to}`}<br><small>${esc(p.name)}</small></td><td>${p.sets} × ${p.reps}</td></tr>`).join('')}</table>
      <p class="note">Descanso de ${REST_SECONDS} s entre series. Fundamento: fuerza al menos 2 veces por semana por grupo muscular, 8–12 repeticiones, empezando suave para aprender la técnica y progresando hasta 3 series; equilibrio y extensores de la espalda a diario. El reparto por semanas y los descansos son decisiones de la app.</p>
      <p><button id="restart">Reiniciar el plan desde la semana 1</button></p>
    </details>
  `;
  view.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { voice.unlock(); location.hash = `#/workout/${b.dataset.go}`; });
  $('#restart').onclick = () => { if (confirm('¿Volver a la semana 1?')) { store.set('planStart', new Date().toISOString()); renderPlan(); } };
}

// Ejecuta una sesión completa: serie a serie, con descansos.
function renderWorkout(key, forDate) {
  if (!SESSIONS[key]) return renderPlan();
  const week = weekOfPlan(planStart());
  const steps = buildSteps(key, week);
  const wlog = { session: key, week, start: Date.now(), forDate: forDate || ymd(new Date()), sets: [], completed: false };
  let i = 0;
  const exOf = st => EXERCISES.find(e => e.id === st.ex);
  const sub = st => `Serie ${st.set} de ${st.sets}${st.side ? ` · ${st.side}` : ''}`;
  const save = () => { const ws = store.get('workouts', []); const k = ws.findIndex(w => w.start === wlog.start); if (k >= 0) ws[k] = wlog; else ws.unshift(wlog); store.set('workouts', ws.slice(0, 500)); };

  const intro = () => {
    cleanup?.(); cleanup = null;
    if (i >= steps.length) return summary();
    const st = steps[i], e = exOf(st);
    const prev = steps[i - 1];
    const newExercise = !prev || prev.ex !== st.ex;
    view.innerHTML = `
      <a class="back" href="#/plan">‹ Plan</a>
      <p class="note">${esc(SESSIONS[key].title)} · paso ${i + 1} de ${steps.length}</p>
      <h2>${esc(e.name)}</h2>
      <p class="pill">${esc(sub(st))} · ${st.target} ${e.unit === 'reps' ? 'repeticiones' : `veces ${e.holdSeconds} s`}</p>
      ${e.dumbbells ? '<p class="pill db">Mancuernas de 3 kg</p>' : ''}
      ${newExercise ? `<div class="camera-tip"><span class="icon">📱</span><p>${esc(e.camera)}</p></div>
      <ol class="steps">${e.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      <p class="safety">⚠️ ${esc(e.safety)}</p>` : `<p>${st.side && prev.side !== st.side ? 'Cambia de lado: date la vuelta para que el lado que trabaja quede hacia la cámara.' : 'Misma posición de cámara que en la serie anterior.'}</p>`}
      <button class="primary big" id="go">Empezar ${newExercise ? 'con cámara' : 'la serie'}</button>
      <p><button id="skip">Saltar esta serie</button></p>`;
    $('#go').onclick = () => {
      voice.unlock();
      renderSession(st.ex, {
        target: st.target,
        subtitle: sub(st),
        intro: newExercise ? `${e.name}. ${sub(st)}. ${e.camera}` : `${sub(st)}. Cuando quieras.`,
        meta: { plan: key, set: st.set, side: st.side },
        onDone: log => { wlog.sets.push({ ex: st.ex, set: st.set, side: st.side, reps: log.reps, target: st.target, manual: !!log.manual }); save(); i++; rest(); },
        onStop: () => { save(); cleanup?.(); cleanup = null; location.hash = '#/plan'; },
      });
    };
    $('#skip').onclick = () => { wlog.sets.push({ ex: st.ex, set: st.set, side: st.side, skipped: true }); i++; intro(); };
  };

  const rest = () => {
    cleanup?.(); cleanup = null;
    if (i >= steps.length) return summary();
    let left = REST_SECONDS;
    const next = steps[i];
    view.innerHTML = `
      <div class="rest">
        <p>Descansa</p>
        <div class="big-timer" id="timer">${left}</div>
        <p>Siguiente: <strong>${esc(exOf(next).name)}</strong><br>${esc(sub(next))}</p>
        <button class="primary big" id="next">Seguir ya</button>
      </div>`;
    voice.say(`Bien hecho. Descansa ${REST_SECONDS} segundos.`, { key: 'rest', gap: 0, priority: true });
    const iv = setInterval(() => {
      left--; const el = $('#timer'); if (el) el.textContent = left;
      if (left === 10) voice.say('Diez segundos.', { key: 'rest10', gap: 0 });
      if (left <= 0) { clearInterval(iv); intro(); }
    }, 1000);
    cleanup = () => clearInterval(iv);
    $('#next').onclick = () => { clearInterval(iv); intro(); };
  };

  const summary = () => {
    wlog.completed = true; wlog.end = Date.now(); save();
    const doneSets = wlog.sets.filter(s => !s.skipped).length;
    voice.say('Sesión terminada. ¡Muy buen trabajo!', { key: 'end', gap: 0, priority: true });
    view.innerHTML = `
      <h2>¡Sesión ${key} terminada!</h2>
      <p>Series hechas: <strong>${doneSets}</strong> de ${steps.length}. Duración: ${Math.round((wlog.end - wlog.start) / 60000)} min.</p>
      <p>Próxima sesión: ${esc(nextSessionText())}</p>
      <a class="card" href="#/plan"><strong>Volver al plan</strong></a>`;
  };
  intro();
}

function nextSessionText() {
  const n = nextSessionDate();
  return n ? `${fechaLarga(n.date)}, ${SESSIONS[n.session].title}` : '';
}

function renderDetail(id) {
  const e = EXERCISES.find(x => x.id === id);
  if (!e) return renderHome();
  const target = store.get(`target:${id}`, e.defaultTarget);
  view.innerHTML = `
    <a class="back" href="#/">‹ Ejercicios</a>
    <h2>${esc(e.name)}</h2>
    <div class="camera-tip"><span class="icon">📱</span><p>${esc(e.camera)}</p></div>
    <h3>Cómo hacerlo</h3>
    <ol class="steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="safety">⚠️ ${esc(e.safety)}</p>
    ${e.adaptedNote ? `<p class="note">${esc(e.adaptedNote)}</p>` : ''}
    <label class="target">${e.unit === 'reps' ? 'Repeticiones' : `Series de ${e.holdSeconds} s`}
      <span class="stepper"><button data-d="-1" aria-label="menos">−</button><output id="target">${target}</output><button data-d="1" aria-label="más">+</button></span>
    </label>
    <button class="primary big" id="start">Empezar con cámara</button>
    <details><summary>Fuentes</summary>${sourceList(e.sources)}</details>
  `;
  let t = target;
  view.querySelectorAll('.stepper button').forEach(b => b.onclick = () => {
    t = Math.max(1, Math.min(30, t + Number(b.dataset.d)));
    $('#target').textContent = t; store.set(`target:${id}`, t);
  });
  $('#start').onclick = () => { voice.unlock(); location.hash = `#/go/${id}`; };
}

let cleanup = null;

async function renderSession(id, opts = {}) {
  const e = EXERCISES.find(x => x.id === id);
  if (!e) return renderHome();
  const target = opts.target ?? store.get(`target:${id}`, e.defaultTarget);
  let facing = store.get('facing', 'user');
  view.innerHTML = `
    <div class="session">
      <div class="stage ${facing === 'user' ? 'mirror' : ''}" id="stage">
        <video id="video" playsinline muted autoplay></video>
        <canvas id="canvas"></canvas>
      </div>
      <div class="hud">
        <div class="counter"><span id="reps">0</span><small>/ ${target}</small></div>
        <div class="setinfo">${esc(e.name)}${opts.subtitle ? ` · ${esc(opts.subtitle)}` : ''}</div>
        <div class="status" id="status">Cargando el detector de postura…</div>
        <div class="progress"><div id="bar"></div></div>
      </div>
      <div class="cue" id="cue" aria-live="assertive"></div>
      <div class="controls">
        <button id="flip" aria-label="Cambiar cámara">🔄</button>
        <button id="mute" aria-label="Voz">${voice.enabled ? '🔊' : '🔇'}</button>
        ${opts.onDone ? '<button id="done" aria-label="Marcar serie como hecha">✓</button>' : ''}
        <button class="danger" id="stop">${opts.onDone ? 'Salir' : 'Terminar'}</button>
      </div>
    </div>`;
  document.body.classList.add('in-session');
  const video = $('#video'), canvas = $('#canvas'), g = canvas.getContext('2d');
  const log = { exercise: id, start: Date.now(), cues: {}, reps: 0, target, ...(opts.meta || {}) };
  let stopLoop = null, finished = false;

  const showCue = text => {
    const el = $('#cue'); if (!el) return;
    el.textContent = text; el.classList.add('show');
    clearTimeout(showCue.t); showCue.t = setTimeout(() => el.classList.remove('show'), 3500);
  };
  voice.onSay = showCue;
  const ctx = {
    cue: (key, text, opts = {}) => { if (voice.say(text, { key, ...opts })) log.cues[key] = (log.cues[key] || 0) + 1; },
    say: (text, opts) => voice.say(text, opts),
    count: (n, extra) => voice.say(extra ? `${numero(n)}. ${extra}` : numero(n), { key: 'count', gap: 0, priority: true }),
  };
  const analyzer = e.create(ctx, e);
  const guard = new Sustain();

  const finish = (completed) => {
    if (finished) return; finished = true;
    stopLoop?.(); stopCamera(video);
    log.end = Date.now(); log.completed = completed;
    if (log.reps > 0) { const h = store.get('history', []); h.unshift(log); store.set('history', h.slice(0, 300)); }
    if (completed && !opts.onDone) voice.say('Ejercicio terminado. ¡Buen trabajo!', { key: 'end', gap: 0, priority: true });
    if (completed && opts.onDone) setTimeout(() => opts.onDone(log), 1800);
  };
  cleanup = () => { finish(false); document.body.classList.remove('in-session'); voice.onSay = null; };

  $('#stop').onclick = () => { finish(false); if (opts.onStop) opts.onStop(log); else location.hash = '#/history'; };
  $('#done')?.addEventListener('click', () => { log.manual = true; finish(true); });
  $('#mute').onclick = ev => { voice.enabled = !voice.enabled; store.set('voice', voice.enabled); if (!voice.enabled) voice.stop(); ev.currentTarget.textContent = voice.enabled ? '🔊' : '🔇'; };
  $('#flip').onclick = async () => {
    facing = facing === 'user' ? 'environment' : 'user'; store.set('facing', facing);
    $('#stage').classList.toggle('mirror', facing === 'user');
    stopCamera(video); await startCamera(video, facing);
  };

  try {
    await startCamera(video, facing);
    const [lm] = await Promise.all([loadLandmarker()]);
    if (finished) return;
    const resize = () => { canvas.width = video.videoWidth; canvas.height = video.videoHeight; };
    resize(); video.addEventListener('resize', resize);
    $('#status').textContent = 'Colócate según las indicaciones';
    voice.say(opts.intro ?? `${e.name}. ${e.camera}`, { key: 'intro', gap: 0, priority: true });
    let lastSeen = performance.now();
    stopLoop = runLoop(video, lm, (lms, t) => {
      const w = canvas.width, h = canvas.height;
      if (!lms) {
        drawSkeleton(g, null, w, h);
        if (t - lastSeen > 2500) { ctx.cue('noone', 'No te veo. Ponte delante de la cámara.', { gap: 8000 }); $('#status').textContent = 'No se detecta a nadie'; }
        return;
      }
      lastSeen = t;
      const r = analyzer.update(lms, w, h, t);
      flexionGuard(lms, w, h, t, ctx, guard, id);
      drawSkeleton(g, lms, w, h, r.ok);
      log.reps = r.reps;
      $('#reps').textContent = r.reps;
      $('#status').textContent = r.label;
      $('#bar').style.width = `${Math.round(Math.min(1, r.progress ?? r.reps / target) * 100)}%`;
      if (r.reps >= target && !finished) {
        finish(true); $('#status').textContent = '¡Serie completada!';
        if (!opts.onDone) setTimeout(() => { if (location.hash === `#/go/${id}`) location.hash = '#/history'; }, 3500);
      }
    });
  } catch (err) {
    console.error(err);
    $('#status').textContent = 'No se pudo iniciar';
    showCue(err.name === 'NotAllowedError'
      ? 'Permiso de cámara denegado. En iPhone: Ajustes › Safari › Cámara › Permitir.'
      : (err.message || 'Error al iniciar la cámara o el detector.'));
  }
}

function renderHistory() {
  const h = store.get('history', []);
  const fmt = ts => new Date(ts).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  const name = id => EXERCISES.find(e => e.id === id)?.name ?? id;
  view.innerHTML = `
    <h2>Historial</h2>
    ${h.length === 0 ? '<p>Aún no hay sesiones.</p>' : `
    <table class="history"><thead><tr><th>Fecha</th><th>Ejercicio</th><th>Hechas</th><th>Avisos</th></tr></thead><tbody>
      ${h.map(s => `<tr><td>${fmt(s.start)}</td><td>${esc(name(s.exercise))}</td><td>${s.reps}/${s.target}</td><td>${Object.values(s.cues).reduce((a, b) => a + b, 0)}</td></tr>`).join('')}
    </tbody></table>
    <p><button id="csv">Exportar CSV</button> <button class="danger" id="clear">Borrar historial</button></p>`}
  `;
  $('#csv')?.addEventListener('click', () => {
    const rows = [['inicio', 'fin', 'ejercicio', 'hechas', 'objetivo', 'completado', 'avisos_json']]
      .concat(h.map(s => [new Date(s.start).toISOString(), s.end ? new Date(s.end).toISOString() : '', s.exercise, s.reps, s.target, s.completed ? 1 : 0, JSON.stringify(s.cues)]));
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'osteo-historial.csv'; a.click();
  });
  $('#clear')?.addEventListener('click', () => { if (confirm('¿Borrar todo el historial?')) { store.set('history', []); renderHistory(); } });
}

function renderAbout() {
  view.innerHTML = `
    <h2>Información y fuentes</h2>
    <p>Esta app es una herramienta de apoyo para hacer ejercicio en casa. <strong>No es un producto sanitario</strong>, no diagnostica ni sustituye la valoración de tu médico o fisioterapeuta.</p>
    <p>La cámara se procesa <strong>sólo en tu teléfono</strong> (MediaPipe Pose). No se envían imágenes a ningún servidor. El historial se guarda únicamente en este dispositivo.</p>
    <h3>Ajustes de voz</h3>
    <label class="target">Velocidad de la voz
      <input type="range" id="rate" min="0.7" max="1.2" step="0.05" value="${voice.rate}">
    </label>
    <button id="test">Probar voz</button>
    <h3>Bibliografía</h3>
    ${sourceList(Object.keys(SOURCES))}
    <p class="note">Los umbrales que usa la app para decidir cuándo corregir (ángulos, tiempos) son estimaciones propias, no valores de las guías, y no se han validado clínicamente.</p>
  `;
  $('#rate').oninput = ev => { voice.rate = Number(ev.target.value); store.set('rate', voice.rate); };
  $('#test').onclick = () => { voice.unlock(); voice.say('Mantén el cuerpo erguido, sin inclinarte hacia delante.', { key: 'test', gap: 0, priority: true }); };
}

// ------------------------------------------------------------------ Consentimiento inicial
function consent() {
  if (store.get('consent', false)) return;
  const d = $('#consent');
  d.showModal();
  $('#accept').onclick = () => { store.set('consent', true); d.close(); voice.unlock(); dailyNotice(); };
}

// ------------------------------------------------------------------ Router
function route() {
  cleanup?.(); cleanup = null;
  const [, a, b, c] = location.hash.split('/');
  document.querySelectorAll('.tabs a').forEach(x => x.classList.toggle('active', x.getAttribute('href') === `#/${a ?? ''}`));
  if (a === 'ex') renderDetail(b);
  else if (a === 'go') renderSession(b);
  else if (a === 'plan') renderPlan();
  else if (a === 'workout') renderWorkout(b, c);
  else if (a === 'calendar') renderCalendar(b, c);
  else if (a === 'history') renderHistory();
  else if (a === 'about') renderAbout();
  else renderHome();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
consent();
dailyNotice();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
// Precarga el detector en segundo plano para que la primera sesión arranque antes.
setTimeout(() => loadLandmarker().catch(() => {}), 1500);
