// Voz de corrección con la Web Speech API (speechSynthesis), en español.
// En iOS la síntesis sólo se activa tras un gesto del usuario: llamar a unlock() en el botón "Empezar".
export class Voice {
  constructor() {
    this.enabled = true;
    this.rate = 0.95;
    this.voice = null;
    this.lastByKey = {};
    this.lastAny = 0;
    this.supported = 'speechSynthesis' in window;
    if (this.supported) {
      this.pickVoice();
      speechSynthesis.addEventListener?.('voiceschanged', () => this.pickVoice());
    }
  }

  pickVoice() {
    const voices = speechSynthesis.getVoices();
    const es = voices.filter(v => v.lang && v.lang.toLowerCase().startsWith('es'));
    this.voice = es.find(v => /es[-_]ES/i.test(v.lang)) || es[0] || null;
  }

  unlock() {
    if (!this.supported) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }

  // key: identifica el tipo de aviso para no repetirlo continuamente.
  // gap: ms mínimos entre repeticiones del mismo aviso. priority: interrumpe lo que se esté diciendo.
  say(text, { key = text, gap = 5000, priority = false } = {}) {
    const now = performance.now();
    if (now - (this.lastByKey[key] ?? -Infinity) < gap) return false;
    if (!priority && now - this.lastAny < 1800) return false;
    this.lastByKey[key] = now;
    this.lastAny = now;
    this.onSay?.(text);
    if (!this.enabled || !this.supported) return true;
    if (priority || speechSynthesis.speaking) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = this.voice?.lang || 'es-ES';
    if (this.voice) u.voice = this.voice;
    u.rate = this.rate;
    speechSynthesis.speak(u);
    return true;
  }

  stop() { if (this.supported) speechSynthesis.cancel(); }
}

const NUM = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
export const numero = n => NUM[n] ?? String(n);

// Para contar segundos en voz alta (uno, dos, tres…).
export const contar = n => (n === 1 ? 'uno' : numero(n));
