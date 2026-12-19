import { EXERCISES, flexionGuard } from './exercises.js';
import { SOURCES } from './sources.js';
import { Voice, numero } from './voice.js';
import { loadLandmarker, startCamera, stopCamera, runLoop, drawSkeleton } from './pose.js';
import { Sustain } from './geom.js';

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
function renderHome() {
  view.innerHTML = `
    <section class="intro">
      <p>Ejercicios recomendados por guías de osteoporosis. La cámara observa tu postura y una voz te corrige.</p>
    </section>
    <ul class="cards">
      ${EXERCISES.map(e => `
        <li><a class="card" href="#/ex/${e.id}">
          <span class="tag">${esc(e.goal)}</span>
          <strong>${esc(e.name)}</strong>
          <span>${esc(e.short)}</span>
          <span class="meta">Cámara ${e.view === 'lateral' ? 'de lado' : 'de frente'}</span>
        </a></li>`).join('')}
    </ul>
    <p class="note">Las guías recomiendan combinar ejercicios de fuerza, de impacto, de equilibrio y de postura, y evitar posturas con mucha flexión de la columna.</p>
  `;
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

async function renderSession(id) {
  const e = EXERCISES.find(x => x.id === id);
  if (!e) return renderHome();
  const target = store.get(`target:${id}`, e.defaultTarget);
  let facing = store.get('facing', 'user');
  view.innerHTML = `
    <div class="session">
      <div class="stage ${facing === 'user' ? 'mirror' : ''}" id="stage">
        <video id="video" playsinline muted autoplay></video>
        <canvas id="canvas"></canvas>
      </div>
      <div class="hud">
        <div class="counter"><span id="reps">0</span><small>/ ${target}</small></div>
        <div class="status" id="status">Cargando el detector de postura…</div>
        <div class="progress"><div id="bar"></div></div>
      </div>
      <div class="cue" id="cue" aria-live="assertive"></div>
      <div class="controls">
        <button id="flip" aria-label="Cambiar cámara">🔄</button>
        <button id="mute" aria-label="Voz">${voice.enabled ? '🔊' : '🔇'}</button>
        <button class="danger" id="stop">Terminar</button>
      </div>
    </div>`;
  document.body.classList.add('in-session');
  const video = $('#video'), canvas = $('#canvas'), g = canvas.getContext('2d');
  const log = { exercise: id, start: Date.now(), cues: {}, reps: 0, target };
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
    if (completed) voice.say('Ejercicio terminado. ¡Buen trabajo!', { key: 'end', gap: 0, priority: true });
  };
  cleanup = () => { finish(false); document.body.classList.remove('in-session'); voice.onSay = null; };

  $('#stop').onclick = () => { finish(false); location.hash = '#/history'; };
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
    voice.say(`${e.name}. ${e.camera}`, { key: 'intro', gap: 0, priority: true });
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
      if (r.reps >= target && !finished) { finish(true); $('#status').textContent = '¡Completado!'; setTimeout(() => { if (location.hash === `#/go/${id}`) location.hash = '#/history'; }, 3500); }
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
