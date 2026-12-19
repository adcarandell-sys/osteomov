// Definición de ejercicios y analizadores de postura.
// Cada analizador recibe los puntos del cuerpo en cada fotograma y devuelve el estado,
// llamando a cue() para que la voz corrija. Los umbrales numéricos son heurísticos de la app
// (no proceden de las fuentes) y están agrupados en T para poder ajustarlos tras probarlos.
import { LM, SIDE, pts, dist, mid, angle, leanFromVertical, bestSide, visible, Smoother, Sustain } from './geom.js';
import { numero, contar } from './voice.js';

const T = {
  sts: { seatedKnee: 115, standKnee: 160, riseMaxLean: 55, standMaxLean: 20, headDown: 35, minRiseMs: 450 },
  heel: { up: 0.20, down: 0.08, hold: 3000, lean: 12, fastDropMs: 250 },
  leg: { lift: 0.08, sideLean: 0.12, shoulderTilt: 10 },
  posture: { headFwd: 0.18, chinDown: 30, chinUp: -15, lean: 10, hold: 5000 },
  global: { flexionWarn: 45 },
};

const FULL_BODY = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_ANKLE, LM.R_ANKLE];

function sideIdx(s) { return [s.shoulder, s.hip, s.knee, s.ankle]; }

// --------------------------------------------------------------------------------------------
export const EXERCISES = [
  {
    id: 'sit-to-stand',
    name: 'Sentarse y levantarse de la silla',
    short: 'Fuerza de piernas (patrón de sentadilla)',
    goal: 'Fuerza muscular y ósea',
    view: 'lateral',
    unit: 'reps',
    defaultTarget: 8,
    camera: 'Coloca el teléfono de lado, a la altura de la cadera, a unos 2–3 metros. Debe verse tu cuerpo entero de perfil, sentado en la silla.',
    steps: [
      'Silla firme sin reposabrazos, apoyada contra la pared.',
      'Siéntate cerca del borde, pies separados al ancho de la cadera y algo retrasados.',
      'Inclínate ligeramente hacia delante desde la cadera, con la espalda recta.',
      'Ponte de pie despacio usando las piernas; mira al frente, no al suelo.',
      'Siéntate de nuevo despacio y con control. Si lo necesitas, ayúdate con las manos.',
    ],
    safety: 'Evita encorvar la espalda (flexión de columna). Si notas dolor o mareo, para.',
    sources: ['rosStrength', 'nhsStrength', 'ros2022', 'ttf2014'],
    create: createSitToStand,
  },
  {
    id: 'heel-raises',
    name: 'Elevaciones de talones',
    short: 'Fuerza de gemelos y equilibrio',
    goal: 'Fuerza y equilibrio',
    view: 'lateral',
    unit: 'reps',
    defaultTarget: 10,
    camera: 'Teléfono de lado, a la altura de las rodillas, a 2 metros. Deben verse bien tus pies de perfil.',
    steps: [
      'De pie y erguido, con una mano apoyada suavemente en el respaldo de una silla firme o en la encimera (no hace falta agarrarse fuerte).',
      'Sube los talones despacio, llevando el peso sobre la parte delantera del pie.',
      'Mantén arriba unos tres segundos.',
      'Baja con control.',
    ],
    safety: 'Usa siempre un apoyo estable. No bloquees las rodillas.',
    sources: ['rosBalance', 'nhsStrength', 'ros2022'],
    create: createHeelRaises,
  },
  {
    id: 'one-leg-stand',
    name: 'Equilibrio sobre una pierna',
    short: 'Equilibrio para prevenir caídas',
    goal: 'Equilibrio',
    view: 'frontal',
    unit: 'holds',
    defaultTarget: 4,
    holdSeconds: 10,
    camera: 'Teléfono de frente, a la altura de la cadera, a 2–3 metros. Debe verse tu cuerpo entero.',
    steps: [
      'De pie junto a un apoyo estable (silla firme o encimera), con una mano apoyada.',
      'Levanta un pie del suelo, con la rodilla de apoyo ligeramente flexionada y el cuerpo erguido.',
      'Mantén la posición el tiempo indicado.',
      'Baja el pie con cuidado y cambia de pierna.',
    ],
    safety: 'Haz este ejercicio siempre con apoyo al alcance. Las recomendaciones sugieren practicar el equilibrio a diario.',
    sources: ['cspStrength', 'ros2022', 'ttf2015'],
    create: createOneLegStand,
  },
  {
    id: 'posture',
    name: 'Postura erguida: cabeza y espalda',
    short: 'Alineación y extensión de columna',
    goal: 'Postura (espalda recta)',
    view: 'lateral',
    unit: 'holds',
    defaultTarget: 6,
    holdSeconds: 5,
    camera: 'Teléfono de lado, a la altura del pecho, a 1,5–2 metros. Deben verse tu cabeza, hombros y cadera de perfil.',
    steps: [
      'De pie (o sentado en una silla firme), con la espalda recta.',
      'Lleva la cabeza hacia atrás, sin levantar la barbilla: la barbilla queda paralela al suelo y la mirada al frente.',
      'Crece hacia arriba, como si un hilo tirara de tu cabeza hacia el techo.',
      'Mantén cinco segundos contando despacio y relaja.',
    ],
    safety: 'No fuerces el cuello. Si tienes fractura vertebral, consulta antes con tu fisioterapeuta.',
    sources: ['rosPosture', 'nofSpine', 'ros2022'],
    adaptedNote: 'Adaptación de la app: combina la consigna de posición de cabeza de BHOF ("head presses") con la recomendación de extensión de columna del consenso ROS. Revisa el vídeo de la ROS para la técnica original.',
    create: createPosture,
  },
];

