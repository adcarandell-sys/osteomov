import { EXERCISES, flexionGuard } from './exercises.js';
import { SOURCES } from './sources.js';
import { Voice, numero } from './voice.js';
import { loadLandmarker, startCamera, stopCamera, runLoop, drawSkeleton } from './pose.js';
import { Sustain } from './geom.js';
import { PLAN_DAYS, PHASES, SESSIONS, REST_SECONDS, phaseForWeek, weekOfPlan, todaySession, buildSteps } from './plan.js';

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

function renderHome() {
  const today = todaySession();
  view.innerHTML = `
    <a class="card plan-cta" href="#/plan">
      <span class="tag">Plan semanal</span>
      <strong>${today ? `Hoy toca: ${esc(SESSIONS[today].title)}` : 'Hoy es día de descanso'}</strong>
      <span>4 sesiones por semana (lunes, martes, jueves y viernes) con mancuernas de 3 kg.</span>
    </a>
    <h3>Sin material</h3>
    ${exCards(EXERCISES.filter(e => !e.dumbbells))}
    <h3>Con mancuernas (3 kg)</h3>
    ${exCards(EXERCISES.filter(e => e.dumbbells))}
    <p class="note">Las guías recomiendan combinar ejercicios de fuerza, de impacto, de equilibrio y de postura, y evitar posturas con mucha flexión de la columna.</p>
  `;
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
  const done = store.get('workouts', []);
  const exName = id => EXERCISES.find(e => e.id === id)?.name ?? id;
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const doneThisWeek = d => done.some(w => w.session === d.session && w.completed && new Date(w.start) >= monday && new Date(w.start).getDay() === d.dow);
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
        <span>${d.name}</span><strong>Sesión ${d.session}</strong>${doneThisWeek(d) ? '<em>✓ hecha</em>' : ''}</li>`).join('')}
    </ul>
    <p class="note">Miércoles, sábado y domingo: descanso de mancuernas. Si te apetece, esos días puedes hacer sólo «Equilibrio» y «Postura erguida» (las guías recomiendan practicar el equilibrio a diario).</p>
    ${['A', 'B'].map(k => `
      <section class="session-card">
        <h3>${esc(SESSIONS[k].title)}</h3>
        <table class="plan">${SESSIONS[k].blocks.map(blockRow).join('')}</table>
        <button class="${today === k ? 'primary' : ''} big" data-go="${k}">${today === k ? 'Empezar la sesión de hoy' : `Hacer la sesión ${k}`}</button>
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
function renderWorkout(key) {
  if (!SESSIONS[key]) return renderPlan();
  const week = weekOfPlan(planStart());
  const steps = buildSteps(key, week);
  const wlog = { session: key, week, start: Date.now(), sets: [], completed: false };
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
  const now = new Date();
  for (let k = 1; k <= 7; k++) {
    const d = new Date(now); d.setDate(now.getDate() + k);
    const pd = PLAN_DAYS.find(x => x.dow === d.getDay());
    if (pd) return `${pd.name}, ${SESSIONS[pd.session].title}`;
  }
  return '';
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
  $('#accept').onclick = () => { store.set('consent', true); d.close(); voice.unlock(); };
}

// ------------------------------------------------------------------ Router
function route() {
  cleanup?.(); cleanup = null;
  const [, a, b] = location.hash.split('/');
  document.querySelectorAll('.tabs a').forEach(x => x.classList.toggle('active', x.getAttribute('href') === `#/${a ?? ''}`));
  if (a === 'ex') renderDetail(b);
  else if (a === 'go') renderSession(b);
  else if (a === 'plan') renderPlan();
  else if (a === 'workout') renderWorkout(b);
  else if (a === 'history') renderHistory();
  else if (a === 'about') renderAbout();
  else renderHome();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
consent();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
// Precarga el detector en segundo plano para que la primera sesión arranque antes.
setTimeout(() => loadLandmarker().catch(() => {}), 1500);
