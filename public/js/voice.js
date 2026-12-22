/**
 * Browser Voice Engine using Web Speech API (Chrome STT + TTS)
 * Includes real barge-in interruption and animated canvas waveform.
 */

export class VoiceEngine {
  constructor(callbacks = {}) {
    this.onTranscript = callbacks.onTranscript || (() => {});
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onError = callbacks.onError || (() => {});

    this.SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    this.synthesis = window.speechSynthesis || null;
    this.recognition = null;

    this.state = 'idle'; // idle | listening | speaking | error
    this.muted = false;
    this.pendingInterruptFlag = false;
    this.canvas = null;
    this.rafId = null;
    this.phase = 0;

    if (this.SpeechRecognition) {
      this.recognition = new this.SpeechRecognition();
      this.recognition.lang = 'en-IN';
      this.recognition.interimResults = false;
      this.recognition.continuous = false;

      this.recognition.onstart = () => {
        this._setState('listening');
      };

      this.recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        const wasInterrupt = this.pendingInterruptFlag;
        this.pendingInterruptFlag = false;
        if (transcript.trim()) {
          this.onTranscript(transcript.trim(), { inputMode: 'voice', interrupt: wasInterrupt });
        }
      };

      this.recognition.onerror = (event) => {
        const errCode = event.error || 'speech_error';
        if (errCode !== 'no-speech' && errCode !== 'aborted') {
          this.onError(`Speech recognition issue (${errCode}). You can type below instead.`);
        }
        this._setState('idle');
      };

      this.recognition.onend = () => {
        if (this.state === 'listening') {
          this._setState('idle');
        }
      };
    }
  }

  isSttSupported() {
    return Boolean(this.SpeechRecognition);
  }

  isTtsSupported() {
    return Boolean(this.synthesis);
  }

  _setState(next) {
    this.state = next;
    this.onStateChange(next);
  }

  attachCanvas(canvas) {
    this.canvas = canvas;
    if (!this.rafId) {
      this._drawLoop();
    }
  }

  _drawLoop() {
    this.rafId = requestAnimationFrame(() => this._drawLoop());
    if (!this.canvas) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(40, Math.floor(rect.height));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const mid = h / 2;
    const active = this.state === 'listening' || this.state === 'speaking';
    const amp = this.state === 'listening' ? 18 : this.state === 'speaking' ? 15 : 3;
    const freq = this.state === 'listening' ? 0.045 : this.state === 'speaking' ? 0.032 : 0.018;
    const color = this.state === 'listening' ? '#f87171' : this.state === 'speaking' ? '#60a5fa' : 'rgba(255,255,255,0.4)';

    this.phase += active ? 0.14 : 0.03;

    // Draw layered waveform bars
    const barCount = 54;
    const step = w / barCount;
    for (let i = 0; i < barCount; i++) {
      const x = i * step + step * 0.5;
      const env = Math.sin((i / (barCount - 1)) * Math.PI);
      const wave = Math.abs(Math.sin(i * 0.35 + this.phase) * Math.cos(i * 0.12 - this.phase * 0.6));
      const bh = Math.max(3, (amp * 2 * env * wave) + 3);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.35 + 0.65 * env;
      ctx.fillRect(x - 2, mid - bh / 2, 4, bh);
    }
    ctx.globalAlpha = 1;

    // Center line wave
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= w; x += 6) {
      const env = Math.sin((x / w) * Math.PI);
      const y = mid + Math.sin(x * freq + this.phase) * amp * 0.6 * env;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  speak(text) {
    if (this.muted || !this.synthesis || !text) return;
    this.stopSpeaking();
    const utter = new SpeechSynthesisUtterance(String(text).replace(/\*\*/g, ''));
    utter.lang = 'en-IN';
    utter.rate = 1.03;
    const voices = this.synthesis.getVoices ? this.synthesis.getVoices() : [];
    const preferred = voices.find((v) => /en-IN/i.test(v.lang)) ||
      voices.find((v) => /Google UK English Female|Microsoft Zira|Samantha|en-GB|en-US/i.test(v.name));
    if (preferred) utter.voice = preferred;

    utter.onstart = () => this._setState('speaking');
    utter.onend = () => {
      if (this.state === 'speaking') this._setState('idle');
    };
    utter.onerror = () => {
      if (this.state === 'speaking') this._setState('idle');
    };
    try {
      this.synthesis.speak(utter);
    } catch {
      this._setState('idle');
    }
  }

  stopSpeaking() {
    if (this.synthesis) {
      try {
        this.synthesis.cancel();
      } catch { /* ignore */ }
    }
    if (this.state === 'speaking') {
      this._setState('idle');
    }
  }

  startListening(asInterrupt = false) {
    if (this.state === 'speaking') {
      this.stopSpeaking();
      asInterrupt = true;
    }
    this.pendingInterruptFlag = asInterrupt;
    if (!this.recognition) {
      this.onError('Browser Speech Recognition is unavailable here. Use the typed input or Scenario Step buttons.');
      return false;
    }
    try {
      this.recognition.start();
      return true;
    } catch {
      try {
        this.recognition.stop();
      } catch { /* ignore */ }
      this._setState('idle');
      return false;
    }
  }

  stopListening() {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch { /* ignore */ }
    }
    this._setState('idle');
  }

  interrupt() {
    this.stopSpeaking();
    this.pendingInterruptFlag = true;
    this._setState('idle');
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopSpeaking();
    return this.muted;
  }
}