// --------------------------------------------------------------------------------------------
// Comprobaciones comunes a todos los ejercicios.
function commonChecks(p, needed, t, ctx) {
  if (!visible(p, needed, 0.5)) {
    ctx.cue('visibility', 'No te veo bien. Colócate de modo que se vea tu cuerpo entero.', { gap: 7000 });
    return false;
  }
  return true;
}

function trunkLean(p, s) { return leanFromVertical(p[s.hip], p[s.shoulder]); }

// --------------------------------------------------------------------------------------------
function createSitToStand(ctx) {
  const sm = new Smoother(0.4), sus = new Sustain();
  const st = { phase: 'unknown', reps: 0, leftSeatAt: 0, peak: 0 };
  return {
    update(lms, w, h, t) {
      const p = pts(lms, w, h);
      const s = bestSide(p);
      if (!commonChecks(p, sideIdx(s), t, ctx)) return { ok: false, reps: st.reps, label: 'Buscando tu cuerpo…' };
      const knee = sm.s('knee', angle(p[s.hip], p[s.knee], p[s.ankle]));
      const lean = sm.s('lean', trunkLean(p, s));
      const ear = p[s.ear], nose = p[LM.NOSE];
      const headDown = sm.s('head', Math.atan2(nose.y - ear.y, Math.abs(nose.x - ear.x) || 1) * 180 / Math.PI);
      const issues = [];

      if (knee < T.sts.seatedKnee) {
        if (st.phase === 'rising' && st.peak > 130) {
          ctx.cue('incomplete', 'Ponte de pie del todo antes de volver a sentarte.');
        }
        st.phase = 'seated';
      } else if (knee > T.sts.standKnee) {
        if (st.phase === 'seated' || st.phase === 'rising') {
          st.reps++;
          const dur = t - st.leftSeatAt;
          ctx.count(st.reps);
          if (dur < T.sts.minRiseMs) ctx.cue('fast', 'Más despacio, con control.', { gap: 8000 });
        }
        st.phase = 'standing';
      } else {
        if (st.phase === 'seated') { st.phase = 'rising'; st.leftSeatAt = t; st.peak = knee; }
        else if (st.phase === 'standing') { st.phase = 'lowering'; }
        if (st.phase === 'rising') st.peak = Math.max(st.peak, knee);
      }

      if (st.phase === 'rising' && sus.check('riseLean', lean > T.sts.riseMaxLean, t, 300)) {
        issues.push('lean');
        ctx.cue('riseLean', 'Inclina el tronco solo un poco, desde la cadera, sin encorvar la espalda.');
      }
      if (st.phase === 'standing' && sus.check('standLean', lean > T.sts.standMaxLean, t, 700)) {
        issues.push('lean');
        ctx.cue('standLean', 'Al ponerte de pie, estira bien la cadera y la espalda.');
      }
      if (sus.check('headDown', headDown > T.sts.headDown, t, 800)) {
        issues.push('head');
        ctx.cue('headDown', 'Mira al frente, no al suelo.');
      }
      const label = { seated: 'Sentado', rising: 'Levantándote', standing: 'De pie', lowering: 'Bajando', unknown: 'Colócate' }[st.phase];
      return { ok: issues.length === 0, reps: st.reps, label, metrics: { rodilla: knee, tronco: lean } };
    },
  };
}

