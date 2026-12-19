// Cámara + MediaPipe Pose Landmarker. Todo se procesa en el teléfono: ninguna imagen sale del dispositivo.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const WASM_PATH = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL_PATH = new URL('../models/pose_landmarker_lite.task', import.meta.url).href;

let landmarkerPromise = null;

export function loadLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      const opts = delegate => ({
        baseOptions: { modelAssetPath: MODEL_PATH, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try { return await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
      catch (e) { console.warn('GPU no disponible, uso CPU', e); return PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
    })();
    landmarkerPromise.catch(() => { landmarkerPromise = null; });
  }
  return landmarkerPromise;
}

export async function startCamera(video, facingMode = 'user') {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara. Abre la app en Safari (iPhone) o Chrome (Android).');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();
  await new Promise(r => (video.readyState >= 2 ? r() : video.addEventListener('loadeddata', r, { once: true })));
  return stream;
}

export function stopCamera(video) {
  const s = video.srcObject;
  if (s) s.getTracks().forEach(tr => tr.stop());
  video.srcObject = null;
}

// Bucle de detección. onResult(landmarks|null, tiempoMs)
export function runLoop(video, landmarker, onResult) {
  let running = true, lastTs = -1;
  const tick = () => {
    if (!running) return;
    if (video.readyState >= 2) {
      let ts = performance.now();
      if (ts <= lastTs) ts = lastTs + 1;
      lastTs = ts;
      const res = landmarker.detectForVideo(video, ts);
      onResult(res.landmarks?.[0] ?? null, ts);
    }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; };
}

// Conexiones del esqueleto para dibujar.
export const CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
  [0, 7], [0, 8],
];

export function drawSkeleton(ctx, lms, w, h, ok) {
  ctx.clearRect(0, 0, w, h);
  if (!lms) return;
  ctx.lineWidth = Math.max(3, w / 220);
  ctx.strokeStyle = ok ? 'rgba(52, 211, 153, 0.95)' : 'rgba(248, 113, 113, 0.95)';
  ctx.beginPath();
  for (const [a, b] of CONNECTIONS) {
    const A = lms[a], B = lms[b];
    if ((A.visibility ?? 1) < 0.4 || (B.visibility ?? 1) < 0.4) continue;
    ctx.moveTo(A.x * w, A.y * h); ctx.lineTo(B.x * w, B.y * h);
  }
  ctx.stroke();
  ctx.fillStyle = '#fff';
  for (const i of [0, 7, 8, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
    const L = lms[i];
    if ((L.visibility ?? 1) < 0.4) continue;
    ctx.beginPath(); ctx.arc(L.x * w, L.y * h, ctx.lineWidth * 1.2, 0, Math.PI * 2); ctx.fill();
  }
}
