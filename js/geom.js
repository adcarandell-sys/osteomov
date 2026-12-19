// Utilidades geométricas sobre los 33 puntos de BlazePose (MediaPipe Pose Landmarker).
// Índices: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
export const LM = {
  NOSE: 0, L_EAR: 7, R_EAR: 8,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26,
  L_ANKLE: 27, R_ANKLE: 28, L_HEEL: 29, R_HEEL: 30, L_TOE: 31, R_TOE: 32,
};

export const SIDE = {
  left:  { ear: LM.L_EAR, shoulder: LM.L_SHOULDER, hip: LM.L_HIP, knee: LM.L_KNEE, ankle: LM.L_ANKLE, heel: LM.L_HEEL, toe: LM.L_TOE, elbow: LM.L_ELBOW, wrist: LM.L_WRIST },
  right: { ear: LM.R_EAR, shoulder: LM.R_SHOULDER, hip: LM.R_HIP, knee: LM.R_KNEE, ankle: LM.R_ANKLE, heel: LM.R_HEEL, toe: LM.R_TOE, elbow: LM.R_ELBOW, wrist: LM.R_WRIST },
};

// Pasa de coordenadas normalizadas a píxeles para que los ángulos respeten la relación de aspecto.
export function pts(landmarks, w, h) {
  return landmarks.map(l => ({ x: l.x * w, y: l.y * h, v: l.visibility ?? 1 }));
}

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });
const deg = r => r * 180 / Math.PI;

// Ángulo ABC (en B), en grados.
export function angle(a, b, c) {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
  return deg(Math.acos(Math.max(-1, Math.min(1, cos))));
}

// Inclinación del segmento inferior→superior respecto a la vertical (0 = vertical).
export function leanFromVertical(lower, upper) {
  return deg(Math.atan2(Math.abs(upper.x - lower.x), lower.y - upper.y));
}

// Elige el lado (izquierdo/derecho) mejor visto por la cámara en vista lateral.
export function bestSide(p) {
  const score = s => [s.shoulder, s.hip, s.knee, s.ankle].reduce((acc, i) => acc + p[i].v, 0);
  return score(SIDE.left) >= score(SIDE.right) ? SIDE.left : SIDE.right;
}

export function visible(p, idxs, min = 0.5) {
  return idxs.every(i => p[i] && p[i].v >= min);
}

// Media móvil exponencial por clave, para quitar ruido a los ángulos.
export class Smoother {
  constructor(alpha = 0.35) { this.alpha = alpha; this.v = {}; }
  s(key, x) {
    if (!Number.isFinite(x)) return this.v[key];
    this.v[key] = this.v[key] === undefined ? x : this.alpha * x + (1 - this.alpha) * this.v[key];
    return this.v[key];
  }
}

// Devuelve true sólo si la condición se mantiene 'ms' milisegundos seguidos (evita avisos por ruido).
export class Sustain {
  constructor() { this.since = {}; }
  check(key, cond, t, ms) {
    if (!cond) { delete this.since[key]; return false; }
    if (this.since[key] === undefined) this.since[key] = t;
    return t - this.since[key] >= ms;
  }
  reset(key) { delete this.since[key]; }
}