// --------------------------------------------------------------------------------------------
function createHeelRaises(ctx) {
  const sm = new Smoother(0.45), sus = new Sustain();
  const st = { up: false, upAt: 0, lastHigh: 0, max: 0, reps: 0, base: [], baseline: null, spoken: 0 };
  return {
    update(lms, w, h, t) {
      const p = pts(lms, w, h);
      const s = bestSide(p);
      if (!commonChecks(p, [s.shoulder, s.hip, s.heel, s.toe], t, ctx)) return { ok: false, reps: st.reps, label: 'Buscando tus pies…' };
      const foot = dist(p[s.heel], p[s.toe]) || 1;
      const raw = (p[s.toe].y - p[s.heel].y) / foot; // >0 cuando el talón sube por encima de la punta
      if (st.baseline === null) {
        st.base.push(raw);
        if (st.base.length >= 25) {
          const sorted = [...st.base].sort((a, b) => a - b);
          st.baseline = sorted[Math.floor(sorted.length / 2)];
          ctx.cue('ready', 'Calibración hecha. Sube los talones despacio.', { priority: true });
        }
        return { ok: true, reps: 0, label: 'Quieto un momento: calibrando…' };
      }
      const lift = sm.s('lift', raw - st.baseline);
      const lean = sm.s('lean', trunkLean(p, s));
      const issues = [];

      if (!st.up && lift > T.heel.up) { st.up = true; st.upAt = t; st.spoken = 0; st.max = lift; ctx.cue('hold', 'Mantén.', { gap: 0, priority: true }); }
      if (st.up) {
        st.max = Math.max(st.max, lift);
        if (lift > st.max * 0.8) st.lastHigh = t;
        const held = Math.floor((t - st.upAt) / 1000);
        if (held > st.spoken && held <= 3) { st.spoken = held; ctx.say(contar(held), { gap: 0, priority: true }); }
        if (t - st.upAt >= T.heel.hold && st.spoken === 3) { st.spoken = 4; ctx.cue('down', 'Baja despacio.', { gap: 0, priority: true }); }
        if (lift < T.heel.down) {
          st.up = false;
          st.reps++;
          const heldMs = t - st.upAt;
          if (heldMs < T.heel.hold - 500) ctx.cue('short', 'Intenta mantener arriba tres segundos.', { gap: 9000 });
          else if (t - st.lastHigh < T.heel.fastDropMs) ctx.cue('drop', 'Baja con control, sin dejarte caer.', { gap: 9000 });
          else ctx.count(st.reps);
        }
      }
      if (sus.check('lean', lean > T.heel.lean, t, 1000)) {
        issues.push('lean');
        ctx.cue('lean', 'Mantén el cuerpo erguido, sin inclinarte hacia delante.');
      }
      return { ok: issues.length === 0, reps: st.reps, label: st.up ? 'Arriba' : 'Abajo', metrics: { talón: lift * 100, tronco: lean } };
    },
  };
}

