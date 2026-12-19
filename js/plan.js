// Plan semanal: 4 sesiones (lunes, martes, jueves, viernes), alternando
// A = piernas y cadera, B = tronco superior. Así cada grupo muscular trabaja 2 veces por semana
// con al menos un día de descanso entre sesiones del mismo grupo, y el equilibrio y la postura
// se practican en todas las sesiones.
//
// Fundamento (ver js/sources.js):
//  - Fuerza 2 o más veces por semana, aumentando la dificultad (Osteoporosis Canada, Too Fit To Fracture).
//  - 8–12 repeticiones por ejercicio para piernas, brazos, hombros y espalda (Osteoporosis Canada, resumen).
//  - Empezar con menor intensidad para aprender la técnica y progresar hasta 3 series (consenso ROS 2022).
//  - Equilibrio y resistencia de extensores de la espalda a diario (Too Fit To Fracture, Delphi 2015).
// Los descansos de 60 s y el reparto exacto por semanas son decisiones de la app, no de las guías.

export const PLAN_DAYS = [
  { dow: 1, name: 'Lunes', session: 'A' },
  { dow: 2, name: 'Martes', session: 'B' },
  { dow: 4, name: 'Jueves', session: 'A' },
  { dow: 5, name: 'Viernes', session: 'B' },
];

export const PHASES = [
  { from: 1, to: 2, name: 'Aprendizaje', sets: 1, reps: 8, note: 'Una serie de 8 para aprender la técnica. Debe resultarte fácil.' },
  { from: 3, to: 4, name: 'Adaptación', sets: 2, reps: 10, note: 'Dos series de 10. Las últimas repeticiones deben costar algo.' },
  { from: 5, to: 8, name: 'Fuerza', sets: 3, reps: 10, note: 'Tres series de 10. Si las 10 te resultan fáciles, sube a 12.' },
  { from: 9, to: Infinity, name: 'Progresión', sets: 3, reps: 12, note: 'Tres series de 12. Si 3 × 12 con 3 kg es fácil, consulta con tu fisioterapeuta cómo aumentar la carga (más peso o más lento).' },
];

export const SESSIONS = {
  A: {
    title: 'Sesión A · Piernas y cadera',
    blocks: [
      { ex: 'posture', fixed: { sets: 1, target: 4 }, role: 'Calentamiento postural' },
      { ex: 'db-sit-to-stand', role: 'Fuerza (mancuernas 3 kg)' },
      { ex: 'split-squat', role: 'Fuerza (mancuernas 3 kg)', perSide: ['pierna derecha delante', 'pierna izquierda delante'] },
      { ex: 'heel-raises', role: 'Fuerza y equilibrio (sin peso, con apoyo)', repsOverride: 10 },
      { ex: 'one-leg-stand', fixed: { sets: 1, target: 4 }, role: 'Equilibrio' },
    ],
  },
  B: {
    title: 'Sesión B · Hombros, espalda y brazos',
    blocks: [
      { ex: 'posture', fixed: { sets: 1, target: 4 }, role: 'Calentamiento postural' },
      { ex: 'shoulder-press', role: 'Fuerza (mancuernas 3 kg)' },
      { ex: 'db-row', role: 'Fuerza (mancuerna 3 kg)', perSide: ['brazo derecho', 'brazo izquierdo'] },
      { ex: 'biceps-curl', role: 'Fuerza (mancuernas 3 kg)' },
      { ex: 'one-leg-stand', fixed: { sets: 1, target: 4 }, role: 'Equilibrio' },
      { ex: 'posture', fixed: { sets: 1, target: 4 }, role: 'Postura (vuelta a la calma)' },
    ],
  },
};

export const REST_SECONDS = 60;

export function phaseForWeek(week) {
  return PHASES.find(p => week >= p.from && week <= p.to) ?? PHASES[PHASES.length - 1];
}

// Semana del plan (1, 2, …) a partir de la fecha de inicio (se cuenta desde el lunes de esa semana).
export function weekOfPlan(startISO, now = new Date()) {
  const start = new Date(startISO);
  const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  return Math.max(1, Math.floor((monday(now) - monday(start)) / (7 * 864e5)) + 1);
}

export function todaySession(now = new Date()) {
  return PLAN_DAYS.find(d => d.dow === now.getDay())?.session ?? null;
}

// Lista de pasos (cada serie es un paso) de una sesión para una semana dada.
export function buildSteps(sessionKey, week) {
  const ph = phaseForWeek(week);
  const steps = [];
  for (const b of SESSIONS[sessionKey].blocks) {
    const sets = b.fixed?.sets ?? ph.sets;
    const target = b.fixed?.target ?? b.repsOverride ?? ph.reps;
    const sides = b.perSide ?? [null];
    for (let s = 1; s <= sets; s++) {
      for (const side of sides) {
        steps.push({ ex: b.ex, target, set: s, sets, side, role: b.role });
      }
    }
  }
  return steps;
}

// ---------------------------------------------------------------- Fechas y calendario
export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Fecha local en formato AAAA-MM-DD (sin desfase de zona horaria).
export function ymd(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function fechaLarga(d) { const x = new Date(d); return `${DIAS[x.getDay()]} ${x.getDate()} de ${MESES[x.getMonth()]}`; }

export function sessionForDate(d) { return PLAN_DAYS.find(p => p.dow === new Date(d).getDay())?.session ?? null; }

export function nextSessionDate(from = new Date()) {
  for (let k = 1; k <= 7; k++) {
    const d = new Date(from); d.setDate(d.getDate() + k);
    const s = sessionForDate(d);
    if (s) return { date: d, session: s };
  }
  return null;
}

// Estado de un día a partir del registro de sesiones.
// done | partial | missed | today | planned | rest | extra | none (antes de empezar el plan)
export function dayStatus(dateStr, workouts, planStartISO, now = new Date()) {
  const d = parseYmd(dateStr);
  const todayStr = ymd(now);
  const ws = workouts.filter(w => (w.forDate ?? ymd(w.start)) === dateStr);
  const completed = ws.some(w => w.completed);
  const someSets = ws.some(w => (w.sets || []).some(s => !s.skipped));
  const sched = sessionForDate(d);
  const before = dateStr < ymd(planStartISO);
  if (!sched) return { status: ws.length ? 'extra' : (before ? 'none' : 'rest'), sched, ws };
  if (completed) return { status: 'done', sched, ws };
  if (before && dateStr !== todayStr) return { status: 'none', sched, ws };
  if (dateStr < todayStr) return { status: someSets ? 'partial' : 'missed', sched, ws };
  if (dateStr === todayStr) return { status: someSets ? 'partial' : 'today', sched, ws };
  return { status: 'planned', sched, ws };
}