// --------------------------------------------------------------------------------------------
function createOneLegStand(ctx, ex) {
  const sm = new Smoother(0.4), sus = new Sustain();
  const holdMs = (ex.holdSeconds ?? 10) * 1000;
  const st = { lifted: null, since: 0, reps: 0, lastFoot: null, said: 0, success: false };
  return {
    update(lms, w, h, t) {
      const p = pts(lms, w, h);
      if (!commonChecks(p, FULL_BODY, t, ctx)) return { ok: false, reps: st.reps, label: 'Buscando tu cuerpo…' };
      const legLen = (dist(p[LM.L_HIP], p[LM.L_ANKLE]) + dist(p[LM.R_HIP], p[LM.R_ANKLE])) / 2 || 1;
      const diff = sm.s('diff', (p[LM.L_ANKLE].y - p[LM.R_ANKLE].y) / legLen); // >0: pie derecho más alto (en imagen)
      const ms = mid(p[LM.L_SHOULDER], p[LM.R_SHOULDER]), mh = mid(p[LM.L_HIP], p[LM.R_HIP]);
      const torso = dist(ms, mh) || 1;
      const side = sm.s('side', Math.abs(ms.x - mh.x) / torso);
      const tilt = sm.s('tilt', Math.abs(Math.atan2(p[LM.L_SHOULDER].y - p[LM.R_SHOULDER].y, Math.abs(p[LM.L_SHOULDER].x - p[LM.R_SHOULDER].x) || 1) * 180 / Math.PI));
      const foot = Math.abs(diff) > T.leg.lift ? (diff > 0 ? 'R' : 'L') : null;
      const issues = [];

      if (foot && !st.lifted) {
        st.lifted = foot; st.since = t; st.said = 0; st.success = false;
        if (st.lastFoot === foot && st.reps > 0) ctx.cue('switch', 'Recuerda cambiar de pierna.', { gap: 6000 });
      }
      if (st.lifted && foot === st.lifted) {
        const secs = Math.floor((t - st.since) / 1000);
        if (secs >= 5 && secs % 5 === 0 && secs > st.said && t - st.since < holdMs) { st.said = secs; ctx.say(`${numero(secs)} segundos`, { gap: 0 }); }
        if (!st.success && t - st.since >= holdMs) {
          st.success = true; st.reps++;
          ctx.count(st.reps, 'Muy bien. Baja el pie con cuidado y cambia de pierna.');
        }
      }
      if (st.lifted && !foot && sus.check('down', true, t, 400)) {
        if (!st.success && t - st.since > 1000) ctx.cue('early', 'Apoya el pie y vuelve a intentarlo cuando quieras.', { gap: 6000 });
        st.lastFoot = st.lifted; st.lifted = null;
      }
      if (foot) sus.reset('down');

      if (st.lifted) {
        if (sus.check('side', side > T.leg.sideLean, t, 800)) { issues.push('side'); ctx.cue('side', 'Mantén el tronco recto, sin inclinarte hacia un lado.'); }
        if (sus.check('tilt', tilt > T.leg.shoulderTilt, t, 800)) { issues.push('tilt'); ctx.cue('tilt', 'Nivela los hombros.'); }
      }
      const held = st.lifted ? Math.min(holdMs, t - st.since) / 1000 : 0;
      return {
        ok: issues.length === 0, reps: st.reps,
        label: st.lifted ? `Sobre una pierna: ${held.toFixed(0)} / ${holdMs / 1000} s` : 'Levanta un pie',
        progress: st.lifted ? held / (holdMs / 1000) : 0,
        metrics: { lateral: side * 100, hombros: tilt },
      };
    },
  };
}

// --------------------------------------------------------------------------------------------
function createPosture(ctx, ex) {
  const sm = new Smoother(0.35), sus = new Sustain();
  const holdMs = (ex.holdSeconds ?? 5) * 1000;
  const st = { goodSince: null, reps: 0, said: 0, restUntil: 0 };
  return {
    update(lms, w, h, t) {
      const p = pts(lms, w, h);
      const s = bestSide(p);
      if (!commonChecks(p, [s.ear, s.shoulder, s.hip, LM.NOSE], t, ctx)) return { ok: false, reps: st.reps, label: 'Buscando tu perfil…' };
      const ear = p[s.ear], sh = p[s.shoulder], hip = p[s.hip], nose = p[LM.NOSE];
      const dir = Math.sign(nose.x - ear.x) || 1; // hacia dónde mira la persona
      const torso = dist(sh, hip) || 1;
      const headFwd = sm.s('fwd', ((ear.x - sh.x) * dir) / torso);
      const chin = sm.s('chin', Math.atan2(nose.y - ear.y, Math.abs(nose.x - ear.x) || 1) * 180 / Math.PI);
      const lean = sm.s('lean', leanFromVertical(hip, sh));
      const issues = [];
      if (sus.check('fwd', headFwd > T.posture.headFwd, t, 700)) { issues.push('fwd'); ctx.cue('fwd', 'Lleva la cabeza hacia atrás, sin levantar la barbilla.'); }
      if (sus.check('down', chin > T.posture.chinDown, t, 700)) { issues.push('down'); ctx.cue('down', 'Mira al frente, con la barbilla paralela al suelo.'); }
      if (sus.check('up', chin < T.posture.chinUp, t, 700)) { issues.push('up'); ctx.cue('up', 'Baja un poco la barbilla.'); }
      if (sus.check('lean', lean > T.posture.lean, t, 700)) { issues.push('lean'); ctx.cue('lean', 'Endereza la espalda: crece hacia el techo.'); }

      const good = headFwd <= T.posture.headFwd && chin <= T.posture.chinDown && chin >= T.posture.chinUp && lean <= T.posture.lean;
      if (t < st.restUntil) return { ok: true, reps: st.reps, label: 'Relaja…', metrics: { cabeza: headFwd * 100, barbilla: chin, tronco: lean } };
      if (good) {
        if (st.goodSince === null) { st.goodSince = t; st.said = 0; ctx.cue('hold', 'Bien. Mantén.', { gap: 0, priority: true }); }
        const secs = Math.floor((t - st.goodSince) / 1000);
        if (secs > st.said && secs < holdMs / 1000) { st.said = secs; ctx.say(contar(secs), { gap: 0, priority: true }); }
        if (t - st.goodSince >= holdMs) {
          st.reps++; st.goodSince = null; st.restUntil = t + 2500;
          ctx.count(st.reps, 'Muy bien. Relaja.');
        }
      } else {
        st.goodSince = null;
      }
      const held = st.goodSince ? (t - st.goodSince) / 1000 : 0;
      return {
        ok: issues.length === 0, reps: st.reps,
        label: st.goodSince ? `Mantén: ${held.toFixed(0)} / ${holdMs / 1000} s` : 'Colócate erguido',
        progress: held / (holdMs / 1000),
        metrics: { cabeza: headFwd * 100, barbilla: chin, tronco: lean },
      };
    },
  };
}

// Aviso de seguridad transversal: flexión marcada del tronco (fuera de la fase de levantarse de la silla).
export function flexionGuard(lms, w, h, t, ctx, sus, exerciseId, phaseLabel) {
  if (exerciseId === 'sit-to-stand') return;
  const p = pts(lms, w, h);
  const s = bestSide(p);
  if (!visible(p, [s.shoulder, s.hip], 0.5)) return;
  const lean = trunkLean(p, s);
  if (sus.check('flex', lean > T.global.flexionWarn, t, 600)) {
    ctx.cue('flex', 'Cuidado: evita doblar la espalda hacia delante.', { gap: 6000, priority: true });
  }
}

export { SIDE };
